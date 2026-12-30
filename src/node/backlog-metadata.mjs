import fs from "node:fs";
import path from "node:path";
import { Doc, OkfError, compare, dateOnly, isMap, parseYaml } from "./core.mjs";

const metadataFields = ["blocked_by", "parent", "labels"];
const listOfStrings = (value) => Array.isArray(value) &&
  value.every((item) => typeof item === "string" && item.trim()) &&
  new Set(value).size === value.length;

export function backlogIdPattern(bundle) {
  const prefix = String(bundle.backlog.prefix ?? "B").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return `${prefix}-[0-9]{4}`;
}

export function frontmatterBounds(text, strict) {
  const lines = text.matchAll(/[^\r\n]*(?:\r\n|\r|\n|$)/g);
  const opening = lines.next().value[0];
  const newline = opening.match(/(?:\r\n|\r|\n)$/)?.[0];
  const marker = opening.replace(/^\uFEFF/, "").replace(/[\r\n]+$/, "");
  if ((strict ? marker : marker.trim()) === "---") {
    const indent = marker.match(/^\s*/)[0];
    for (const line of lines) {
      const closer = line[0].replace(/[\r\n]+$/, "");
      // An indented marker within a YAML block scalar is data.
      if (strict ? closer === "---" : ["---", "...", indent + "---", indent + "..."].includes(closer.trimEnd()))
        return [opening.length, line.index, newline];
    }
  }
  throw new OkfError("frontmatter の開始または終端がありません");
}

export function metadataFile(bundle, file, entry) {
  return entry.isFile() && entry.name.endsWith(".md") &&
    !bundle.isReserved(entry.name) && !bundle.excluded(file);
}

export function labelVocabulary(bundle) {
  if (!Object.hasOwn(bundle.backlog, "labels")) return null;
  if (!listOfStrings(bundle.backlog.labels))
    throw new OkfError("`backlog.labels` は重複しない空でない文字列の一覧で指定してください");
  return bundle.backlog.labels;
}

function cycleMembers(edges) {
  // Find cyclic components using finish order and reverse edges without recursion.
  const reverse = new Map([...edges.keys()].map((id) => [id, []]));
  for (const [source, targets] of edges)
    for (const target of targets) reverse.get(target).push(source);
  const visited = new Set(), finish = [];
  for (const item of edges.keys()) {
    if (visited.has(item)) continue;
    visited.add(item);
    const stack = [[item, edges.get(item).values()]];
    while (stack.length) {
      const [current, successors] = stack.at(-1);
      const next = successors.next();
      if (next.done) {
        stack.pop();
        finish.push(current);
      } else if (!visited.has(next.value)) {
        visited.add(next.value);
        stack.push([next.value, edges.get(next.value).values()]);
      }
    }
  }
  visited.clear();
  const cyclic = new Set();
  for (const item of finish.reverse()) {
    if (visited.has(item)) continue;
    const component = [item];
    visited.add(item);
    for (const current of component)
      for (const source of reverse.get(current))
        if (!visited.has(source)) {
          visited.add(source);
          component.push(source);
        }
    if (component.length > 1)
      for (const member of component) cyclic.add(member);
  }
  return [...cyclic].sort(compare);
}

export const problemFile = Symbol("problemFile");

function problem(doc, field, message) {
  return { [problemFile]: doc.path, path: doc.repoRel, line: doc.line(field), field, message };
}

