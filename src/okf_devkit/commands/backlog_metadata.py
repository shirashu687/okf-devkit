"""Backlog Item identity, metadata validation and readiness."""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
import json
from pathlib import Path
import re
import sys

from ..doc import Doc
from ..errors import OkfError
from ..fsutil import is_iso_date
from ..yamlio import parse_yaml


METADATA_FIELDS = ("blocked_by", "parent", "labels")


def id_pattern(bundle) -> re.Pattern:
    prefix = re.escape(str(bundle.backlog_cfg.get("prefix", "B")))
    return re.compile(rf"{prefix}-[0-9]{{4}}")


def frontmatter_bounds(text: str, strict: bool):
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


def metadata_file(bundle, path: Path) -> bool:
    return (path.suffix == ".md" and not bundle.is_reserved(path.name)
            and not path.is_symlink() and path.is_file() and not bundle.is_excluded(path))


def label_vocabulary(bundle) -> list[str] | None:
    if "labels" not in bundle.backlog_cfg:
        return None
    labels = bundle.backlog_cfg["labels"]
    if not _string_list(labels):
        raise OkfError("`backlog.labels` は重複しない空でない文字列の一覧で指定してください")
    return labels


def _string_list(value) -> bool:
    return (isinstance(value, list)
            and all(isinstance(item, str) and item.strip() for item in value)
            and len(set(value)) == len(value))


def _cycle_members(edges: dict[str, list[str]]) -> set[str]:
    """Use finish order and reverse edges to find cyclic components without recursion."""
    reverse: dict[str, list[str]] = {item: [] for item in edges}
    for source, targets in edges.items():
        for target in targets:
            reverse[target].append(source)
    visited: set[str] = set()
    finish: list[str] = []
    for item in edges:
        if item in visited:
            continue
        visited.add(item)
        stack = [(item, iter(edges[item]))]
        while stack:
            current, successors = stack[-1]
            successor = next(successors, None)
            if successor is None:
                stack.pop()
                finish.append(current)
            elif successor not in visited:
                visited.add(successor)
                stack.append((successor, iter(edges[successor])))

    visited.clear()
    cyclic = set()
    for item in reversed(finish):
        if item in visited:
            continue
        component = [item]
        visited.add(item)
        for current in component:
            for source in reverse[current]:
                if source not in visited:
                    visited.add(source)
                    component.append(source)
        if len(component) > 1:
            cyclic.update(component)
    return cyclic


@dataclass(frozen=True)
class MetadataProblem:
    path: str
    line: int | None
    field: str
    message: str

    def __str__(self) -> str:
        return f"{self.path}: {self.message}"


