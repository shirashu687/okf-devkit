"""OKF Markdown bundle を閲覧用 HTML に変換する決定的レンダラー。

Markdown を正本のまま保持し、Bundle 対象の全ページを HTML にミラーする。
生成 HTML 内の Bundle 内リンクだけを ``.html`` へ書き換えるため、ブラウザで
``file://`` として開いても HTML 間を移動できる。
"""

from __future__ import annotations

import datetime as dt
import hashlib
import html
import os
import posixpath
import re
import shutil
import tempfile
import unicodedata
from dataclasses import dataclass, field
from pathlib import Path, PurePosixPath
from typing import Any, Callable
from urllib.parse import quote, unquote, urlsplit, urlunsplit

from .commands.backlog_metadata import BacklogMetadata
from .config import local_reference

try:
    from markdown_it import MarkdownIt
except ImportError:  # pragma: no cover - cmd_render が利用者向けメッセージに変換する
    MarkdownIt = None  # type: ignore[assignment]


ASSET_DIR = Path(__file__).resolve().parent / "assets"
AUTO_MARKER_RE = re.compile(r"^\s*<!--\s*okf:auto:(?:start|end)\s*-->\s*$", re.MULTILINE)
SAFE_TYPE_RE = re.compile(r"[^a-z0-9]+")
TEMPLATE_TOKEN_RE = re.compile(r"\{\{([A-Z0-9_]+)\}\}")
OWNERSHIP_MARKER = "<!-- okf-devkit-owned:v1 -->"


class RenderError(RuntimeError):
    """HTML 生成を完了できない場合のエラー。"""


@dataclass
class Heading:
    level: int
    title: str
    anchor: str


@dataclass
class Page:
    doc: Any
    source_rel: str
    output_rel: str
    tokens: list[Any] = field(default_factory=list)
    headings: list[Heading] = field(default_factory=list)
    decision_text: str = ""
    body_html: str = ""
    char_count: int = 0
    outbound: set[str] = field(default_factory=set)
    replacement: tuple[str | None, str] | None = None
    nav_trust: tuple[str, str] | None = None


@dataclass
class RenderReport:
    pages: int
    written: int
    removed: int
    warnings: list[str]
    output_root: Path
    artifacts: dict[str, str] = field(default_factory=dict)


def _asset_text(name: str) -> str:
    path = ASSET_DIR / name
    if not path.exists():
        raise RenderError(f"HTML アセットが見つかりません: {path}")
    return path.read_text(encoding="utf-8").replace("\r\n", "\n")


def _slug(text: str, used: dict[str, int]) -> str:
    normalized = unicodedata.normalize("NFKC", text).strip().lower()
    normalized = re.sub(r"[`*_~\[\](){}<>]", "", normalized)
    normalized = re.sub(r"[^\w\-\u3040-\u30ff\u3400-\u9fff]+", "-", normalized, flags=re.UNICODE)
    normalized = normalized.strip("-_") or "section"
    count = used.get(normalized, 0) + 1
    used[normalized] = count
    return normalized if count == 1 else f"{normalized}-{count}"


def _iter_tokens(tokens: list[Any]):
    for token in tokens:
        yield token
        children = getattr(token, "children", None)
        if children:
            yield from _iter_tokens(children)


def _type_class(type_name: str) -> str:
    value = SAFE_TYPE_RE.sub("-", type_name.lower()).strip("-")
    return value or "document"


_TRUST_LABELS = {"unverified": "未検証", "machine-confirmed": "機械確認済み", "human-reviewed": "人間レビュー済み"}


def _trust_level(doc: Any) -> tuple[str, str]:
    if doc.okf03:
        tier = doc.current_trust()
        return tier, _TRUST_LABELS[tier]
    verified = doc.get("verified", [])
    if not isinstance(verified, list) or not verified:
        return "unverified", "未検証"
    for entry in verified:
        if isinstance(entry, dict) and str(entry.get("by", "")).startswith("human:"):
            return "human-reviewed", "人間レビュー済み"
    return "machine-confirmed", "機械確認済み"


