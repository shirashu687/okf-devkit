"""Index generation and marker preflight for a bundle-owned project root."""
from __future__ import annotations
import os
import re
import sys
from pathlib import Path
from ..config import Bundle
from ..doc import Doc
from ..errors import MarkerError, OkfError
from ..fsutil import atomic_write_bytes, extract_date, rel_posix, write_if_changed
from ..yamlio import parse_yaml


def md_escape_label(text: str) -> str:
    """Markdown のリンクラベルとして安全な文字列にする。"""
    cleaned = re.sub(r"\s*[\r\n]+\s*", " ", str(text)).strip()
    return cleaned.replace("\\", "\\\\").replace("[", "\\[").replace("]", "\\]")


def md_escape_link(link: str) -> str:
    """Markdown のリンク先として安全な文字列にする。"""
    cleaned = re.sub(r"\s*[\r\n]+\s*", "", str(link)).strip()
    return (
        cleaned.replace("%", "%25")
        .replace("(", "%28")
        .replace(")", "%29")
        .replace(" ", "%20")
    )


def md_escape_text(text: str) -> str:
    """説明文として安全な 1 行文字列にする。"""
    return re.sub(r"\s*[\r\n]+\s*", " ", str(text)).strip()


def _entry_line(title: str, link: str, description: str, extra: str = "") -> str:
    parts = f"* [{md_escape_label(title)}]({md_escape_link(link)})"
    tail = " - ".join(md_escape_text(x) for x in (extra, description) if x)
    return f"{parts} - {tail}" if tail else parts


def _index_link(bundle: Bundle, directory: Path, target: Path) -> str:
    """index.md の場所を起点に、設定された形式のリンク先を返す。"""
    if bundle.index_link_style == "bundle-absolute":
        return "/" + rel_posix(target, bundle.root)

    index_dir = (directory / "index.md").parent.resolve()
    relative = Path(os.path.relpath(target.resolve(), index_dir)).as_posix()
    if not relative.startswith((".", "/")):
        relative = "./" + relative
    return relative


def _display_title(doc: Doc) -> str:
    title = doc.title
    if doc.status == "draft":
        title += " (draft)"
    return title


def build_index_block(bundle: Bundle, directory: Path) -> str:
    """1 ディレクトリ分の自動生成ブロック（マーカーの内側）を作る。"""
    if directory.resolve() == bundle.backlog_dir().resolve():
        return build_backlog_block(bundle, directory)

    icfg = bundle.index_cfg
    sections: list[tuple[str, list[str]]] = []

    # サブディレクトリ（その index.md を 1 エントリとして表現する＝段階的開示）
    subdir_lines = []
    for sub in sorted(p for p in directory.iterdir() if p.is_dir()):
        if not bundle.includes_dir(sub):
            continue
        idx = sub / "index.md"
        # index.md が未生成でも同じ結果になるよう、既定値は render_index の見出しと揃える
        title = f"{sub.name}{icfg.get('heading_suffix', ' ドキュメント')}"
        if idx.exists() and (not bundle.okf03 or not idx.is_symlink()):
            doc = bundle.document(idx)
            title = doc.h1 or title
        link = _index_link(bundle, directory, idx)
        subdir_lines.append(_entry_line(title, link, ""))
    if subdir_lines:
        sections.append((str(icfg.get("subdir_section", "ディレクトリ")), sorted(subdir_lines)))

    # 直下の非予約ファイル
    docs = bundle.docs(directory)

    deprecated = [d for d in docs if d.status == "deprecated"]
    active = [d for d in docs if d.status != "deprecated"]

    def lines_for(items: list[Doc]) -> list[str]:
        items = sorted(items, key=lambda d: (d.title, d.bundle_rel))
        return [
            _entry_line(_display_title(d), _index_link(bundle, directory, d.path), d.description)
            for d in items
        ]

    for type_name in bundle.types:
        group = [d for d in active if d.type == type_name]
        if group:
            sections.append((type_name, lines_for(group)))

    others = [d for d in active if d.type not in bundle.types]
    if others:
        sections.append((str(icfg.get("other_section", "その他")), lines_for(others)))

    if deprecated:
        sections.append((str(icfg.get("deprecated_section", "非推奨")), lines_for(deprecated)))

    if not sections:
        return ""
    blocks = [f"## {name}\n" + "\n".join(lines) for name, lines in sections]
    return "\n\n".join(blocks) + "\n"


