import { compare, rel } from "./core.mjs";
import { inventory, lookup, Unavailable } from "./resource-history.mjs";

const excluded = reason => ({ status:"excluded", reason });
const changes = new Set(["modified", "added", "deleted", "untracked"]);

function target(doc, raw) {
  if (typeof raw !== "string" || !raw.trim()) return excluded("invalid-resource");
  const scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(raw);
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
      const entry = target(doc, source?.resource);
      if (entry.path) {
        const key = prefix && prefix !== "." ? prefix + "/" + entry.path : entry.path;
        Object.assign(entry, snapshot ? lookup(snapshot, key, entry.explicit) :
          {status:"unverified", reason:comparison.reason});
        delete entry.explicit;
      }
      if (!result.has(doc.repoRel)) result.set(doc.repoRel, []);
      result.get(doc.repoRel).push({ kind:"source", position:i+1,
        id:typeof source?.id === "string" ? source.id : null, ...entry });
    });
  }
  return result;
}

export function report(bundle, args, mapping, uncovered, root, base = null, head = null) {
  const source = args.source ?? null, ref = args.base ?? null;
  const active = !args.paths && source === null && ref !== null;
  const comparison = { source, kind:base ? "saved" : "merge-base", ref, base, head,
    working_tree:!base || Boolean(args.includeWorkingTree), comparable:false, reason:"not-requested" };
  let snapshot;
  if (active && (bundle.declaredVersion === "0.3" || args.json)) {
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

export function display(result, paths) {
  const lines = [];
  for (const doc of result.documents) {
    const reasons = [];
    for (const e of doc.evidence) {
      if (e.kind === "code") reasons.push(e.path);
      else if (e.status !== "unchanged") {
        const label = e.id === null ? e.position : e.position + ":" + e.id;
        reasons.push(`出典[${label}] ${e.path ?? ""} ${e.status} (${e.reason || e.stages.join(", ")})`);
      }
    }
    if (reasons.length) lines.push(doc.document + (doc.candidate ? "  <- " : "  確認範囲: ") + reasons.join(", "));
  }
  if (!lines.length)
    console.log(paths.length ? "更新すべきドキュメントは見つかりませんでした。" : "変更パスがありません。");
  for (const line of lines) console.log(line);
}