def _normalize_bundle_target(source_rel: str, href_path: str) -> str | None:
    """href のパスを Bundle ルート相対の POSIX パスへ解決する。"""
    # index の Markdown 表記では、空白・括弧・`%` が URL エスケープされる。
    # 比較対象の page_sources はファイルシステム上の生のパスなので、ここで一度だけ戻す。
    href_path = unquote(href_path)
    if href_path.startswith("/"):
        candidate = href_path.lstrip("/")
    else:
        candidate = posixpath.join(posixpath.dirname(source_rel), href_path)
    if href_path.endswith("/"):
        candidate = posixpath.join(candidate, "index.md")
    candidate = posixpath.normpath(candidate)
    if candidate == ".." or candidate.startswith("../"):
        return None
    return candidate.lstrip("./")


def rewrite_href(
    source_rel: str,
    output_rel: str,
    href: str,
    page_sources: set[str],
) -> tuple[str, str | None, str | None]:
    """Bundle 内 Markdown リンクを生成 HTML への相対リンクに変換する。"""
    if not href or href.startswith("#") or href.startswith("//"):
        return href, None, None
    parsed = urlsplit(href)
    if parsed.scheme or not parsed.path:
        return href, None, None
    if not (parsed.path.lower().endswith(".md") or parsed.path.endswith("/")):
        return href, None, None

    target = _normalize_bundle_target(source_rel, parsed.path)
    if target is None:
        return href, None, f"{source_rel}: Bundle 外を指すリンクを保持しました: {href}"
    if target not in page_sources:
        return href, None, f"{source_rel}: HTML 化できないリンク先を保持しました: {href}"

    target_html = str(PurePosixPath(target).with_suffix(".html"))
    output_dir = posixpath.dirname(output_rel) or "."
    relative = posixpath.relpath(target_html, output_dir)
    encoded_relative = quote(relative, safe="/:@-._~!$&'()*+,;=")
    rewritten = urlunsplit(("", "", encoded_relative, parsed.query, parsed.fragment))
    return rewritten, target, None


def _rewrite_render_href(bundle, page, value, page_sources, output_root):
    if not bundle.okf03:
        return rewrite_href(page.source_rel, page.output_rel, value, page_sources)
    target, suffix, problem = local_reference(bundle, page.source_rel, value)
    if target is None:
        if problem == "outside":
            return value, None, f"{page.source_rel}: Bundle 外を指すリンクを保持しました: {value}"
        if problem == "missing" and re.split(r"[?#]", value, maxsplit=1)[0].lower().endswith((".md", "/")):
            return value, None, f"{page.source_rel}: HTML 化できないリンク先を保持しました: {value}"
        return value, None, None
    if (bundle.root / target).is_dir():
        index = posixpath.join(target, "index.md").removeprefix("./")
        if index in page_sources:
            target = index
    if target in page_sources:
        relative = _relative_html(page.output_rel, target)
        return quote(relative, safe="/:@-._~!$&'()*+,;=") + suffix, target, None
    relative = os.path.relpath(bundle.root / target, (output_root / page.output_rel).parent)
    return quote(relative.replace("\\", "/"), safe="/:@-._~!$&'()*+,;=") + suffix, None, None


def _path_fields(doc):
    for key in ("resource", "computation", "superseded_by"):
        if key != "superseded_by" or doc.status == "deprecated":
            yield key, doc.get(key)
    sources = doc.get("sources")
    for source in sources if isinstance(sources, list) else [sources]:
        if isinstance(source, dict):
            yield "sources", source.get("resource")
    for key in ("executor", "attester"):
        group = doc.get(key)
        if isinstance(group, dict):
            yield key, group.get("resource")


def _markdown(okf03: bool = False) -> Any:
    if MarkdownIt is None:
        raise RenderError(
            "markdown-it-py が必要です。"
            " `pip install okf-devkit` を実行してください。"
        )
    md = MarkdownIt("commonmark", {"html": False, "linkify": False, "typographer": False})
    md.enable("table")
    if okf03:
        from mdit_py_plugins.footnote import footnote_plugin
        md.use(footnote_plugin)
    default_fence = md.renderer.rules.get("fence")

    def render_fence(tokens, idx, options, env):
        token = tokens[idx]
        language = token.info.strip().split(maxsplit=1)[0] if token.info.strip() else ""
        if language.lower() == "mermaid":
            source = html.escape(token.content, quote=False)
            return (
                '<figure class="diagram"><div class="mermaid" data-mermaid-source="true">'
                f"{source}</div><figcaption>Mermaid diagram</figcaption></figure>\n"
            )
        rendered = default_fence(tokens, idx, options, env) if default_fence else ""
        if token.content.count("\n") > 40:
            label = html.escape(language or "code")
            return (
                '<details class="long-code"><summary>'
                f"長いコードを表示（{label}）</summary>{rendered}</details>\n"
            )
        return rendered

    md.renderer.rules["fence"] = render_fence
    md.renderer.rules["table_open"] = lambda *_args: '<div class="table-scroll"><table>\n'
    md.renderer.rules["table_close"] = lambda *_args: "</table></div>\n"
    return md


