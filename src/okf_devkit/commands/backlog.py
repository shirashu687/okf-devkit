"""Update a Backlog Item while preserving the source outside its progress fields."""
from __future__ import annotations

from argparse import Namespace
import os
import re
import stat
import sys
from typing import NamedTuple

from ..errors import OkfError
from ..fsutil import atomic_write_bytes, is_iso_date, today
from ..yamlio import _pyyaml as yaml, parse_yaml, yaml_scalar
from .index import cmd_index
from .new import ensure_inside_bundle


class _Span(NamedTuple):
    start: int
    end: int
    scalar: str | None


def _node_span(first, events) -> _Span:
    """Find a YAML node's source range, including when it is an alias."""
    collection_start = (yaml.MappingStartEvent, yaml.SequenceStartEvent)
    collection_end = (yaml.MappingEndEvent, yaml.SequenceEndEvent)
    last = first
    if isinstance(first, collection_start):
        depth = 1
        while depth:
            event = next(events)
            if event.end_mark.index > event.start_mark.index:
                last = event
            if isinstance(event, collection_start):
                depth += 1
            elif isinstance(event, collection_end):
                depth -= 1
    scalar = first.value if isinstance(first, yaml.ScalarEvent) else None
    return _Span(first.start_mark.index, last.end_mark.index, scalar)


def _field_ranges(source):
    events = iter(yaml.parse(source, Loader=yaml.BaseLoader))
    next(events)  # Stream start
    next(events)  # Document start
    root = next(events)
    if not isinstance(root, yaml.MappingStartEvent):
        raise OkfError("frontmatter がマップではありません")
    entries = []
    seen = set()
    for event in events:
        if isinstance(event, yaml.MappingEndEvent):
            return entries, root.flow_style, event.end_mark.index
        key = _node_span(event, events)
        if key.scalar is not None and key.scalar in seen:
            raise OkfError(f"frontmatter の `{key.scalar}` が重複しています")
        seen.add(key.scalar)
        entries.append((key, _node_span(next(events), events)))
    raise OkfError("frontmatter の終端を特定できません")


def _patch_field(source, field, replacement, newline):
    entries, flow, end = _field_ranges(source)
    matches = [i for i, (key, _) in enumerate(entries) if key.scalar == field]

    if not matches:
        if replacement is None:
            return source
        entry = f"{field}: {replacement}"
        if flow:
            close = end - 1
            trailing = source[entries[-1][1].end:close] if entries else ""
            comma = "" if not entries or _comma(trailing) is not None else ","
            return source[:close] + comma + (" " if entries else "") + entry + source[close:]
        indent = re.match(r" *", source[_line_start(source, entries[0][0].start):])[0] if entries else ""
        return source + indent + entry + newline

    i = matches[0]
    key, value = entries[i]
    key_start, value_start, value_end = key.start, value.start, value.end
    if replacement is not None:
        if value_start == value_end and (value_start == 0 or source[value_start - 1] == ":"):
            replacement = " " + replacement
            if source[value_end:value_end + 1] == "#":
                replacement += " "
        else:
            key_line = _line_start(source, key_start)
            value_line = _line_start(source, value_start)
            if not flow and key_line != value_line:
                # A block sequence can start at the key's indent, but a scalar cannot.
                padding = (key_start - key_line) - (value_start - value_line) + 1
                replacement = " " * max(0, padding) + replacement
            # Collection and block-scalar ranges can include the following line break.
            trimmed = len(source[value_start:value_end].rstrip(" \t\r\n"))
            value_end = value_start + trimmed
        return source[:value_start] + replacement + source[value_end:]

    if flow:
        next_key = entries[i + 1][0].start if i + 1 < len(entries) else end - 1
        comma = _comma(source[value_end:next_key])
        if comma is not None:
            offset = value_end + comma
            source = source[:offset] + source[offset + 1:]
        elif i:
            previous_end = entries[i - 1][1].end
            comma = _comma(source[previous_end:key_start])
            if comma is None:
                raise OkfError(f"`{field}` の編集位置を特定できません")
            offset = previous_end + comma
            return source[:offset] + source[offset + 1:key_start] + source[value_end:]
        return source[:key_start] + source[value_end:]

    terminal = value_start + len(source[value_start:value_end].rstrip(" \t\r\n"))
    boundary = re.search(r"\r\n|\r|\n", source[terminal:])
    return source[:_line_start(source, key_start)] + source[terminal + boundary.end() if boundary else len(source):]


def _line_start(source: str, position: int) -> int:
    return max(source.rfind("\n", 0, position), source.rfind("\r", 0, position)) + 1


def _comma(gap: str) -> int | None:
    match = re.match(r"(?:\s|#[^\r\n]*)*,", gap)
    return match.end() - 1 if match else None


