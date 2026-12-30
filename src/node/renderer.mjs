import { BacklogMetadata } from "./backlog-metadata.mjs";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { planCleanup, printPlan, executeCleanup, writeManifest } from "./render-cleanup.mjs";
import { openBrowser } from "./browser.mjs";
import { createHash } from "node:crypto";
import MarkdownIt from "markdown-it";
import footnote from "markdown-it-footnote";
import {
  Doc,
  OkfError,
  compare,
  dataDir,
  inside,
  localReference,
  read,
  rel,
  write,
} from "./core.mjs";

const owned = "<!-- okf-devkit-owned:v1 -->";
const escape = (s, quotes = true) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', quotes ? "&quot;" : '"')
    .replaceAll("'", quotes ? "&#x27;" : "'");
const htmlPath = (s) => s.replace(/\.[^.\/]+$/, ".html");
const relativeHtml = (from, to) =>
  path.posix.relative(path.posix.dirname(from), htmlPath(to));
const asset = (name) => read(path.join(dataDir, "assets", name));
function* tokens(items) {
  for (const t of items) {
    yield t;
    if (t.children) yield* tokens(t.children);
  }
}
export function rewriteHref(source, output, href, sources) {
  if (!href || /^(?:#|\/\/|[a-zA-Z][a-zA-Z0-9+.-]*:)/.test(href))
    return [href, null, null];
  const match = href.match(/^([^?#]*)(\?[^#]*)?(#.*)?$/),
    raw = match?.[1];
  if (!raw || !(/\.md$/i.test(raw) || raw.endsWith("/")))
    return [href, null, null];
  let decoded;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    decoded = raw;
  }
  let target = decoded.startsWith("/")
    ? decoded.replace(/^\/+/, "")
    : path.posix.join(path.posix.dirname(source), decoded);
  if (decoded.endsWith("/")) target = path.posix.join(target, "index.md");
  target = path.posix.normalize(target);
  if (target === ".." || target.startsWith("../"))
    return [
      href,
      null,
      `${source}: Bundle 外を指すリンクを保持しました: ${href}`,
    ];
  target = target.replace(/^[./]+/, "");
  if (!sources.has(target))
    return [
      href,
      null,
      `${source}: HTML 化できないリンク先を保持しました: ${href}`,
    ];
  const relative = relativeHtml(output, target),
    encoded = encodeURI(relative).replaceAll("#", "%23").replaceAll("?", "%3F");
  return [encoded + (match[2] || "") + (match[3] || ""), target, null];
}
const encodePath = (s) => encodeURI(s).replaceAll("#", "%23").replaceAll("?", "%3F");

function renderHref(bundle, page, value, sources, output) {
  if (!bundle.okf03) return rewriteHref(page.source, page.output, value, sources);
  let [target, suffix, problem] = localReference(bundle, page.source, value);
  if (target === null) {
    if (problem === "outside")
      return [value, null, `${page.source}: Bundle 外を指すリンクを保持しました: ${value}`];
    if (problem === "missing" && /(?:\.md|\/)$/i.test(value.split(/[?#]/, 1)[0]))
      return [value, null, `${page.source}: HTML 化できないリンク先を保持しました: ${value}`];
    return [value, null, null];
  }
  if (fs.statSync(path.join(bundle.root, target)).isDirectory()) {
    const index = path.posix.join(target, "index.md");
    if (sources.has(index)) target = index;
  }
  if (sources.has(target)) return [encodePath(relativeHtml(page.output, target)) + suffix, target, null];
  return [encodePath(rel(path.join(bundle.root, target), path.dirname(path.join(output, page.output)))) + suffix, null, null];
}

function* pathFields(doc) {
  for (const key of ["resource", "computation", "superseded_by"])
    if (key !== "superseded_by" || doc.status === "deprecated") yield [key, doc.get(key)];
  const sources = doc.get("sources");
  for (const source of Array.isArray(sources) ? sources : [sources])
    yield ["sources", source?.resource];
  for (const key of ["executor", "attester"])
    yield [key, doc.get(key)?.resource];
}

function markdown(okf03) {
  const md = new MarkdownIt("commonmark", {
    html: false,
    linkify: false,
    typographer: false,
  }).enable("table");
  if (okf03) md.use(footnote);
  const fence = md.renderer.rules.fence;
  md.renderer.rules.fence = (items, i, options, env, self) => {
    const t = items[i],
      language = t.info.trim().split(/\s+/)[0];
    if (language.toLowerCase() === "mermaid")
      return `<figure class="diagram"><div class="mermaid" data-mermaid-source="true">${escape(t.content, false)}</div><figcaption>Mermaid diagram</figcaption></figure>\n`;
    const rendered = fence(items, i, options, env, self);
    return (t.content.match(/\n/g) || []).length > 40
      ? `<details class="long-code"><summary>長いコードを表示（${escape(language || "code")}）</summary>${rendered}</details>\n`
      : rendered;
  };
  md.renderer.rules.table_open = () => '<div class="table-scroll"><table>\n';
  md.renderer.rules.table_close = () => "</table></div>\n";
  return md;
}
// Bound the text repeated in every sidebar. Older records only have an introductory paragraph.
function decisionText(items) {
  const sections = new Set(["背景", "課題", "制約", "課題・制約", "決定", "判断", "理由", "理由と境界", "理由と影響"]);
  const excerpts = new Map();
  const limit = text => [...text].slice(0, 160).join("");
  let section = null, intro = "";
  for (let i = 1; i < items.length; i++) {
    const previous = items[i - 1], inline = items[i];
    if (inline.type !== "inline") continue;
    if (previous.type === "heading_open" && previous.tag !== "h1") {
      if (previous.level !== 0) continue;
      section = previous.tag === "h2" ? inline.content.trim() : "";
      continue;
    }
    if (previous.type !== "paragraph_open") continue;
    const parts = [];
    let autolink = false;
    for (const part of inline.children || []) {
      if (part.type === "link_open") autolink = part.markup === "autolink";
      else if (part.type === "link_close") autolink = false;
      else if (!autolink && ["text", "code_inline"].includes(part.type)) parts.push(part.content);
      else if (["softbreak", "hardbreak"].includes(part.type)) parts.push(" ");
    }
    const text = parts.join("").trim().replace(/\s+/g, " ");
    if (section === null && previous.level === 0 && !intro) intro = limit(text);
    else if (sections.has(section) && text)
      excerpts.set(section, limit(((excerpts.get(section) || "") + " " + text).trim()));
  }
  return section === null ? intro : [...excerpts.values()].join("\n");
}
function prepare(doc, b, md) {
  const source = rel(doc.path, b.root),
    output = htmlPath(source),
    used = new Map(),
    headings = [],
    parts = [];
  const items = md.parse(
    doc.body.replace(/^\s*<!--\s*okf:auto:(?:start|end)\s*-->\s*$/gm, ""),
    {},
  );
  items.forEach((t, i) => {
    if (t.type === "heading_open" && items[i + 1]) {
      const title = items[i + 1].content.trim(),
        level = Number(t.tag.slice(1));
      const slug =
        title
          .normalize("NFKC")
          .trim()
          .toLowerCase()
          .replace(/[`*_~\[\](){}<>]/g, "")
          .replace(/[^\p{L}\p{N}_\-\u3040-\u30ff\u3400-\u9fff]+/gu, "-")
          .replace(/^[-_]+|[-_]+$/g, "") || "section";
      const count = (used.get(slug) || 0) + 1;
      used.set(slug, count);
      const anchor = slug + (count === 1 ? "" : `-${count}`);
      t.attrSet("id", anchor);
      headings.push({ title, level, anchor });
    }
    if (["inline", "fence", "code_block"].includes(t.type))
      parts.push(t.content);
  });
  return {
    doc,
    source,
    output,
    items,
    decisionText: doc.type === "Decision Record" ? decisionText(items) : "",
    headings,
    charCount: [...parts.join("").replace(/\s+/g, "")].length,
    outbound: new Set(),
  };
}
function backlogState(page) {
  const value = page.doc.get("state");
  return value !== null && String(value) ? String(value) : "未設定";
}
function backlogProgress(pages, current, b) {
  const directory = rel(b.backlogDir(), b.root);
  if (!["index.md", `${directory}/index.md`].includes(current.source)) return "";
  const items = pages.filter(p => p.doc.type === "Backlog Item" && path.posix.dirname(p.source) === directory);
  const states = [...new Set([...(b.backlog.state_order?.length ? b.backlog.state_order : ["doing", "todo", "done", "dropped"]), ...(b.backlog.states || [])].map(String))];
  states.push(...[...new Set(items.map(backlogState))].filter(s => !states.includes(s)).sort(compare));
  const chunks = ['<section class="backlog-progress" aria-label="Backlog 進捗"><h2>Backlog 進捗</h2>',
    `<p>全 ${items.length} 件 · <code>${escape(directory)}/</code></p>`, '<ul class="backlog-counts">'];
  for (const state of states) chunks.push(`<li><span class="badge state">${escape(state)}</span> ${items.filter(p => backlogState(p) === state).length} 件</li>`);
  chunks.push('</ul>');
  if (!items.length) chunks.push('<p>Backlog Item はありません。</p>');
  else {
    const { entries, issues } = new BacklogMetadata(b).readyItems();
    const ready = new Set(entries.map(entry => entry.path));
    const invalid = new Set(issues.map(issue => issue.path));
    chunks.push('<div class="backlog-tools" hidden><button type="button" class="backlog-view-toggle" aria-pressed="false">カンバン表示</button><label>進捗 <select class="backlog-stage"><option value="">すべて</option><option>着手可能</option><option>進行中</option><option>対応待ち</option></select></label><label>ラベル <select class="backlog-label"><option value="">すべて</option></select></label><label>Backlog を検索 <input class="backlog-search" type="search" placeholder="タイトル・ID・状態"></label><p class="backlog-search-status" aria-live="polite"></p></div><div class="backlog-groups">');
    for (const state of states) {
      const group = items.filter(p => backlogState(p) === state).sort((a,b) => compare(a.source,b.source));
      const opened = !['done','dropped'].includes(state);
      chunks.push(`<details class="backlog-group" data-default-open="${opened}"${opened ? ' open' : ''}><summary><span class="badge state">${escape(state)}</span> ${group.length} 件</summary><ul class="backlog-items">`);
      for (const p of group) {
        const href = encodeURI(relativeHtml(current.output, p.source)).replaceAll('#','%23').replaceAll('?','%3F');
        const metadata = ['priority','effort'].filter(key => p.doc.fm[key] && (b.backlog[key === 'priority' ? 'priorities' : 'efforts'] || []).includes(p.doc.fm[key])).map(key => `<span>${key}: ${escape(String(p.doc.fm[key]))}</span>`).join('');
        const { blocked_by, parent, labels } = p.doc.fm;
        const strings = value => Array.isArray(value) ? value.filter(v => typeof v === "string" && v.trim()) : [];
        const dependencies = strings(blocked_by).join(", ");
        const tags = strings(labels);
        const owner = typeof parent === "string" ? parent : "";
        const raw = typeof p.doc.fm.state === "string" ? p.doc.fm.state.trim() : "";
        const progress = ready.has(p.doc.repoRel) ? "着手可能" : raw === "doing" ? "進行中" : raw === "todo" ? "対応待ち" : "";
        const reason = progress !== "対応待ち" ? "" :
          invalid.has(p.doc.repoRel) || !dependencies ? "（ID・依存を要確認）" : "（依存先未完了）";
        const details = [
          progress && `<strong>${progress}${reason}</strong>`,
          dependencies && `<span>依存: ${escape(dependencies)}</span>`,
          owner && `<span>親: ${escape(owner)}</span>`,
          ...tags.map(tag => `<span class="backlog-tag">${escape(tag)}</span>`),
        ].join("");
        const search = [p.doc.title, p.source, state, p.doc.fm.priority || "", p.doc.fm.effort || "",
          progress, dependencies, owner, ...tags].join(" ").toLowerCase();
        chunks.push(`<li class="backlog-card" data-progress="${progress}" data-backlog-search="${escape(search)}"><a class="backlog-title" href="${escape(href)}">${escape(p.doc.title)}</a><div class="backlog-meta">${details}<code>${escape(p.source)}</code>${metadata}</div></li>`);
      }
      chunks.push('</ul></details>');
    }
    chunks.push('</div>');
  }
  chunks.push('</section>');
  return chunks.join('');
}
function navigation(pages, current, b) {
  const files = new Map(), children = new Map();
  for (const page of pages) {
    let directory = path.posix.dirname(page.source);
    if (!files.has(directory)) files.set(directory, []);
    files.get(directory).push(page);
    while (directory !== ".") {
      const parent = path.posix.dirname(directory);
      if (!children.has(parent)) children.set(parent, new Set());
      children.get(parent).add(directory);
      directory = parent;
    }
  }
  const configured = b.layers.map(layer => [String(b.cfg.layer_dirs?.[layer] || layer), String(layer)]);
  const rank = directory => {
    const positions = configured.flatMap(([mapped], i) => mapped === directory || mapped.startsWith(directory + "/") ? [i] : []);
    return positions.length ? Math.min(...positions) : configured.length;
  };
  function subtree(directory) {
    const chunks = ['<ul>'];
    for (const p of (files.get(directory) || []).sort((a,b) => Number(a.doc.name !== "index.md") - Number(b.doc.name !== "index.md") || compare(a.source,b.source))) {
      const active = p.source === current.source ? ' aria-current="page" class="active"' : "";
      const href = encodeURI(relativeHtml(current.output,p.source)).replaceAll("#", "%23").replaceAll("?", "%3F");
      const tags = p.doc.get("tags", []);
      const state = p.doc.type === "Backlog Item" ? backlogState(p)
        : p.doc.type === "Decision Record" ? p.doc.status : "";
      const tagText = Array.isArray(tags) ? tags.filter((tag) => typeof tag === "string").join(" ")
        : b.okf03 && typeof tags === "string" ? tags : "";
      const search = [p.doc.title, p.doc.description, p.doc.type, p.source, state, tagText].join(" ").toLowerCase();
      const progress = state ? ` · ${escape(state)}` : "";
      const decision = p.decisionText ? ` data-decision="${escape(p.decisionText)}"` : "";
      const trust = p.navTrust ? ` data-trust="${p.navTrust[0]}"` : "";
      const label = p.navTrust ? ` · <span class="nav-trust">${p.navTrust[1]}</span>` : "";
      const preview = decision ? '<span class="decision-match"></span>' : "";
      chunks.push(`<li data-search="${escape(search)}"${decision}${trust}><a href="${escape(href)}"${active}>${escape(p.doc.title)}<small><code>${escape(p.doc.name)}</code>${progress}${label}</small>${preview}</a></li>`);
    }
    for (const child of [...(children.get(directory) || [])].sort((a,b) => rank(a) - rank(b) || compare(a,b))) {
      const containsCurrent = current.source.startsWith(child + "/");
      let label = path.posix.basename(child);
      const layer = configured.find(([mapped]) => mapped === child)?.[1];
      if (layer && layer !== label) label = `${layer} · ${label}`;
      chunks.push(`<li class="nav-directory"><details data-current="${containsCurrent ? "true" : "false"}"${containsCurrent ? " open" : ""}><summary title="${escape(child)}">${escape(label)}</summary>${subtree(child)}</details></li>`);
    }
    chunks.push('</ul>'); return chunks.join('');
  }
  return '<section><h2>ドキュメント</h2>' + subtree(".") + '</section>';
}
function breadcrumbs(page, sources) {
  const parts = page.source.split("/"),
    crumbs = [
      `<a href="${escape(relativeHtml(page.output, "index.md"))}">docs</a>`,
    ];
  for (let i = 0; i < parts.length - 1; i++) {
    const source = parts.slice(0, i + 1).join("/") + "/index.md";
    crumbs.push(
      sources.has(source)
        ? `<a href="${escape(relativeHtml(page.output, source))}">${escape(parts[i])}</a>`
        : `<span>${escape(parts[i])}</span>`,
    );
  }
  if (page.source !== "index.md")
    crumbs.push(`<span>${escape(page.doc.title)}</span>`);
  return (
    '<nav class="breadcrumbs" aria-label="パンくず">' +
    crumbs.join('<span aria-hidden="true">/</span>') +
    "</nav>"
  );
}
function bundleSummary(page) {
  if (page.source !== "index.md" || !page.doc.okf03) return "";
  // Read only declared strings. Doc.title can fall back to a heading or filename.
  const normalized = (s) => s.replace(/[\s\u0085\u001c-\u001f]+/gu, " ").trim();
  const field = (key) => {
    const value = page.doc.fm[key];
    return typeof value === "string" && normalized(value) ? value : "";
  };
  const title = field("title"), description = field("description"), license = field("license");
  const titleText = normalized(title);
  const repeatsHeading = title && page.items.some((token, i) => {
    if (token.type !== "heading_open" || token.tag !== "h1") return false;
    const inline = page.items[i + 1];
    const visible = inline.children.map((part) =>
      ["softbreak", "hardbreak"].includes(part.type) ? " " : part.content).join("");
    return [inline.content, visible].some((s) => normalized(s) === titleText);
  });
  const parts = [];
  if (title && !repeatsHeading) parts.push('<p class="bundle-title">' + escape(title) + '</p>');
  if (description) parts.push('<p>' + escape(description) + '</p>');
  if (license) parts.push('<p class="bundle-license">ライセンス <span>' + escape(license) + '</span></p>');
  return parts.length ? '<section class="bundle-summary" aria-label="バンドル概要">' + parts.join("") + '</section>' : "";
}

function trustLevel(doc) {
  const verified = doc.get("verified", []);
  const tier = doc.okf03 ? doc.currentTrust() : null;
  const labels = { unverified: "未検証", "machine-confirmed": "機械確認済み", "human-reviewed": "人間レビュー済み" };
  return tier ? [tier, labels[tier]] :
    !Array.isArray(verified) || !verified.length
      ? ["unverified", "未検証"]
      : verified.some((v) => String(v?.by || "").startsWith("human:"))
        ? ["human-reviewed", "人間レビュー済み"]
        : ["machine-confirmed", "機械確認済み"];
}

function badges(page, now) {
  const { doc } = page;
  const type = doc.type || (doc.name === "index.md" ? "Index" : doc.name === "log.md" ? "Log" : "Document");
  const trust = page.navTrust ?? trustLevel(doc);
  const values = [["type", type], [`status-${doc.status}`, doc.status], trust];
  const freshness = doc.okf03 ? doc.okfFreshness(now) : null;
  if (freshness) values.push([freshness, freshness === "stale" ? "要再確認" : "stale_after の形式不正"]);
  if (doc.type === "Backlog Item")
    for (const k of ["state", "priority", "effort", "ai"])
      if (doc.get(k) !== null) values.push([k, `${k}: ${doc.get(k)}`]);
  return (
    '<div class="badges">' +
    values
      .map(
        ([css, label]) =>
          `<span class="badge ${escape(css)}">${escape(label)}</span>`,
      )
      .join("") +
    "</div>"
  );
}
function toc(headings) {
  const visible = headings.filter((h) => h.level >= 2);
  if (visible.length < 3) return "";
  return (
    '<nav class="toc" aria-label="ページ内目次"><h2>目次</h2><ol>' +
    visible
      .map(
        (h) =>
          `<li class="toc-level-${Math.max(0, h.level - 2)}"><a href="#${escape(h.anchor)}">${escape(h.title)}</a></li>`,
      )
      .join("") +
    "</ol></nav>"
  );
}
function successorCycles(successors) {
  // Each concept has at most one successor. Memoize the whole path, including
  // entries leading into a cycle, without recursing through long chains.
  const cycles = new Map();
  for (const start of successors.keys()) {
    if (cycles.has(start)) continue;
    const path = new Set();
    let current = start;
    while (successors.has(current) && !cycles.has(current) && !path.has(current)) {
      path.add(current);
      current = successors.get(current);
    }
    const loops = path.has(current) || cycles.get(current) === true;
    for (const source of path) cycles.set(source, loops);
  }
  return cycles;
}

function replacementNotice(page, successors, cycles) {
  if (!page.replacement || typeof page.doc.fm.status !== "string") return "";
  let message;
  if (!successors.has(page.source))
    message = "指定された後継文書をこのバンドル内で確認できません。";
  else if (successors.get(page.source) === page.source)
    message = "後継文書にこの文書自身が指定されています。";
  else if (cycles.get(page.source))
    message = "後継文書をたどると参照が循環します。";
  else return "";
  return '<aside class="replacement-notice" role="note"><strong>この文書は廃止されました</strong><p>' +
    message + '</p></aside>';
}

function related(bundle, page, sources, output) {
  const raw = page.doc.get("related", []);
  const items = (Array.isArray(raw) ? raw : [])
    .filter((v) => typeof v === "string")
    .flatMap((v) => {
      const [href, target] = renderHref(bundle, page, v, sources, output);
      return target
        ? [`<li><a href="${escape(href)}">${escape(v)}</a></li>`]
        : [];
    });
  if (page.replacement) {
    const [href, value] = page.replacement;
    const display = href ? `<a href="${escape(href)}">${escape(value)}</a>` : escape(value);
    items.unshift(`<li>後継文書 — ${display}</li>`);
  }
  return items.length
    ? '<aside class="related"><h2>関連ドキュメント</h2><ul>' +
        items.join("") +
        "</ul></aside>"
    : "";
}
function backlinks(page, pages) {
  const incoming = pages
    .filter((p) => p.outbound.has(page.source))
    .sort((a, b) => compare(a.source, b.source));
  return incoming.length
    ? '<aside class="backlinks"><h2>このページへのリンク</h2><ul>' +
        incoming
          .map(
            (p) =>
              `<li><a href="${escape(relativeHtml(page.output, p.source))}">${escape(p.doc.title)}</a></li>`,
          )
          .join("") +
        "</ul></aside>"
    : "";
}
export function renderBundle(b, output = b.root, doWrite = true, removeStale = true) {
  output = inside(b.repo, output);
  const md = markdown(b.okf03),
    pages = b.files(true).map((p) => new Doc(p, b))
      .filter((doc) => !b.okf03 || b.isReserved(doc.name) || doc.type)
      .map((doc) => prepare(doc, b, md)),
    sources = new Set(pages.map((p) => p.source)),
    concepts = new Set(pages.filter((p) => p.doc.type && !b.isReserved(p.doc.name)).map((p) => p.source)),
    successors = new Map(),
    warnings = [];
  for (const page of pages) {
    for (const token of tokens(page.items)) {
      const attr = token.type === "link_open" ? "href"
        : b.okf03 && token.type === "image" ? "src" : null;
      if (attr) {
        const [href, target, warning] = renderHref(b, page, token.attrGet(attr), sources, output);
        token.attrSet(attr, href);
        if (target) page.outbound.add(target);
        if (warning) {
          token.attrJoin("class", "is-broken");
          warnings.push(warning);
        }
      }
    }
    if (concepts.has(page.source)) {
      if (b.okf03) page.navTrust = trustLevel(page.doc);
      for (const [key, value] of pathFields(page.doc)) {
        if (typeof value !== "string" || !value) continue;
        const [target, suffix] = localReference(b, page.source, value, true);
        const linked = concepts.has(target);
        if (linked) page.outbound.add(target);
        if (b.okf03 && key === "superseded_by") {
          // pathFields checks deprecated after coercion. Only notices require a string status.
          if (linked && typeof page.doc.fm.status === "string") successors.set(page.source, target);
          page.replacement = [linked ? encodePath(relativeHtml(page.output, target)) + suffix : null, value];
        }
      }
    }
    const refs = page.doc.get("related", []);
    if (Array.isArray(refs))
      for (const ref of refs.filter((r) => typeof r === "string")) {
        const [, target, warning] = renderHref(b, page, ref, sources, output);
        if (target) page.outbound.add(target);
        if (warning) warnings.push(warning);
      }
    page.body = md.renderer.render(page.items, md.options, {});
  }
  const cycles = successorCycles(successors);
  const template = asset("page.html"), now = new Date(),
    plan = [];
  for (const p of pages) {
    const target = inside(output, path.join(output, p.output)),
      type = p.doc.type || (p.doc.name === "index.md" ? "Index" : "Log");
    const values = {
      TITLE: escape(p.doc.title),
      DESCRIPTION: escape(
        p.doc.description || `${p.doc.title} — ${b.siteName} documentation`,
      ),
      SITE_NAME: escape(b.siteName),
      LANG: "ja",
      OKF_VERSION: escape("v" + (b.declaredVersion || (b.okf03 ? "0.3" : "0.2"))),
      ASSETS: escape(
        path.posix.relative(path.posix.dirname(p.output), "_assets"),
      ),
      SOURCE: escape(p.source),
      SOURCE_LINK: escape(encodeURI(rel(p.doc.path, path.dirname(target))).replaceAll("#", "%23").replaceAll("?", "%3F")),
      SOURCE_REPO: escape(rel(p.doc.path, b.repo)),
      HOME_LINK: escape(relativeHtml(p.output, "index.md")),
      SOURCE_HASH: createHash("sha256")
        .update(p.doc.text)
        .digest("hex")
        .slice(0, 16),
      TYPE_CLASS: escape(
        type
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "") || "document",
      ),
      LONG_CLASS:
        p.headings.filter((h) => h.level >= 2).length >= 5 ||
        p.charCount >= 3000
          ? " long-document"
          : "",
      BREADCRUMBS: breadcrumbs(p, sources),
      BADGES: badges(p, now),
      REPLACEMENT_NOTICE: replacementNotice(p, successors, cycles),
      NAVIGATION: navigation(pages, p, b),
      TOC: toc(p.headings),
      CONTENT: p.body,
      BUNDLE_SUMMARY: bundleSummary(p),
      BACKLOG: backlogProgress(pages, p, b),
      RELATED: related(b, p, sources, output),
      BACKLINKS: backlinks(p, pages),
    };
    plan.push([
      target,
      template.replace(/\{\{([A-Z0-9_]+)\}\}/g, (_m, k) => {
        if (!(k in values))
          throw new OkfError(`HTML テンプレートに未解決の項目があります: ${k}`);
        return values[k];
      }),
    ]);
  }
  const expected = new Set(plan.map(([p]) => p));
  for (const name of ["docs.css", "docs.js"])
    plan.push([
      inside(output, path.join(output, "_assets", name)),
      asset(name),
    ]);
  let written = 0,
    removed = 0;
  if (doWrite) {
    for (const [file, content] of plan) written += Number(write(file, content));
    const clean = (dir) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const file = path.join(dir, e.name);
        if (e.isDirectory()) clean(file);
        else if (
          e.isFile() &&
          e.name.endsWith(".html") &&
          !expected.has(file) &&
          read(file).slice(0, 256).includes(owned)
        ) {
          fs.unlinkSync(file);
          removed++;
        }
      }
    };
    if (removeStale) clean(output);
  }
  return {
    pages: pages.length,
    written,
    removed,
    warnings: [...new Set(warnings)].sort(compare),
    output,
    artifacts: Object.fromEntries(plan.map(([file, content]) => [rel(file, output), content])),
  };
}
export async function cmdRender(b, args, open = openBrowser, collect = null) {
  if (args.cleanupFrom && args.hook) throw new OkfError("render cleanup: --cleanup-from cannot be combined with --hook");
  if (args.cleanupFrom && [args.cleanupFrom, args.output || "_site"].some(p => p.split(/[\\/]/).includes('..'))) throw new OkfError("render cleanup: parent traversal in path");
  const output = path.resolve(b.repo, args.output || "_site");
  let cleanup;
  if (args.cleanupFrom) {
    const old = path.resolve(b.repo, args.cleanupFrom);
    const target = renderBundle(b, output, false);
    const legacy = renderBundle(b, old, false);
    cleanup = planCleanup(b.repo, output, old, target.artifacts, legacy.artifacts);
    printPlan(cleanup);
  }
  const report = renderBundle(b, output, !args.check, !cleanup);
  if (!args.check) {
    writeManifest(b.repo, output, report.artifacts);
    if (cleanup) executeCleanup(cleanup);
  }
  if (args.hook) {
    console.log("{}");
    return 0;
  }
  if (collect) {
    collect({warnings: report.warnings.length});
    return args.failWarnings && report.warnings.length ? 1 : 0;
  }
  report.warnings.forEach((w) => console.error(`warn: ${w}`));
  console.log(
    `HTML ${args.check ? "検証" : "生成"}: ${report.pages} ページ / 書き込み ${report.written} 件 / 削除 ${report.removed} 件 / warn ${report.warnings.length} 件 -> ${report.output}`,
  );
  if (args.open && !args.check) {
    const homepage = path.join(report.output, "index.html");
    if (!fs.existsSync(homepage)) console.error(`warn: トップページがありません: ${homepage}`);
    else {
      const url = pathToFileURL(homepage).href;
      try { await open(url); }
      catch { console.error(`warn: ブラウザを開けません: ${url}`); }
    }
  }
  return args.failWarnings && report.warnings.length ? 1 : 0;
}