def build_backlog_block(bundle: Bundle, directory: Path) -> str:
    """backlog/index.md 用のブロック（state でグルーピング + 件数サマリ）。"""
    bcfg = bundle.backlog_cfg
    state_order = list(bcfg.get("state_order") or ["doing", "todo", "done", "dropped"])
    prio_order = list(bcfg.get("priorities") or ["high", "medium", "low"])

    docs = bundle.docs(directory)

    by_state: dict[str, list[Doc]] = {s: [] for s in state_order}
    for d in docs:
        state = str(d.fm.get("state") or "todo")
        by_state.setdefault(state, []).append(d)

    # 件数サマリ表（doing / todo / done / dropped の順）
    summary = ["| state | 件数 |", "|---|---|"]
    for state in state_order:
        summary.append(f"| {state} | {len(by_state.get(state, []))} |")
    for state in sorted(by_state):
        if state not in state_order:
            summary.append(f"| {state} | {len(by_state[state])} |")

    def prio_key(d: Doc) -> tuple:
        prio = str(d.fm.get("priority") or "")
        rank = prio_order.index(prio) if prio in prio_order else len(prio_order)
        return (rank, d.title, d.bundle_rel)

    def meta(d: Doc) -> str:
        chips = [f"`{d.fm[k]}`" for k in ("priority", "effort") if d.fm.get(k)]
        return " ".join(chips)

    sections: list[str] = ["\n".join(summary)]
    for state in state_order + sorted(s for s in by_state if s not in state_order):
        items = by_state.get(state) or []
        if not items:
            continue
        if state == "done":
            items = sorted(
                items,
                key=lambda d: (extract_date(d.fm.get("done_at")) or "", d.title),
                reverse=True,
            )
            lines = [
                _entry_line(
                    _display_title(d),
                    _index_link(bundle, directory, d.path),
                    d.description,
                    f"{extract_date(d.fm.get('done_at')) or '日付不明'} 完了",
                )
                for d in items
            ]
        else:
            items = sorted(items, key=prio_key)
            lines = [
                _entry_line(
                    _display_title(d),
                    _index_link(bundle, directory, d.path),
                    d.description,
                    meta(d),
                )
                for d in items
            ]
        sections.append(f"## {state}\n" + "\n".join(lines))

    return "\n\n".join(sections) + "\n"


def _marker_matches(text: str, marker: str) -> list[re.Match]:
    # CRLF を分割せず、置換時に使う原文上の位置を保つ。
    pattern = r"(?:\r\n|\r(?!\n)|(?<!\r)\n)".join(map(re.escape, marker.split("\n")))
    return list(re.finditer(pattern, text))


def split_markers(text: str, start: str, end: str, where: str, *, keep_markers: bool = False) -> tuple[str, str] | None:
    """自動生成マーカーを検証し、(前文, 後文) を返す。マーカーが無ければ None。

    keep_markers の場合はマーカー自体も前文・後文に残す。
    許可するのは次の 2 通りだけ。それ以外は ``MarkerError`` にして
    **一切書き込まない**（壊れたまま実行し続けると内容が増殖するため）。

    * start / end がどちらも 0 個 → 末尾に新規追加（None を返す）
    * start / end がちょうど 1 個ずつで start が end より前 → その間を置換
    """
    starts, ends = _marker_matches(text, start), _marker_matches(text, end)
    n_start, n_end = len(starts), len(ends)
    if n_start == 0 and n_end == 0:
        return None
    if n_start == 1 and n_end == 1:
        first, last = starts[0], ends[0]
        if first.end() <= last.start():
            if keep_markers:
                return text[:first.end()], text[last.start():]
            return text[:first.start()], text[last.end():]
        raise MarkerError(
            f"{where}: 自動生成マーカーの順序が逆です（`{end}` が `{start}` より前にあります）。"
            " 手で修正してから再実行してください。"
        )
    if n_start == 0 or n_end == 0:
        missing, present = (start, end) if n_start == 0 else (end, start)
        raise MarkerError(
            f"{where}: 自動生成マーカー `{missing}` がありません（`{present}` は {max(n_start, n_end)} 個あります）。"
            " 片方だけのマーカーは自動修復できません。手で修正してから再実行してください。"
        )
    raise MarkerError(
        f"{where}: 自動生成マーカーが重複しています（start {n_start} 個 / end {n_end} 個）。"
        " 1 組だけ残るように手で修正してから再実行してください。"
    )


def _has_opening(text: str) -> bool:
    first = re.match(r"[^\r\n]*", text)[0]
    return re.fullmatch(r"[\s\ufeff]*---[\s\ufeff]*", first) is not None


def read_index(bundle: Bundle, path: Path) -> str:
    text = path.read_bytes().decode("utf-8")
    if bundle.okf03 or _has_opening(text):
        return text
    # 旧版でメタデータがない場合だけ従来の正規化を行う。
    return text.removeprefix("\ufeff").replace("\r\n", "\n").replace("\r", "\n")


def _index_body_offset(text: str, strict: bool, where: str) -> int:
    """改行を正規化する Doc ではなく、原文上で終端行の直後を求める。"""
    if not _has_opening(text):
        return 0
    lines = re.finditer(r"([^\r\n]*)(?:\r\n?|\n|$)", text)
    first = next(lines)
    if first[1].removeprefix("\ufeff") != "---":
        raise MarkerError(f"{where}: frontmatter の開始行は `---` だけにしてください")
    validate = False
    for line in lines:
        value = line[1]
        if value == "---" and not validate:
            return line.end()
        # 空白付きの候補を飛ばして本文の水平線に進まない。字下げと 0.3 の
        # YAML 文書終端は、終端までが有効な YAML の場合に限り内部に許す。
        if not re.match(r"[\s\ufeff]*(?:---|\.\.\.)(?:$|[\s\ufeff])", value):
            continue
        if value.startswith(" ") or (strict and re.fullmatch(r"\.\.\.(?:[ \t]+#[^\r\n]*)?", value)):
            validate = True
            continue
        if value not in ("---", "..."):
            break
        # パーサに渡す複製だけを正規化し、位置と出力には原文を使う。
        yaml = re.sub(r"\r\n?", "\n", text[first.end():line.start()])
        try:
            header = parse_yaml(yaml, where, core=strict, unique_keys=True)
        except OkfError:
            break
        if isinstance(header, dict) and (value == "---" or str(header.get("okf_version")) in ("0.1", "0.2")):
            return line.end()
        break
    raise MarkerError(f"{where}: frontmatter の終端を確定できません。列頭の `---` を確認してください")