def _decision_text(tokens: list[Any]) -> str:
    """ナビは全ページに入るため、節ごとに先頭160文字まで。旧形式は冒頭の段落のみ。"""
    sections = {"背景", "課題", "制約", "課題・制約", "決定", "判断", "理由", "理由と境界", "理由と影響"}
    excerpts: dict[str, str] = {}
    section = None
    intro = ""
    for previous, inline in zip(tokens, tokens[1:]):
        if inline.type != "inline":
            continue
        if previous.type == "heading_open" and previous.tag != "h1":
            if previous.level != 0:
                continue
            section = inline.content.strip() if previous.tag == "h2" else ""
            continue
        if previous.type != "paragraph_open":
            continue
        parts = []
        autolink = False
        for part in inline.children or []:
            if part.type == "link_open":
                autolink = part.markup == "autolink"
            elif part.type == "link_close":
                autolink = False
            elif not autolink and part.type in {"text", "code_inline"}:
                parts.append(part.content)
            elif part.type in {"softbreak", "hardbreak"}:
                parts.append(" ")
        text = " ".join("".join(parts).split())
        if section is None and previous.level == 0 and not intro:
            intro = text[:160]
        elif section in sections and text:
            excerpts[section] = (excerpts.get(section, "") + " " + text).strip()[:160]
    return intro if section is None else "\n".join(excerpts.values())


def _prepare_page(page: Page, md: Any) -> None:
    source = AUTO_MARKER_RE.sub("", page.doc.body)
    page.tokens = md.parse(source)
    if page.doc.type == "Decision Record":
        page.decision_text = _decision_text(page.tokens)
    used: dict[str, int] = {}
    text_parts: list[str] = []
    for idx, token in enumerate(page.tokens):
        if token.type == "heading_open" and idx + 1 < len(page.tokens):
            inline = page.tokens[idx + 1]
            title = getattr(inline, "content", "").strip()
            level = int(token.tag[1:]) if token.tag.startswith("h") else 2
            anchor = _slug(title, used)
            token.attrSet("id", anchor)
            page.headings.append(Heading(level, title, anchor))
        if token.type in {"inline", "fence", "code_block"}:
            text_parts.append(getattr(token, "content", ""))
    page.char_count = len(re.sub(r"\s+", "", "".join(text_parts)))


def _rewrite_page_links(bundle, page: Page, page_sources: set[str], output_root: Path, warnings: list[str]) -> None:
    for token in _iter_tokens(page.tokens):
        if token.type == "link_open":
            attr = "href"
        elif bundle.okf03 and token.type == "image":
            attr = "src"
        else:
            continue
        href = token.attrGet(attr)
        if not href:
            continue
        rewritten, target, warning = _rewrite_render_href(bundle, page, href, page_sources, output_root)
        token.attrSet(attr, rewritten)
        if target:
            page.outbound.add(target)
        if warning:
            token.attrJoin("class", "is-broken")
            warnings.append(warning)


def _render_toc(headings: list[Heading]) -> str:
    visible = [heading for heading in headings if heading.level >= 2]
    if len(visible) < 3:
        return ""
    items = []
    for heading in visible:
        indent = max(0, heading.level - 2)
        items.append(
            f'<li class="toc-level-{indent}"><a href="#{html.escape(heading.anchor, quote=True)}">'
            f"{html.escape(heading.title)}</a></li>"
        )
    return '<nav class="toc" aria-label="ページ内目次"><h2>目次</h2><ol>' + "".join(items) + "</ol></nav>"


