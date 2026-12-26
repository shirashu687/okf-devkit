import fs from "node:fs";
import path from "node:path";
import {
  Doc,
  MarkerError,
  OkfError,
  compare,
  extractDate,
  rel,
  write,
} from "./core.mjs";
import { frontmatterBounds } from "./backlog-metadata.mjs";

const clean = (value) =>
  String(value)
    .replace(/\s*[\r\n]+\s*/g, " ")
    .trim();
const label = (value) =>
  clean(value)
    .replaceAll("\\", "\\\\")
    .replaceAll("[", "\\[")
    .replaceAll("]", "\\]");
const link = (value) =>
  value
    .replaceAll("%", "%25")
    .replaceAll("(", "%28")
    .replaceAll(")", "%29")
    .replaceAll(" ", "%20");
const displayTitle = (doc) =>
  doc.title + (doc.status === "draft" ? " (draft)" : "");
const entry = (title, href, description, extra = "") =>
  `* [${label(title)}](${link(href)})` +
  ([extra, description].filter(Boolean).map(clean).length
    ? ` - ${[extra, description].filter(Boolean).map(clean).join(" - ")}`
    : "");
function indexLink(b, dir, target) {
  return b.index.link_style === "bundle-absolute"
    ? "/" + rel(target, b.root)
    : "./" + rel(target, dir);
}
export function indexBlock(b, dir) {
  if (dir === b.backlogDir()) return backlogBlock(b, dir);
  const sections = [],
    children = [];
  for (const e of fs
    .readdirSync(dir, { withFileTypes: true })
    .sort((a, c) => compare(a.name, c.name))) {
    const sub = path.join(dir, e.name),
      idx = path.join(sub, "index.md");
    if (!e.isDirectory() || !b.includesDir(sub)) continue;
    const title =
      ((b.okf03 ? fs.lstatSync(idx, { throwIfNoEntry: false })?.isFile() : fs.existsSync(idx)) ? new Doc(idx, b).h1 : null) ||
      `${e.name}${b.index.heading_suffix}`;
    children.push(entry(title, indexLink(b, dir, idx), ""));
  }
  if (children.length)
    sections.push([b.index.subdir_section, children.sort(compare)]);
  const docs = b.docs(dir),
    active = docs.filter((d) => d.status !== "deprecated");
  const lines = (items) =>
    items
      .sort(
        (a, c) =>
          compare(a.title, c.title) || compare(a.bundleRel, c.bundleRel),
      )
      .map((d) =>
        entry(displayTitle(d), indexLink(b, dir, d.path), d.description),
      );
  for (const type of b.types) {
    const group = active.filter((d) => d.type === type);
    if (group.length) sections.push([type, lines(group)]);
  }
  const other = active.filter((d) => !b.types.includes(d.type)),
    old = docs.filter((d) => d.status === "deprecated");
  if (other.length) sections.push([b.index.other_section, lines(other)]);
  if (old.length) sections.push([b.index.deprecated_section, lines(old)]);
  return sections.length
    ? sections
        .map(([name, items]) => `## ${name}\n${items.join("\n")}`)
        .join("\n\n") + "\n"
    : "";
}
function backlogBlock(b, dir) {
  const states = b.backlog.state_order,
    priorities = b.backlog.priorities,
    groups = new Map(states.map((s) => [s, []]));
  for (const d of b.docs(dir)) {
    const state = d.get("state", "todo");
    if (!groups.has(state)) groups.set(state, []);
    groups.get(state).push(d);
  }
  const order = [
    ...states,
    ...[...groups.keys()].filter((s) => !states.includes(s)).sort(compare),
  ];
  const sections = [
    [
      "| state | 件数 |",
      "|---|---|",
      ...order.map((s) => `| ${s} | ${groups.get(s).length} |`),
    ].join("\n"),
  ];
  const rank = (d) => {
    const i = priorities.indexOf(d.get("priority", ""));
    return i < 0 ? priorities.length : i;
  };
  for (const state of order) {
    const items = groups.get(state);
    if (!items.length) continue;
    items.sort(
      state === "done"
        ? (a, c) =>
            compare(
              extractDate(c.get("done_at")) || "",
              extractDate(a.get("done_at")) || "",
            ) || compare(c.title, a.title)
        : (a, c) =>
            rank(a) - rank(c) ||
            compare(a.title, c.title) ||
            compare(a.bundleRel, c.bundleRel),
    );
    sections.push(
      `## ${state}\n` +
        items
          .map((d) =>
            entry(
              displayTitle(d),
              indexLink(b, dir, d.path),
              d.description,
              state === "done"
                ? `${extractDate(d.get("done_at")) || "日付不明"} 完了`
                : ["priority", "effort"]
                    .filter((k) => d.get(k))
                    .map((k) => "`" + d.get(k) + "`")
                    .join(" "),
            ),
          )
          .join("\n"),
    );
  }
  return sections.join("\n\n") + "\n";
}
const hasOpening = (text) => text.match(/^[^\r\n]*/)[0].trim() === "---";

