import fs from "node:fs";
import path from "node:path";
import {
  Doc,
  MarkerError,
  OkfError,
  compare,
  extractDate,
  isMap,
  parseYaml,
  rel,
  write,
} from "./core.mjs";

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

// Match Python's whitespace set plus BOM, including NEL and the four C0 separators.
const hasOpening = (text) =>
  /^[\s\u0085\u001c-\u001f]*---[\s\u0085\u001c-\u001f]*$/u.test(text.match(/^[^\r\n]*/)[0]);

export function readIndex(bundle, file) {
  const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(fs.readFileSync(file));
  // Keep legacy normalization only for indexes without metadata.
  return bundle.okf03 || hasOpening(text) ? text : text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
}

function indexBodyOffset(text, strict, where) {
  if (!hasOpening(text)) return 0;
  const lines = text.matchAll(/([^\r\n]*)(?:\r\n?|\n|$)/g);
  const first = lines.next().value;
  if (first[1].replace(/^\uFEFF/, "") !== "---")
    throw new MarkerError(`${where}: frontmatter の開始行は \`---\` だけにしてください`);
  let validate = false;
  for (const line of lines) {
    const value = line[1];
    if (value === "---" && !validate) return line.index + line[0].length;
    // Never skip a padded fence in search of a later Markdown rule. Only
    // YAML indentation and a strict YAML document end can be internal.
    if (!/^[\s\u0085\u001c-\u001f]*(?:---|\.\.\.)(?:$|[\s\u0085\u001c-\u001f])/u.test(value)) continue;
    if (value.startsWith(" ") || (strict && /^\.\.\.(?:[ \t]+#[^\r\n]*)?$/.test(value))) {
      validate = true;
      continue;
    }
    if (value !== "---" && value !== "...") break;
    // Normalize only the parser input. The offset always refers to the original.
    const yaml = text.slice(first[0].length, line.index).replace(/\r\n?/g, "\n");
    try {
      const header = parseYaml(yaml, where, strict);
      if (isMap(header) && (value === "---" || ["0.1", "0.2", 0.1, 0.2].includes(header.okf_version)))
        return line.index + line[0].length;
    } catch (e) {
      if (!(e instanceof OkfError)) throw e;
    }
    break;
  }
  throw new MarkerError(`${where}: frontmatter の終端を確定できません。列頭の \`---\` を確認してください`);
}

function markerMatches(body, marker) {
  // Match line breaks as units, keeping the original offsets and marker bytes.
  const pattern = marker.split("\n").map(RegExp.escape).join(String.raw`(?:\r\n|\r(?!\n)|(?<!\r)\n)`);
  return [...body.matchAll(new RegExp(pattern, "g"))];
}

export function renderIndex(b, dir, block = indexBlock(b, dir)) {
  const file = path.join(dir, "index.md");
  const start = String(b.index.start_marker).replace(/\r\n?/g, "\n");
  const end = String(b.index.end_marker).replace(/\r\n?/g, "\n");
  if (!start || !end) throw new MarkerError(`${file}: 空の自動生成マーカーは使えません`);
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
  const body = text.slice(offset);
  const starts = markerMatches(body, start), ends = markerMatches(body, end);
  const ns = starts.length, ne = ends.length;
  // A generated LF must not combine with a preserved CR on the first write.
  const prefix = ns ? text.slice(0, offset + starts[0].index + starts[0][0].length) : text;
  const newline = text.includes("\r\n") || prefix.endsWith("\r") ? "\r\n" : "\n";
  if (!ns && !ne) {
    auto = auto.replaceAll("\n", newline);
    if (b.okf03 || offset) {
      const separator = text.endsWith(newline) || text.endsWith("\r") ? newline : newline.repeat(2);
      return text + separator + auto;
    }
    return text.replace(/\n+$/, "") + "\n\n" + auto;
  }
  if (ns === 1 && ne === 1 && starts[0].index + starts[0][0].length <= ends[0].index)
    return (
      prefix + newline + block.replaceAll("\n", newline) +
      body.slice(ends[0].index)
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