def _relative_html(from_output: str, target_source: str) -> str:
    target = str(PurePosixPath(target_source).with_suffix(".html"))
    return posixpath.relpath(target, posixpath.dirname(from_output) or ".")


def _backlog_state(page: Page) -> str:
    value = page.doc.get("state")
    return str(value) if value is not None and str(value) else "未設定"


def _render_backlog(pages: list[Page], current: Page, bundle: Any) -> str:
    directory = bundle.backlog_dir().relative_to(bundle.root).as_posix()
    if current.source_rel not in ("index.md", f"{directory}/index.md"):
        return ""
    items = [page for page in pages if page.doc.type == "Backlog Item"
             and str(PurePosixPath(page.source_rel).parent) == directory]
    cfg = bundle.backlog_cfg
    states = list(dict.fromkeys(str(state) for state in (
        list(cfg.get("state_order") or ["doing", "todo", "done", "dropped"])
        + list(cfg.get("states") or [])
    )))
    states += sorted({_backlog_state(page) for page in items} - set(states))
    chunks = ['<section class="backlog-progress" aria-label="Backlog 進捗"><h2>Backlog 進捗</h2>',
              f'<p>全 {len(items)} 件 · <code>{html.escape(directory)}/</code></p>',
              '<ul class="backlog-counts">']
    for state in states:
        count = sum(_backlog_state(page) == state for page in items)
        chunks.append(f'<li><span class="badge state">{html.escape(state)}</span> {count} 件</li>')
    chunks.append('</ul>')
    if not items:
        chunks.append('<p>Backlog Item はありません。</p>')
    else:
        entries, issues = BacklogMetadata(bundle).ready_items()
        ready = {entry["path"] for entry in entries}
        invalid = {issue.path for issue in issues}

        def strings(value):
            return [v for v in value if isinstance(v, str) and v.strip()] if isinstance(value, list) else []

        chunks.append('<div class="backlog-tools" hidden><button type="button" class="backlog-view-toggle" aria-pressed="false">カンバン表示</button><label>進捗 <select class="backlog-stage"><option value="">すべて</option><option>着手可能</option><option>進行中</option><option>対応待ち</option></select></label><label>ラベル <select class="backlog-label"><option value="">すべて</option></select></label><label>Backlog を検索 <input class="backlog-search" type="search" placeholder="タイトル・ID・状態"></label><p class="backlog-search-status" aria-live="polite"></p></div><div class="backlog-groups">')
        for state in states:
            group = sorted((page for page in items if _backlog_state(page) == state), key=lambda page: page.source_rel)
            opened = '' if state in ('done', 'dropped') else ' open'
            chunks.append(f'<details class="backlog-group" data-default-open="{str(bool(opened)).lower()}"{opened}><summary><span class="badge state">{html.escape(state)}</span> {len(group)} 件</summary><ul class="backlog-items">')
            for page in group:
                href = quote(_relative_html(current.output_rel, page.source_rel), safe="/:@-._~!$&\'()*+,;=")
                metadata = ''.join(f'<span>{key}: {html.escape(str(page.doc.fm[key]))}</span>' for key in ('priority', 'effort') if page.doc.fm.get(key) and page.doc.fm[key] in (cfg.get('priorities' if key == 'priority' else 'efforts') or []))
                fm = page.doc.fm
                dependencies = ", ".join(strings(fm.get("blocked_by")))
                tags = strings(fm.get("labels"))
                parent = fm["parent"] if isinstance(fm.get("parent"), str) else ""
                raw = fm["state"].strip() if isinstance(fm.get("state"), str) else ""
                progress = "着手可能" if page.doc.repo_rel in ready else {"doing": "進行中", "todo": "対応待ち"}.get(raw, "")
                reason = ""
                if progress == "対応待ち":
                    reason = "（ID・依存を要確認）" if page.doc.repo_rel in invalid or not dependencies else "（依存先未完了）"
                details = "".join([
                    progress and f"<strong>{progress}{reason}</strong>",
                    dependencies and f"<span>依存: {html.escape(dependencies)}</span>",
                    parent and f"<span>親: {html.escape(parent)}</span>",
                    *(f'<span class="backlog-tag">{html.escape(tag)}</span>' for tag in tags),
                ])
                search = " ".join((page.doc.title, page.source_rel, state, str(fm.get("priority") or ""),
                                   str(fm.get("effort") or ""), progress, dependencies, parent, *tags)).lower()
                chunks.append(f'<li class="backlog-card" data-progress="{progress}" data-backlog-search="{html.escape(search, quote=True)}"><a class="backlog-title" href="{html.escape(href, quote=True)}">{html.escape(page.doc.title)}</a><div class="backlog-meta">{details}<code>{html.escape(page.source_rel)}</code>{metadata}</div></li>')
            chunks.append('</ul></details>')
        chunks.append('</div>')
    chunks.append('</section>')
    return ''.join(chunks)