export class BacklogMetadata {
  constructor(bundle, replacement = null) {
    const id = backlogIdPattern(bundle);
    this.pattern = new RegExp(`^${id}$`);
    this.items = new Map();
    this.problems = [];
    this.edges = { blocked_by: new Map(), parent: new Map() };
    this.states = bundle.backlog.states ?? [];
    try {
      this.vocabulary = labelVocabulary(bundle);
    } catch (error) {
      this.problems.push({ [problemFile]: bundle.configPath, path: path.relative(bundle.repo, bundle.configPath).split(path.sep).join("/"),
        line: null, field: "labels", message: error.message });
      this.vocabulary = null;
    }

    let directory;
    try {
      directory = bundle.backlogDir();
    } catch (error) {
      if (error instanceof OkfError) return;
      throw error;
    }
    if (!fs.existsSync(directory) || !fs.statSync(directory).isDirectory()) return;
    const names = new Map(), docsById = new Map();
    const filename = new RegExp(`^(${id})(?:-.+)?\\.md$`);
    for (const entry of fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) => compare(a.name, b.name))) {
      const file = path.join(directory, entry.name);
      if (!metadataFile(bundle, file, entry))
        continue;
      const itemId = filename.exec(entry.name)?.[1];
      if (itemId) names.set(itemId, (names.get(itemId) ?? 0) + 1);
      let doc;
      try {
        doc = new Doc(file, bundle);
      } catch (error) {
        if (error.code) continue;
        throw error;
      }
      let fm;
      if (replacement?.file === file) fm = replacement.fm;
      else {
        try {
          const [start, end] = frontmatterBounds(doc.text, bundle.okf03);
          fm = parseYaml(doc.text.slice(start, end), doc.repoRel, bundle.okf03);
          if (!isMap(fm)) throw new OkfError("frontmatter がマップではありません");
        } catch (error) {
          if (!(error instanceof OkfError)) throw error;
          if (itemId) this.problems.push(problem(doc, "id", "Backlog Item の frontmatter を解釈できません"));
          continue;
        }
      }
      if (typeof fm.type !== "string" || fm.type.trim() !== "Backlog Item") continue;
      if (!itemId) {
        for (const field of metadataFields)
          if (Object.hasOwn(fm, field))
            this.problems.push(problem(doc, field, "メタデータにはファイル名に有効な Backlog ID が必要です"));
        continue;
      }
      if (!docsById.has(itemId)) docsById.set(itemId, []);
      docsById.get(itemId).push({ doc, fm });
    }
    for (const [itemId, documents] of docsById) {
      if (names.get(itemId) !== 1) {
        for (const { doc } of documents)
          this.problems.push(problem(doc, "id", `Backlog ID が重複しています: ${itemId}`));
        continue;
      }
      this.items.set(itemId, documents[0]);
    }
    for (const [itemId, { doc, fm }] of this.items) this.checkFields(itemId, doc, fm);
    for (const [field, edges] of Object.entries(this.edges))
      for (const itemId of cycleMembers(edges))
        this.problems.push(problem(this.items.get(itemId).doc, field, `\`${field}\` に循環があります: ${itemId}`));
  }

  checkFields(itemId, doc, fm) {
    const add = (field, message) => this.problems.push(problem(doc, field, message));
    let blockers = Object.hasOwn(fm, "blocked_by") ? fm.blocked_by : [];
    if (!listOfStrings(blockers)) {
      add("blocked_by", "`blocked_by` は重複しない Backlog ID の一覧で指定してください");
      blockers = [];
    }
    let parent = fm.parent;
    if (parent != null && typeof parent !== "string") {
      add("parent", "`parent` は Backlog ID 一つで指定してください");
      parent = null;
    }
    for (const [field, targets] of [["blocked_by", blockers], ["parent", parent == null ? [] : [parent]]]) {
      const valid = [];
      for (const target of targets) {
        if (!this.pattern.test(target) || !this.items.has(target))
          add(field, `\`${field}\` の Backlog ID を一件に特定できません: ${target}`);
        else if (target === itemId)
          add(field, `\`${field}\` で自分を参照できません: ${target}`);
        else valid.push(target);
      }
      this.edges[field].set(itemId, valid);
    }
    const labels = Object.hasOwn(fm, "labels") ? fm.labels : [];
    if (!listOfStrings(labels))
      add("labels", "`labels` は重複しない空でない文字列の一覧で指定してください");
    else if (this.vocabulary !== null)
      for (const label of labels)
        if (!this.vocabulary.includes(label))
          add("labels", `\`labels\` の値は \`backlog.labels\` にありません: ${label}`);
  }

  validateEdit(itemId, fields) {
    const item = this.items.get(itemId);
    if (!item) throw new OkfError(`Backlog Item のメタデータを検証できません: ${itemId}`);
    const invalid = this.problems.find((p) => p.path === item.doc.repoRel && Object.hasOwn(fields, p.field));
    if (invalid) throw new OkfError(`${invalid.path}: ${invalid.message}`);
  }

  readyItems() {
    const issues = this.problems.filter((p) => p.field === "id" || p.field === "blocked_by");
    const invalid = new Set(issues.map((p) => p.path));
    const entries = [];
    const stateIs = (itemId, expected) => {
      const state = this.items.get(itemId).fm.state;
      return typeof state === "string" && state.trim() === expected && this.states.includes(expected);
    };
    for (const [itemId, { doc }] of this.items) {
      if (invalid.has(doc.repoRel) || !stateIs(itemId, "todo")) continue;
      let ready = true;
      for (const blocker of this.edges.blocked_by.get(itemId)) {
        const { doc: blockerDoc, fm } = this.items.get(blocker);
        if (invalid.has(blockerDoc.repoRel)) {
          issues.push(problem(doc, "blocked_by", `依存先に不正な依存関係があります: ${blocker}`));
          ready = false;
        } else if (!stateIs(blocker, "done")) {
          ready = false;
        } else if (!dateOnly(fm.done_at) || fm.done_at.startsWith("0000-")) {
          issues.push(problem(doc, "blocked_by", `依存先の完了日が不正です: ${blocker}`));
          ready = false;
        }
      }
      if (ready) {
        const rawTitle = this.items.get(itemId).fm.title;
        const title = (typeof rawTitle === "string" && rawTitle.trim()) || doc.title;
        entries.push({ id: itemId, path: doc.repoRel, title });
      }
    }
    return { entries: entries.sort((a, b) => compare(a.id, b.id)), issues };
  }
}

export function cmdReady(bundle, args) {
  const { entries, issues } = new BacklogMetadata(bundle).readyItems();
  for (const { path: file, message } of issues) console.error(`${file}: ${message}`);
  if (args.format === "json")
    console.log(JSON.stringify({ total: entries.length, ready: entries }, null, 2));
  else {
    console.log(`着手可能: ${entries.length} 件`);
    for (const item of entries) console.log(`  - ${item.id} ${item.title} (${item.path})`);
  }
  return 0;
}