export function readIndex(bundle, file) {
  const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(fs.readFileSync(file));
  // Keep legacy normalization only for indexes without metadata.
  return bundle.okf03 || hasOpening(text) ? text : text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
}

function indexBodyOffset(text, strict, where) {
  if (!hasOpening(text)) return 0;
  // Doc normalizes line endings. Locate the closing line in the original text instead.
  try {
    const [, close] = frontmatterBounds(text, strict);
    return close + text.slice(close).match(/^[^\r\n]*(?:\r\n|\r|\n|$)/)[0].length;
  } catch (e) {
    if (!(e instanceof OkfError)) throw e;
    throw new MarkerError(`${where}: ${e.message}`);
  }
}

export function renderIndex(b, dir, block = indexBlock(b, dir)) {
  const { start_marker: start, end_marker: end } = b.index,
    file = path.join(dir, "index.md");
  let auto = `${start}\n${block}${end}\n`;
  if (b.okf03 && fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink())
    throw new MarkerError(`${file}: index.md のシンボリックリンクは更新できません`);
  if (!fs.existsSync(file)) {
    const root = dir === b.root;
    return (
      (root ? `---\nokf_version: "${b.index.okf_version}"\n---\n\n` : "") +
      `# ${root ? b.index.root_heading : path.basename(dir) + b.index.heading_suffix}\n\n${auto}`
    );
  }
  const text = readIndex(b, file);
  const offset = indexBodyOffset(text, b.okf03, rel(file, b.repo));
  const newline = text.includes("\r\n") ? "\r\n" : "\n";
  auto = auto.replaceAll("\n", newline);
  const body = text.slice(offset);
  const ns = body.split(start).length - 1, ne = body.split(end).length - 1;
  if (!ns && !ne) {
    if (b.okf03 || offset) return text + newline.repeat(text.endsWith(newline) ? 1 : 2) + auto;
    return text.replace(/\n+$/, "") + "\n\n" + auto;
  }
  if (ns === 1 && ne === 1 && body.indexOf(start) < body.indexOf(end))
    return (
      text.slice(0, offset + body.indexOf(start)) +
      auto.slice(0, -newline.length) +
      body.slice(body.indexOf(end) + end.length)
    );
  throw new MarkerError(
    `${rel(file, b.repo)}: 自動生成マーカーが破損しています（start ${ns} 個 / end ${ne} 個）。1 組を正しい順序に修正してください。`,
  );
}
export function planIndex(b) {
  const plan = [],
    errors = [];
  for (const dir of b.dirs()) {
    try {
      plan.push([path.join(dir, "index.md"), renderIndex(b, dir)]);
    } catch (e) {
      if (!(e instanceof MarkerError)) throw e;
      errors.push(e);
    }
  }
  return { plan, errors };
}
export function cmdIndex(b, args = {}) {
  const { plan, errors } = planIndex(b);
  if (errors.length) {
    console.error(
      "index.md の自動生成マーカーが壊れています。書き込みを中止しました:",
    );
    for (const e of errors) console.error(`  ${e.message}`);
    return 1;
  }
  const changed = [];
  for (const [file, content] of plan) {
    if (fs.existsSync(file) && readIndex(b, file) === content) continue;
    changed.push(rel(file, b.repo));
    if (args.write) write(file, Buffer.from(content));
  }
  if (args.check && changed.length) {
    console.log("index.md が最新ではありません:");
    changed.forEach((p) => console.log(`  ${p}`));
    return 1;
  }
  if (changed.length) {
    console.log(
      `index.md を ${changed.length} 件 ${args.write ? "更新しました" : "更新が必要です（--write で書き込み）"}:`,
    );
    changed.forEach((p) => console.log(`  ${p}`));
  } else if (!args.quiet) console.log("index.md はすべて最新です。");
  return 0;
}