def _render_navigation(pages: list[Page], current: Page, bundle: Any) -> str:
    files: dict[str, list[Page]] = {}
    children: dict[str, set[str]] = {}
    for page in pages:
        directory = str(PurePosixPath(page.source_rel).parent)
        files.setdefault(directory, []).append(page)
        while directory != ".":
            parent = str(PurePosixPath(directory).parent)
            children.setdefault(parent, set()).add(directory)
            directory = parent
    layer_dirs = bundle.cfg.get("layer_dirs") or {}
    configured = [(str(layer_dirs.get(layer, layer)), str(layer)) for layer in bundle.layers]

    def rank(directory: str) -> tuple[int, str]:
        positions = [i for i, (mapped, _layer) in enumerate(configured)
                     if mapped == directory or mapped.startswith(directory + "/")]
        return (min(positions) if positions else len(configured), directory)

    def subtree(directory: str) -> str:
        chunks = ['<ul>']
        for page in sorted(files.get(directory, []), key=lambda item: (item.doc.name != "index.md", item.source_rel)):
            active = ' aria-current="page" class="active"' if page.source_rel == current.source_rel else ""
            href = quote(_relative_html(current.output_rel, page.source_rel), safe="/:@-._~!$&'()*+,;=")
            tags = page.doc.get("tags", [])
            state = _backlog_state(page) if page.doc.type == "Backlog Item" else ""
            if page.doc.type == "Decision Record":
                state = page.doc.status
            search = " ".join(str(value) for value in (
                page.doc.title, page.doc.description, page.doc.type, page.source_rel, state,
                " ".join(tag for tag in tags if isinstance(tag, str)) if isinstance(tags, list)
                else tags if bundle.okf03 and isinstance(tags, str) else "",
            )).lower()
            progress = f" · {html.escape(state)}" if state else ""
            decision = f' data-decision="{html.escape(page.decision_text)}"' if page.decision_text else ""
            trust = f' data-trust="{page.nav_trust[0]}"' if page.nav_trust else ""
            label = f' · <span class="nav-trust">{page.nav_trust[1]}</span>' if page.nav_trust else ""
            preview = '<span class="decision-match"></span>' if decision else ""
            chunks.append(f'<li data-search="{html.escape(search, quote=True)}"{decision}{trust}>'
                          f'<a href="{html.escape(href, quote=True)}"{active}>{html.escape(page.doc.title)}'
                          f'<small><code>{html.escape(page.doc.name)}</code>{progress}{label}</small>{preview}</a></li>')
        for child in sorted(children.get(directory, []), key=rank):
            contains_current = current.source_rel.startswith(child + "/")
            expanded = ' open' if contains_current else ''
            current_value = "true" if contains_current else "false"
            label = PurePosixPath(child).name
            layer = next((layer for mapped, layer in configured if mapped == child), None)
            if layer and layer != label:
                label = f"{layer} · {label}"
            chunks.append(f'<li class="nav-directory"><details data-current="{current_value}"{expanded}>'
                          f'<summary title="{html.escape(child, quote=True)}">{html.escape(label)}</summary>'
                          f'{subtree(child)}</details></li>')
        chunks.append('</ul>')
        return ''.join(chunks)

    return '<section><h2>ドキュメント</h2>' + subtree(".") + '</section>'