class BacklogMetadata:
    def __init__(self, bundle, replacement: tuple[Path, dict] | None = None):
        self.pattern = id_pattern(bundle)
        self.problems: list[MetadataProblem] = []
        self.items: dict[str, Doc] = {}
        self.frontmatter: dict[str, dict] = {}
        self.edges: dict[str, dict[str, list[str]]] = {"blocked_by": {}, "parent": {}}
        self.states = bundle.backlog_cfg.get("states") or []
        try:
            self.vocabulary = label_vocabulary(bundle)
        except OkfError as exc:
            config_name = bundle.config_path
            try:
                config_name = config_name.relative_to(bundle.repo_root)
            except ValueError:
                pass
            self.problems.append(MetadataProblem(config_name.as_posix(), None, "labels", str(exc)))
            self.vocabulary = None

        directory = bundle.backlog_dir()
        if not directory.resolve().is_relative_to(bundle.root.resolve()) or not directory.is_dir():
            return
        names: dict[str, int] = defaultdict(int)
        docs_by_id: dict[str, list[tuple[Doc, dict]]] = defaultdict(list)
        id_filename = re.compile(rf"({self.pattern.pattern})(?:-.+)?\.md")
        for path in sorted(directory.iterdir()):
            if not metadata_file(bundle, path):
                continue
            match = id_filename.fullmatch(path.name)
            item_id = match[1] if match else None
            if item_id:
                names[item_id] += 1
            try:
                doc = bundle.document(path)
            except (OSError, UnicodeError):
                continue
            if replacement is not None and path.resolve() == replacement[0]:
                fm = replacement[1]
            else:
                try:
                    start, end, _ = frontmatter_bounds(doc.text, bundle.okf03)
                    fm = parse_yaml(doc.text[start:end], doc.repo_rel, core=bundle.okf03, unique_keys=True)
                    if not isinstance(fm, dict):
                        raise OkfError("frontmatter がマップではありません")
                except OkfError:
                    if item_id:
                        self._problem(doc, "id", "Backlog Item の frontmatter を解釈できません")
                    continue
            kind = fm.get("type")
            if not isinstance(kind, str) or kind.strip() != "Backlog Item":
                continue
            if not item_id:
                for field in METADATA_FIELDS:
                    if field in fm:
                        self._problem(doc, field, "メタデータにはファイル名に有効な Backlog ID が必要です")
                continue
            docs_by_id[item_id].append((doc, fm))
        for item_id, documents in docs_by_id.items():
            if names[item_id] != 1:
                for doc, _ in documents:
                    self._problem(doc, "id", f"Backlog ID が重複しています: {item_id}")
                continue
            self.items[item_id], self.frontmatter[item_id] = documents[0]
        for item_id, doc in self.items.items():
            self._check_fields(item_id, doc, self.frontmatter[item_id])
        for field, edges in self.edges.items():
            for item_id in sorted(_cycle_members(edges)):
                self._problem(self.items[item_id], field, f"`{field}` に循環があります: {item_id}")

    def _problem(self, doc: Doc, field: str, message: str):
        self.problems.append(MetadataProblem(doc.repo_rel, doc.key_line(field), field, message))

    def _check_fields(self, item_id: str, doc: Doc, fm: dict):
        blockers = fm.get("blocked_by", [])
        if not _string_list(blockers):
            self._problem(doc, "blocked_by", "`blocked_by` は重複しない Backlog ID の一覧で指定してください")
            blockers = []
        parent = fm.get("parent")
        if parent is not None and not isinstance(parent, str):
            self._problem(doc, "parent", "`parent` は Backlog ID 一つで指定してください")
            parent = None
        for field, targets in (("blocked_by", blockers), ("parent", [parent] if parent is not None else [])):
            valid = []
            for target in targets:
                if not self.pattern.fullmatch(target) or target not in self.items:
                    self._problem(doc, field, f"`{field}` の Backlog ID を一件に特定できません: {target}")
                elif target == item_id:
                    self._problem(doc, field, f"`{field}` で自分を参照できません: {target}")
                else:
                    valid.append(target)
            self.edges[field][item_id] = valid
        labels = fm.get("labels", [])
        if not _string_list(labels):
            self._problem(doc, "labels", "`labels` は重複しない空でない文字列の一覧で指定してください")
        elif self.vocabulary is not None:
            for label in labels:
                if label not in self.vocabulary:
                    self._problem(doc, "labels", f"`labels` の値は `backlog.labels` にありません: {label}")

    def validate_edit(self, item_id: str, fields: dict):
        if item_id not in self.items:
            raise OkfError(f"Backlog Item のメタデータを検証できません: {item_id}")
        target_rel = self.items[item_id].repo_rel
        for problem in self.problems:
            if problem.path == target_rel and problem.field in fields:
                raise OkfError(str(problem))

    def ready_items(self):
        issues = [p for p in self.problems if p.field in ("id", "blocked_by")]
        invalid = {p.path for p in issues}
        entries = []

        def state_is(item_id, expected):
            state = self.frontmatter[item_id].get("state")
            return isinstance(state, str) and state.strip() == expected and expected in self.states

        for item_id, doc in self.items.items():
            if doc.repo_rel in invalid or not state_is(item_id, "todo"):
                continue
            ready = True
            for blocker in self.edges["blocked_by"][item_id]:
                if self.items[blocker].repo_rel in invalid:
                    issues.append(MetadataProblem(doc.repo_rel, doc.key_line("blocked_by"), "blocked_by",
                                                  f"依存先に不正な依存関係があります: {blocker}"))
                    ready = False
                elif not state_is(blocker, "done"):
                    ready = False
                elif not is_iso_date(self.frontmatter[blocker].get("done_at")):
                    issues.append(MetadataProblem(doc.repo_rel, doc.key_line("blocked_by"), "blocked_by",
                                                  f"依存先の完了日が不正です: {blocker}"))
                    ready = False
            if ready:
                title = self.frontmatter[item_id].get("title")
                title = title.strip() if isinstance(title, str) and title.strip() else doc.title
                entries.append({"id": item_id, "path": doc.repo_rel, "title": title})
        return sorted(entries, key=lambda entry: entry["id"]), issues


def cmd_ready(bundle, args) -> int:
    ready, problems = BacklogMetadata(bundle).ready_items()
    for problem in problems:
        print(problem, file=sys.stderr)
    if args.format == "json":
        print(json.dumps({"total": len(ready), "ready": ready}, ensure_ascii=False, indent=2))
    else:
        print(f"着手可能: {len(ready)} 件")
        for item in ready:
            print(f"  - {item['id']} {item['title']} ({item['path']})")
    return 0
