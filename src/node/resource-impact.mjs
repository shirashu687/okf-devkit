import { savedNames } from "./source-sync.mjs";
import { compare, rel } from "./core.mjs";
import { inventory, lookup, Unavailable } from "./resource-history.mjs";

const excluded = reason => ({ status:"excluded", reason });
const changes = new Set(["modified", "added", "deleted", "untracked"]);

function external(bundle, raw) {
  const match = /^okf-git:\/\/([a-z][a-z0-9-]*)(?<!-)\/([^?#]+)$/.exec(raw);
  if (!match) return excluded("invalid-git-url");
  const [, source, path] = match;
  if (/%2f|%5c/i.test(path)) return excluded("invalid-encoding");
  let parts;
  try { parts = path.split("/").map(decodeURIComponent); } catch { return excluded("invalid-encoding"); }
  if (parts.some(p => !p || p === "." || p === ".." || /[\\\x00-\x1f\x7f]/.test(p)))
    return excluded("invalid-git-path");
  const entries = bundle.cfg.code_sources;
  const matches = Array.isArray(entries) ? entries.filter(e =>
    typeof e?.name === "string" && e.name.toLowerCase() === source) : [];
  if (matches.length !== 1 || matches[0].name !== source)
    return {status:"unresolved", reason:matches.length ? "ambiguous-source" : "unknown-source"};
  return { source, path:parts.join("/"), explicit:true };
}

function target(bundle, doc, raw) {
  if (typeof raw !== "string" || !raw.trim()) return excluded("invalid-resource");
  const scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(raw);
  if (scheme?.[1].toLowerCase() === "okf-git") return external(bundle, raw);
  if (scheme || raw.startsWith("//"))
    return excluded(!scheme || ["http", "https"].includes(scheme[1].toLowerCase()) ? "external-url" : "unsupported-scheme");
  const path = raw.split(/[?#]/, 1)[0];
  if (!path || path.endsWith("/")) return excluded("ambiguous");
  if (/%2f|%5c/i.test(path)) return excluded("invalid-encoding");
  const stack = path.startsWith("/") ? [] : doc.bundleRel.split("/").slice(1, -1);
  let value;
  for (const part of path.replace(/^\//, "").split("/")) {
    try { value = decodeURIComponent(part); } catch { return excluded("invalid-encoding"); }
    if (/[\\\x00-\x1f\x7f]/.test(value)) return excluded("invalid-path");
    if (value === "..") {
      if (!stack.length) return excluded("outside-bundle");
      stack.pop();
    } else if (value && value !== ".") stack.push(value);
  }
  if (value === "." || value === "..") return excluded("not-regular");
  return { path:stack.join("/"), explicit:path.includes("/") || /^\S+\.[\p{L}\p{N}_-]+$/u.test(value) };
}

function references(bundle, comparison, snapshot) {
  const result = new Map();
  if (bundle.declaredVersion !== "0.3") return result;
  const prefix = rel(bundle.root, bundle.repo);
  for (const doc of bundle.docs()) {
    const sources = doc.get("sources", []);
    (Array.isArray(sources) ? sources : [sources]).forEach((source, i) => {
      const entry = target(bundle, doc, source?.resource);
      if (entry.path) {
        const key = !comparison.source && prefix && prefix !== "." ? prefix + "/" + entry.path : entry.path;
        Object.assign(entry, (entry.source ?? null) !== comparison.source ?
          {status:"unverified", reason:"not-selected"} : snapshot ? lookup(snapshot, key, entry.explicit) :
          {status:comparison.reason === "git-failed" ? "unavailable" : "unverified", reason:comparison.reason});
        delete entry.explicit;
      }
      if (!result.has(doc.repoRel)) result.set(doc.repoRel, []);
      result.get(doc.repoRel).push({ kind:"source", position:i+1,
        id:typeof source?.id === "string" ? source.id : null, ...entry });
    });
  }
  return result;
}

export function report(bundle, args, mapping, uncovered, root, base = null, head = null, error = null) {
  const source = args.source ?? null, ref = args.base ?? null;
  const active = !args.paths && (source !== null || ref !== null);
  const saved = source !== null && ref === null;
  const kind = args.paths ? "paths" : saved ? "saved" : active ? "merge-base" : "default";
  const comparison = { source, kind, ref, base, head,
    working_tree:!args.paths && (!saved || Boolean(args.includeWorkingTree)), comparable:false, reason:"not-requested" };
  let snapshot;
  if (error) comparison.reason = error;
  else if (active && (bundle.declaredVersion === "0.3" || args.json)) {
    try {
      snapshot = inventory(root, comparison);
      Object.assign(comparison, { comparable:true, reason:null });
    } catch (error) {
      if (!(error instanceof Unavailable)) throw error;
      comparison.reason = error.message;
    }
  }
  const refs = active ? references(bundle, comparison, snapshot) : new Map();
  const documents = [...new Set([...mapping.keys(), ...refs.keys()])].sort(compare).map(document => {
    const evidence = (mapping.get(document) ?? []).map(path => ({kind:"code", path})).concat(refs.get(document) ?? []);
    const candidate = mapping.has(document) || evidence.some(e => changes.has(e.status));
    return { document, candidate, evidence };
  });
  return { comparison, documents, uncovered };
}

export function externalGuidance(bundle) {
  if (bundle.declaredVersion !== "0.3") return;
  const refs = references(bundle, {source:null, reason:"not-requested"}, null);
  const names = new Set([...refs.values()].flat().map(e => e.source).filter(Boolean));
  if (!names.size) return;
  let saved;
  try { saved = savedNames(bundle); } catch { saved = new Set(); }
  for (const name of [...names].sort())
    console.log(`${name} は今回の実行では未調査: okf affected --source ${name}${saved.has(name) ? "" : " --base <外部側の比較元SHA>"}`);
}

export function display(result, paths) {
  const comparison = result.comparison;
  if (result.documents.some(d => d.evidence.some(e => e.kind === "source"))) {
    const scope = comparison.working_tree ? " + 作業ツリー" : "";
    console.log(comparison.comparable
      ? `出典比較 (${comparison.kind}): ${comparison.base} -> ${comparison.head}${scope}`
      : `出典比較は未検証: ${comparison.reason}`);
  }
  const lines = [];
  for (const doc of result.documents) {
    const reasons = [];
    for (const e of doc.evidence) {
      if (e.kind === "code") reasons.push(e.path);
      else if (e.status !== "unchanged") {
        const label = e.id === null ? e.position : e.position + ":" + e.id.replace(/[\x00-\x1f\x7f]/g, "?");
        const path = e.source ? `okf-git://${e.source}/${e.path}` : e.path ?? "";
        reasons.push(`出典[${label}] ${path} ${e.status} (${e.reason || e.stages.join(", ")})`);
      }
    }
    if (reasons.length) lines.push(doc.document + (doc.candidate ? "  <- " : "  確認範囲: ") + reasons.join(", "));
  }
  if (!lines.length)
    console.log(paths.length ? "更新すべきドキュメントは見つかりませんでした。" : "変更パスがありません。");
  for (const line of lines) console.log(line);
}