def _frontmatter(text: str, strict: bool):
    lines = iter(re.finditer(r"[^\r\n]*(?:\r\n|\r|\n|$)", text))
    first = next(lines)
    opening = first[0].removeprefix("\ufeff").rstrip("\r\n")
    if (opening if strict else opening.strip()) == "---":
        start = first.end()
        newline = first[0][len(first[0].rstrip("\r\n")):]
        indent = opening[:len(opening) - len(opening.lstrip())]
        for line in lines:
            marker = line[0].rstrip("\r\n")
            # An indented marker within a YAML block scalar is data.
            if (marker == "---" if strict else marker.rstrip() in ("---", "...", indent + "---", indent + "...")):
                return start, line.start(), newline
    raise OkfError("frontmatter の開始または終端がありません")


def _updated_item(text, state, bundle, source_name):
    start, end, newline = _frontmatter(text, bundle.okf03)
    source = text[start:end]

    def parse(content):
        mapping = parse_yaml(content, source_name, core=bundle.okf03)
        kind = mapping.get("type") if isinstance(mapping, dict) else None
        if not isinstance(kind, str) or kind.strip() != "Backlog Item":
            raise OkfError("対象の type は Backlog Item である必要があります")
        return mapping

    try:
        _field_ranges(source)
        try:
            original = parse(source)
        except OkfError:
            # YAML 1.1 may reject an invalid unquoted date before we can repair it.
            original = parse(_patch_field(source, "done_at", "null", newline))
        original_state = original.get("state")
        was_done = isinstance(original_state, str) and original_state.strip() == "done"
        expected = original.copy()
        if original_state != state:
            source = _patch_field(source, "state", yaml_scalar(state), newline)
        expected["state"] = state
        if state == "done":
            if not was_done or not is_iso_date(original.get("done_at")):
                date = today().isoformat()
                source = _patch_field(source, "done_at", date, newline)
                expected["done_at"] = date
        elif "done_at" in original:
            source = _patch_field(source, "done_at", None, newline)
            del expected["done_at"]
        if parse(source) != expected:
            raise OkfError("他の frontmatter を保持したまま状態を更新できません")
        return text[:start] + source + text[end:]
    except (yaml.YAMLError, ValueError, TypeError, RecursionError) as exc:
        raise OkfError(f"frontmatter を解釈できません: {source_name}") from exc


def cmd_backlog_set(bundle, args) -> int:
    if yaml is None:
        raise OkfError("Backlog Item の更新には PyYAML が必要です")
    state = args.state
    prefix = str(bundle.backlog_cfg.get("prefix", "B"))
    if state not in (bundle.backlog_cfg.get("states") or []):
        raise OkfError(f"`--state {state}` は状態語彙にありません")
    if not re.fullmatch(rf"{re.escape(prefix)}-[0-9]{{4}}", args.id):
        raise OkfError(f"Backlog ID が不正です: {args.id}")

    try:
        directory = ensure_inside_bundle(bundle, bundle.backlog_dir())
        if not directory.is_relative_to(bundle.repo_root):
            raise OkfError("Backlog ディレクトリはプロジェクトルートの配下に指定してください")
        paths = [
            path for path in directory.iterdir()
            if path.suffix == ".md" and not bundle.is_reserved(path.name)
            and (path.stem == args.id or path.stem.startswith(args.id + "-"))
            and (path.is_file() or path.is_symlink())
        ] if directory.is_dir() else []
        if len(paths) != 1:
            reason = "見つかりません" if not paths else "重複しています"
            raise OkfError(f"Backlog ID が{reason}: {args.id}")
        path = paths[0]
        if path.is_symlink():
            raise OkfError(f"シンボリックリンクは更新できません: {path.name}")
        original = path.read_bytes()
        updated = _updated_item(original.decode("utf-8"), state, bundle, path.name).encode("utf-8")
        if updated != original:
            if path.read_bytes() != original:
                raise OkfError(f"編集中にファイルが変更されました: {path.name}")
            mode = stat.S_IMODE(path.stat().st_mode) if os.name != "nt" else None
            atomic_write_bytes(path, updated, mode=mode)
    except (OSError, UnicodeError) as exc:
        raise OkfError(f"Backlog Item を更新できません: {args.id} ({exc})") from exc

    print(path.relative_to(bundle.repo_root).as_posix())
    if args.index:
        try:
            if not cmd_index(bundle, Namespace(write=True, check=False, quiet=True)):
                return 0
        except (OkfError, OSError, UnicodeError) as exc:
            print(exc, file=sys.stderr)
        print("Markdown の状態は保存済みです。索引の問題を解消してから okf index --write を実行してください。", file=sys.stderr)
        return 1
    return 0