def _render_breadcrumbs(page: Page, page_sources: set[str]) -> str:
    parts = PurePosixPath(page.source_rel).parts
    crumbs = [f'<a href="{html.escape(_relative_html(page.output_rel, "index.md"), quote=True)}">docs</a>']
    for idx, part in enumerate(parts[:-1], start=1):
        index_source = "/".join(parts[:idx]) + "/index.md"
        if index_source in page_sources:
            href = _relative_html(page.output_rel, index_source)
            crumbs.append(f'<a href="{html.escape(href, quote=True)}">{html.escape(part)}</a>')
        else:
            crumbs.append(f"<span>{html.escape(part)}</span>")
    if page.source_rel != "index.md":
        crumbs.append(f"<span>{html.escape(page.doc.title)}</span>")
    return '<nav class="breadcrumbs" aria-label="パンくず">' + '<span aria-hidden="true">/</span>'.join(crumbs) + "</nav>"


def _bundle_summary(page: Page) -> str:
    if page.source_rel != "index.md" or not page.doc.okf03:
        return ""

    # Doc.title は見出しやファイル名を補うため、明記された文字列だけを読む。
    def normalized(text: str) -> str:
        return re.sub(r"[\s\ufeff]+", " ", text).strip()

    def field(key: str) -> str:
        value = page.doc.fm.get(key)
        return value if isinstance(value, str) and normalized(value) else ""

    title, description, license_text = field("title"), field("description"), field("license")
    title_text = normalized(title)
    for token, inline in zip(page.tokens, page.tokens[1:]):
        if not title:
            break
        if token.type != "heading_open" or token.tag != "h1":
            continue
        visible = "".join(" " if part.type in ("softbreak", "hardbreak") else part.content
                          for part in inline.children or [])
        if title_text in (normalized(inline.content), normalized(visible)):
            title = ""
            break

    parts = []
    if title:
        parts.append(f'<p class="bundle-title">{html.escape(title)}</p>')
    if description:
        parts.append(f'<p>{html.escape(description)}</p>')
    if license_text:
        parts.append(f'<p class="bundle-license">ライセンス <span>{html.escape(license_text)}</span></p>')
    return '<section class="bundle-summary" aria-label="バンドル概要">' + "".join(parts) + '</section>' if parts else ""


def _render_badges(page: Page, now: dt.datetime) -> str:
    doc = page.doc
    type_name = doc.type or ("Index" if doc.name == "index.md" else "Log" if doc.name == "log.md" else "Document")
    status = doc.status
    trust_class, trust_label = page.nav_trust or _trust_level(doc)
    values = [
        ("type", type_name),
        (f"status-{status}", status),
        (trust_class, trust_label),
    ]
    if doc.okf03:
        freshness = doc.okf_freshness(now)
        if freshness:
            values.append((freshness, "要再確認" if freshness == "stale" else "stale_after の形式不正"))
    if doc.type == "Backlog Item":
        for key in ("state", "priority", "effort", "ai"):
            value = doc.get(key)
            if value is not None:
                values.append((key, f"{key}: {value}"))
    return '<div class="badges">' + "".join(
        f'<span class="badge {html.escape(css, quote=True)}">{html.escape(str(label))}</span>'
        for css, label in values
    ) + "</div>"


def _successor_cycles(successors: dict[str, str]) -> dict[str, bool]:
    """後継は各概念に最大1件。循環への流入も含め、経路全体の結果を再帰なしで記録する。"""
    cycles: dict[str, bool] = {}
    for start in successors:
        if start in cycles:
            continue
        path: set[str] = set()
        current = start
        while current in successors and current not in cycles and current not in path:
            path.add(current)
            current = successors[current]
        loops = current in path or cycles.get(current, False)
        for source in path:
            cycles[source] = loops
    return cycles


def _replacement_notice(page: Page, successors: dict[str, str], cycles: dict[str, bool]) -> str:
    if not page.replacement or not isinstance(page.doc.fm.get("status"), str):
        return ""
    if page.source_rel not in successors:
        message = "指定された後継文書をこのバンドル内で確認できません。"
    elif successors[page.source_rel] == page.source_rel:
        message = "後継文書にこの文書自身が指定されています。"
    elif cycles[page.source_rel]:
        message = "後継文書をたどると参照が循環します。"
    else:
        return ""
    return ('<aside class="replacement-notice" role="note"><strong>この文書は廃止されました</strong>'
            f'<p>{message}</p></aside>')