def render_index(bundle: Bundle, directory: Path, block: str, *, repo_root: Path | None = None) -> str:
    """既存 index.md のマーカー間だけを置換した全文を返す。"""
    repo_root = bundle.repo_root if repo_root is None else repo_root
    icfg = bundle.index_cfg
    start = str(icfg.get("start_marker", "<!-- okf:auto:start -->"))
    end = str(icfg.get("end_marker", "<!-- okf:auto:end -->"))
    start = re.sub(r"\r\n?", "\n", start)
    end = re.sub(r"\r\n?", "\n", end)
    if not start or not end:
        raise MarkerError(f"{directory / 'index.md'}: 空の自動生成マーカーは使えません")
    auto = f"{start}\n{block}{end}\n"

    index_path = directory / "index.md"
    is_root = directory.resolve() == bundle.root.resolve()

    if bundle.okf03 and index_path.is_symlink():
        raise MarkerError(f"{index_path}: index.md のシンボリックリンクは更新できません")
    if not index_path.exists():
        head = ""
        if is_root:
            head = f'---\nokf_version: "{icfg.get("okf_version", "0.2")}"\n---\n\n'
            heading = str(icfg.get("root_heading", "ドキュメント"))
        else:
            heading = f"{directory.name}{icfg.get('heading_suffix', ' ドキュメント')}"
        return f"{head}# {heading}\n\n{auto}"

    text = read_index(bundle, index_path)
    where = rel_posix(index_path, repo_root)
    offset = _index_body_offset(text, bundle.okf03, where)
    parts = split_markers(text[offset:], start, end, where, keep_markers=True)
    # 保持する末尾 CR と生成する LF が初回だけ CRLF になるのを防ぐ。
    prefix = text[:offset] + parts[0] if parts is not None else text
    newline = "\r\n" if "\r\n" in text or prefix.endswith("\r") else "\n"
    if parts is not None:
        return prefix + newline + block.replace("\n", newline) + parts[1]
    # マーカーが無ければ末尾に追加する
    if bundle.okf03 or offset:
        separator = newline if text.endswith((newline, "\r")) else newline * 2
        return text + separator + auto.replace("\n", newline)
    return text.rstrip("\n") + "\n\n" + auto


def _plan_index(bundle: Bundle, *, repo_root: Path | None = None) -> tuple[list[tuple[Path, str]], list[MarkerError]]:
    """全ディレクトリ分の生成結果と、マーカー破損エラーをまとめて返す。"""
    plan: list[tuple[Path, str]] = []
    errors: list[MarkerError] = []
    for directory in bundle.dirs():
        try:
            block = build_index_block(bundle, directory)
            content = render_index(bundle, directory, block, repo_root=repo_root)
        except MarkerError as exc:
            errors.append(exc)
            continue
        plan.append((directory / "index.md", content))
    return plan, errors


def cmd_index(bundle: Bundle, args, *, repo_root: Path | None = None, writer=None) -> int:
    repo_root = bundle.repo_root if repo_root is None else repo_root
    plan, marker_errors = _plan_index(bundle, repo_root=repo_root)
    if marker_errors:
        # 1 件でも壊れていたら「どのファイルも書かない」。
        print("index.md の自動生成マーカーが壊れています。書き込みを中止しました:", file=sys.stderr)
        for exc in marker_errors:
            print(f"  {exc}", file=sys.stderr)
        return 1

    changed: list[str] = []
    for index_path, content in plan:
        current = read_index(bundle, index_path) if index_path.exists() else None
        if current == content:
            continue
        changed.append(rel_posix(index_path, repo_root))
        if args.write:
            if bundle.okf03 or "\r" in content:
                atomic_write_bytes(index_path, content.encode("utf-8"))
            else:
                (write_if_changed if writer is None else writer)(index_path, content)

    if args.check:
        if changed:
            print("index.md が最新ではありません:")
            for path in changed:
                print(f"  {path}")
            return 1
        if not args.quiet:
            print("index.md はすべて最新です。")
        return 0

    if changed:
        verb = "更新しました" if args.write else "更新が必要です（--write で書き込み）"
        print(f"index.md を {len(changed)} 件 {verb}:")
        for path in changed:
            print(f"  {path}")
    elif not args.quiet:
        print("index.md はすべて最新です。")
    return 0
