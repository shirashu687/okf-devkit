"""Public affected format v1. Never serialize exceptions, config or raw Git output."""
import re

from .code_sources import is_code_source_name

_FAILURES = {
    "unknown-source": "SOURCE_NOT_REGISTERED", "unknown-ref": "BASE_NOT_FOUND",
    "no-head": "HEAD_NOT_FOUND", "no-baseline": "BASELINE_NOT_REGISTERED",
    "no-common-ancestor": "MERGE_BASE_UNAVAILABLE", "source-missing": "SOURCE_UNAVAILABLE",
    "invalid-baseline": "BASELINE_UNAVAILABLE",
}


def as_v1(args, facts, result=None, patterns=None, excluded=(), *, failure=None, warning=False):
    external = args.source is not None
    mode = "paths" if args.paths else "synced" if external and args.base is None else "base"
    diagnostics = []
    omitted = False

    def safe(value, pattern=False):
        nonlocal omitted
        if value is None:
            return None
        if (re.search(r"[\x00-\x1f\x7f]|(?:^|[\s=\"'(])[/\\]|[a-zA-Z]:[/\\]|://|@[^/ ]+:|(?:^|/)[.][.](?:/|$)", value)
                or (not pattern and re.search(r"^[^/ ]+:", value))):
            omitted = True
            return None
        return value

    def paths(values, pattern=False):
        return sorted({p for p in values if safe(p, pattern) is not None})

    def warn(code, message, severity="warning"):
        diagnostics.append(dict(code=code, severity=severity, message=message))

    source = args.source
    if external and not is_code_source_name(source):
        source, omitted = None, True
    comparison = dict(mode=mode, base_ref=safe(args.base if args.base is not None else "main") if mode == "base" else None,
                      base_sha=facts.get("base_sha"), merge_base_sha=facts.get("merge_base_sha"),
                      head_sha=facts.get("head_sha"),
                      include_working_tree=mode == "base" or (mode == "synced" and args.include_working_tree))
    if failure:
        if failure == "comparison-failed" and external and "head_sha" not in facts:
            failure = "source-missing"
        warn(_FAILURES.get(failure, "COMPARISON_FAILED"), "比較条件と対象の Git を確認してください。",
             "warning" if warning else "error")
    elif mode == "base":
        if not comparison["head_sha"]:
            warn("NO_COMMITS", "初回コミット前のため作業ツリーのみを調べました。")
        elif not comparison["merge_base_sha"]:
            warn("MERGE_BASE_UNAVAILABLE", "共通祖先が不明なため直接比較しました。")
        elif comparison["merge_base_sha"] == comparison["head_sha"] != comparison["base_sha"]:
            warn("BASE_AHEAD_OF_HEAD", "比較元が HEAD より先です。")

    docs, observations = [], []
    for doc in sorted(result["documents"] if result else [], key=lambda d: d["document"]):
        name = safe(doc["document"])
        if name is None:
            continue
        refs = []
        for e in doc["evidence"]:
            if e["kind"] == "source":
                ref = dict(e, id=safe(e["id"]))
                if "path" in ref:
                    ref["path"] = safe(ref["path"])
                refs.append(ref)
        if not doc["candidate"]:
            observations.append(dict(path=name, sources=refs))
            continue
        hits = patterns.get(name, {})
        matches = [dict(path=p, patterns=paths(hits[p], pattern=True)) for p in paths(hits)]
        item = dict(path=name, matches=matches)
        if refs:
            item["sources"] = refs
        docs.append(item)

    if result and not failure and result["comparison"]["reason"] not in (None, "not-requested", "no-head", "no-common-ancestor"):
        warn("RESOURCE_COMPARISON_INCOMPLETE", "出典の比較範囲を確認してください。")
    uncovered = paths(result["uncovered"]) if result else []
    excluded = paths(excluded)
    if omitted:
        warn("UNSAFE_VALUE_OMITTED", "安全に表示できない値を省略しました。")
    comparison["status"] = "unresolved" if failure else "partial" if diagnostics else "resolved"
    output = dict(schema_version=1, source=source, comparison=comparison, documents=docs,
                  uncovered_paths=uncovered, excluded_paths=excluded, diagnostics=diagnostics)
    if observations:
        output["source_observations"] = observations
    return output