def _render_related(bundle, page: Page, page_sources: set[str], output_root: Path) -> str:
    raw = page.doc.get("related", [])
    items = []
    if page.replacement:
        href, value = page.replacement
        label = html.escape(value)
        display = f'<a href="{html.escape(href, quote=True)}">{label}</a>' if href else label
        items.append(f"<li>後継文書 — {display}</li>")
    for value in raw if isinstance(raw, list) else []:
        if not isinstance(value, str):
            continue
        rewritten, target, _warning = _rewrite_render_href(bundle, page, value, page_sources, output_root)
        if target:
            items.append(f'<li><a href="{html.escape(rewritten, quote=True)}">{html.escape(value)}</a></li>')
    if not items:
        return ""
    return '<aside class="related"><h2>関連ドキュメント</h2><ul>' + "".join(items) + "</ul></aside>"


def _render_backlinks(page: Page, pages_by_source: dict[str, Page]) -> str:
    incoming = [source for source in pages_by_source.values() if page.source_rel in source.outbound]
    if not incoming:
        return ""
    items = []
    for source in sorted(incoming, key=lambda item: item.source_rel):
        href = _relative_html(page.output_rel, source.source_rel)
        items.append(f'<li><a href="{html.escape(href, quote=True)}">{html.escape(source.doc.title)}</a></li>')
    return '<aside class="backlinks"><h2>このページへのリンク</h2><ul>' + "".join(items) + "</ul></aside>"


def _replace_template(template: str, values: dict[str, str], source: str) -> str:
    """テンプレートだけを1回走査し、挿入した本文を再置換しない。"""
    missing: set[str] = set()

    def replace(match: re.Match[str]) -> str:
        key = match.group(1)
        if key not in values:
            missing.add(key)
            return match.group(0)
        return values[key]

    output = TEMPLATE_TOKEN_RE.sub(replace, template)
    if missing:
        raise RenderError(
            f"{source}: HTML テンプレートに未解決の項目があります: {', '.join(sorted(missing))}"
        )
    return output


def _write_atomic(path: Path, content: str) -> bool:
    data = content.replace("\r\n", "\n").encode("utf-8")
    if path.exists() and path.read_bytes() == data:
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=f".{path.name}.", suffix=".tmp", dir=str(path.parent))
    try:
        with os.fdopen(fd, "wb") as stream:
            stream.write(data)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(tmp_name, path)
    finally:
        if os.path.exists(tmp_name):
            os.unlink(tmp_name)
    return True


