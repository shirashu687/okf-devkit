// Public affected format v1. Never serialize exceptions, config or raw Git output.
import { isCodeSourceName } from "./core.mjs";

const failures = {
  "unknown-source":"SOURCE_NOT_REGISTERED", "unknown-ref":"BASE_NOT_FOUND",
  "no-head":"HEAD_NOT_FOUND", "no-baseline":"BASELINE_NOT_REGISTERED",
  "no-common-ancestor":"MERGE_BASE_UNAVAILABLE", "source-missing":"SOURCE_UNAVAILABLE",
  "invalid-baseline":"BASELINE_UNAVAILABLE",
};

// UTF-8 byte order agrees with Python Unicode scalar order, including non-BMP names.
const order = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b));

export function asV1(args, facts, { result, patterns, excluded = [], failure, warning } = {}) {
  let source = args.source ?? null, omitted = false;
  const mode = args.paths ? "paths" : source !== null && args.base === undefined ? "synced" : "base";
  const diagnostics = [];
  function safe(value, pattern = false) {
    if (value == null) return null;
    if (/[\x00-\x1f\x7f]|(?:^|[\s="'(])[/\\]|[a-zA-Z]:[/\\]|:\/\/|@[^/ ]+:|(?:^|\/)\.\.(?:\/|$)/.test(value)
        || (!pattern && /^[^/ ]+:/.test(value))) {
      omitted = true;
      return null;
    }
    return value;
  }
  const paths = (values, pattern = false) => [...new Set(values)].filter(p => safe(p, pattern) !== null).sort(order);
  const warn = (code, message, severity = "warning") => diagnostics.push({code, severity, message});
  if (source !== null && !isCodeSourceName(source)) {
    source = null;
    omitted = true;
  }
  const comparison = {
    mode, base_ref:mode === "base" ? safe(args.base ?? "main") : null,
    base_sha:facts.base_sha ?? null, merge_base_sha:facts.merge_base_sha ?? null, head_sha:facts.head_sha ?? null,
    include_working_tree:mode === "base" || (mode === "synced" && Boolean(args.includeWorkingTree)),
  };
  if (failure) {
    if (failure === "comparison-failed" && source !== null && !("head_sha" in facts))
      failure = "source-missing";
    warn(failures[failure] ?? "COMPARISON_FAILED", "比較条件と対象の Git を確認してください。", warning ? "warning" : "error");
  } else if (mode === "base") {
    if (!comparison.head_sha) warn("NO_COMMITS", "初回コミット前のため作業ツリーのみを調べました。");
    else if (!comparison.merge_base_sha) warn("MERGE_BASE_UNAVAILABLE", "共通祖先が不明なため直接比較しました。");
    else if (comparison.merge_base_sha === comparison.head_sha && comparison.head_sha !== comparison.base_sha)
      warn("BASE_AHEAD_OF_HEAD", "比較元が HEAD より先です。");
  }

  const documents = [], observations = [];
  for (const doc of (result?.documents ?? []).toSorted((a,b) => order(a.document,b.document))) {
    const path = safe(doc.document);
    if (path === null) continue;
    const sources = doc.evidence.filter(e => e.kind === "source").map(e => {
      const ref = {...e, id:safe(e.id)};
      if ("path" in ref) ref.path = safe(ref.path);
      return ref;
    });
    if (!doc.candidate) {
      observations.push({path, sources});
      continue;
    }
    const hits = patterns.get(path) ?? new Map();
    const matches = paths(hits.keys()).map(p => ({path:p, patterns:paths(hits.get(p), true)}));
    const item = {path, matches};
    if (sources.length) item.sources = sources;
    documents.push(item);
  }
  if (result && !failure && ![null,"not-requested","no-head","no-common-ancestor"].includes(result.comparison.reason))
    warn("RESOURCE_COMPARISON_INCOMPLETE", "出典の比較範囲を確認してください。");
  const output = {schema_version:1, source, comparison, documents,
    uncovered_paths:paths(result?.uncovered ?? []), excluded_paths:paths(excluded), diagnostics};
  if (observations.length) output.source_observations = observations;
  if (omitted) warn("UNSAFE_VALUE_OMITTED", "安全に表示できない値を省略しました。");
  comparison.status = failure ? "unresolved" : diagnostics.length ? "partial" : "resolved";
  return output;
}