def render_bundle(
    bundle: Any,
    doc_factory: Callable[[Path, Path], Any],
    output_root: Path | None = None,
    *,
    write: bool = True,
    remove_stale: bool = True,
) -> RenderReport:
    """Bundle 全体を HTML 化し、結果を返す。"""
    md = _markdown(bundle.okf03)
    site_name = str(getattr(bundle, "site_name", "") or "Docs")
    actual_output_root = (output_root or bundle.root).resolve()
    source_paths = bundle.md_files(include_reserved=True)
    pages = []
    for source in source_paths:
        source_rel = source.relative_to(bundle.root).as_posix()
        doc = bundle.document(source) if bundle.okf03 else doc_factory(source, bundle.root)
        if bundle.okf03 and not (bundle.is_reserved(doc.name) or doc.type):
            continue
        pages.append(
            Page(
                doc=doc,
                source_rel=source_rel,
                output_rel=str(PurePosixPath(source_rel).with_suffix(".html")),
            )
        )

    page_sources = {page.source_rel for page in pages}
    concepts = {page.source_rel for page in pages if page.doc.type and not bundle.is_reserved(page.doc.name)}
    successors: dict[str, str] = {}
    warnings: list[str] = []
    for page in pages:
        _prepare_page(page, md)
        _rewrite_page_links(bundle, page, page_sources, actual_output_root, warnings)
        if page.source_rel in concepts:
            if bundle.okf03:
                page.nav_trust = _trust_level(page.doc)
            for key, value in _path_fields(page.doc):
                if not isinstance(value, str) or not value:
                    continue
                target, suffix, _problem = local_reference(bundle, page.source_rel, value, path_field=True)
                linked = target in concepts
                if linked:
                    page.outbound.add(target)
                if bundle.okf03 and key == "superseded_by":
                    href = quote(_relative_html(page.output_rel, target), safe="/:@-._~!$&'()*+,;=") + suffix if linked else None
                    # _path_fields checks deprecated after coercion. Only notices require a string status.
                    if linked and isinstance(page.doc.fm.get("status"), str):
                        successors[page.source_rel] = target
                    page.replacement = (href, value)
        related = page.doc.get("related", [])
        if isinstance(related, list):
            for value in related:
                if isinstance(value, str):
                    _rewritten, target, warning = _rewrite_render_href(bundle, page, value, page_sources, actual_output_root)
                    if target:
                        page.outbound.add(target)
                    if warning:
                        warnings.append(warning)
        page.body_html = md.renderer.render(page.tokens, md.options, {})

    cycles = _successor_cycles(successors)
    template = _asset_text("page.html")
    now = dt.datetime.now(dt.timezone.utc)
    pages_by_source = {page.source_rel: page for page in pages}
    planned: list[tuple[Path, str]] = []
    for page in pages:
        target = actual_output_root.joinpath(*PurePosixPath(page.output_rel).parts)
        assets_rel = posixpath.relpath("_assets", posixpath.dirname(page.output_rel) or ".")
        long_page = len([item for item in page.headings if item.level >= 2]) >= 5 or page.char_count >= 3000
        source_hash = hashlib.sha256(page.doc.text.encode("utf-8")).hexdigest()[:16]
        source_path = bundle.root.joinpath(*PurePosixPath(page.source_rel).parts)
        source_link = os.path.relpath(source_path, target.parent).replace("\\", "/")
        type_name = page.doc.type or ("Index" if page.doc.name == "index.md" else "Log")
        values = {
            "TITLE": html.escape(page.doc.title),
            "DESCRIPTION": html.escape(
                page.doc.description or f"{page.doc.title} — {site_name} documentation"
            ),
            "SITE_NAME": html.escape(site_name),
            "LANG": "ja",
            "OKF_VERSION": html.escape("v" + (bundle.declared_version or ("0.3" if bundle.okf03 else "0.2"))),
            "ASSETS": html.escape(assets_rel, quote=True),
            "SOURCE": html.escape(page.source_rel),
            "SOURCE_LINK": html.escape(quote(source_link, safe="/:@-._~!$&'()*+,;="), quote=True),
            "SOURCE_REPO": html.escape(page.doc.repo_rel),
            "HOME_LINK": html.escape(_relative_html(page.output_rel, "index.md"), quote=True),
            "SOURCE_HASH": source_hash,
            "TYPE_CLASS": html.escape(_type_class(type_name), quote=True),
            "LONG_CLASS": " long-document" if long_page else "",
            "BREADCRUMBS": _render_breadcrumbs(page, page_sources),
            "BADGES": _render_badges(page, now),
            "REPLACEMENT_NOTICE": _replacement_notice(page, successors, cycles),
            "NAVIGATION": _render_navigation(pages, page, bundle),
            "TOC": _render_toc(page.headings),
            "CONTENT": page.body_html,
            "BUNDLE_SUMMARY": _bundle_summary(page),
            "BACKLOG": _render_backlog(pages, page, bundle),
            "RELATED": _render_related(bundle, page, page_sources, actual_output_root),
            "BACKLINKS": _render_backlinks(page, pages_by_source),
        }
        planned.append((target, _replace_template(template, values, page.source_rel)))

    assets = {
        actual_output_root / "_assets" / "docs.css": _asset_text("docs.css"),
        actual_output_root / "_assets" / "docs.js": _asset_text("docs.js"),
    }
    written = 0
    removed = 0
    if write:
        for path, content in [*planned, *assets.items()]:
            written += int(_write_atomic(path, content))
        expected = {path.resolve() for path, _content in planned}
        for old_html in actual_output_root.rglob("*.html") if remove_stale else ():
            if old_html.resolve() in expected or not old_html.is_file():
                continue
            try:
                prefix = old_html.read_text(encoding="utf-8", errors="replace")[:256]
            except OSError:
                continue
            if OWNERSHIP_MARKER in prefix:
                old_html.unlink()
                removed += 1
    artifacts = {path.relative_to(actual_output_root).as_posix(): content
                 for path, content in [*planned, *assets.items()]}
    return RenderReport(len(pages), written, removed, sorted(set(warnings)), actual_output_root, artifacts)
