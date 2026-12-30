"""Changed-path mapping using the bundle project root and pure glob matching."""
from __future__ import annotations
import json
import re
import sys
from ..affected_v1 import as_v1
from ..code_sources import split_code_glob
from ..config import Bundle
from .. import gitutil
from ..errors import ComparisonError, OkfError
from ..fsutil import path_matches
from ..source_sync import compare_source
from .log import layer_of
from ..resource_impact import display, report


def compute_affected(bundle: Bundle, paths: list[str], *, source: str | None = None, patterns=None) -> tuple[dict[str, list[str]], list[str]]:
    """変更パス → 更新すべきドキュメントの対応表と、未カバーのパスを返す。"""
    mapping: dict[str, list[str]] = {}
    covered: set[str] = set()
    for doc in bundle.docs():
        resources = [
            (raw, pattern.lstrip("/")) for raw in doc.code_globs()
            for name, pattern in [split_code_glob(raw)]
            if name == source and pattern is not None
        ]
        if not resources:
            continue
        hits = []
        for path in paths:
            for raw, pattern in resources:
                if path == pattern or path_matches(path, pattern):
                    hits.append(path)
                    if patterns is None:
                        break
                    patterns.setdefault(doc.repo_rel, {}).setdefault(path, set()).add(raw)
        if hits:
            mapping[doc.repo_rel] = sorted(set(hits))
            covered.update(hits)
    uncovered = sorted(p for p in paths if p not in covered)
    return mapping, uncovered


def cmd_affected(bundle: Bundle, args, *, runner=None, path_provider=None, fail_uncovered=False, collect=None) -> int:
    facts = {} if getattr(args, "format", None) == "json" else None
    try:
        return _affected(bundle, args, runner, path_provider, fail_uncovered, facts, collect)
    except (OkfError, OSError, ValueError, re.error) as exc:
        if facts is not None:
            _failure(bundle, args, exc, facts, collect=collect)
            return 1
        if not isinstance(exc, (OkfError, OSError)) or not getattr(args, "json", False):
            raise
        print(f"エラー: {exc}", file=sys.stderr)
        _failure(bundle, args, exc)
        return 1


def _failure(bundle, args, exc, facts=None, warning=False, collect=None):
    reason = exc.reason if isinstance(exc, ComparisonError) else "comparison-failed"
    result = report(bundle, args, {}, [], None, error=reason)
    if facts is not None:
        result = as_v1(args, facts, result, failure=reason, warning=warning)
    if collect is None:
        print(json.dumps(result, ensure_ascii=False))
    else:
        collect(result)


def _affected(bundle, args, runner, path_provider, fail_uncovered, facts, collect):
    as_json = getattr(args, "json", False)
    source = getattr(args, "source", None)
    include_working_tree = getattr(args, "include_working_tree", False)
    if include_working_tree and (source is None or args.base is not None):
        raise OkfError("--include-working-tree は保存済み SHA を使う --source と併用してください")
    root, base_sha, head_sha = bundle.repo_root, None, None
    if source is not None:
        if args.paths:
            raise OkfError("--source と --paths は併用できません")
        if args.base is None:
            try:
                base_sha, head_sha, paths = compare_source(bundle, source, include_working_tree=include_working_tree, facts=facts)
            except OkfError as exc:
                raise ComparisonError(getattr(exc, "reason", "comparison-failed"),
                                      f"[okf affected] 差分未確認。{exc}") from exc
            root = bundle.code_sources.root(source)
            if not as_json and facts is None:
                print(f"ソース `{source}`: {base_sha} -> {head_sha}")
        else:
            if not args.base:
                raise OkfError("--base に比較対象を指定してください")
            try:
                root = bundle.code_sources.root(source)
                paths = gitutil.changed_paths(root, args.base, require_history=True, facts=facts)
            except (OkfError, OSError) as exc:
                if facts is not None:
                    _failure(bundle, args, exc, facts, warning=True)
                    return 0
                reason = str(exc) if isinstance(exc, OkfError) else "外部 Git を実行できませんでした"
                print(f"[okf affected] 警告: ソース `{source}` の差分未確認。{reason}", file=sys.stderr)
                if as_json:
                    _failure(bundle, args, exc)
                return 0
    else:
        base = "main" if args.base is None else args.base
        if args.paths:
            if any(p.endswith(("/", "\\")) for p in args.paths):
                raise OkfError("--paths にはディレクトリではなくファイルのパスを指定してください")
            paths = list(args.paths)
        elif path_provider is None:
            paths = gitutil.changed_paths(bundle.repo_root, base, runner=runner, facts=facts)
        else:
            paths = path_provider(base)
    if source is None or args.base is not None:
        paths = [p.replace("\\", "/") for p in paths if not p.endswith("/")]
    excluded = set()
    if source is None:
        excluded = {p for p in paths if layer_of(bundle, p) is None}
        paths = [p for p in paths if p not in excluded]
    patterns = {} if facts is not None else None
    mapping, uncovered = compute_affected(bundle, paths, source=source, patterns=patterns) if paths else ({}, [])
    if facts and not base_sha:
        base_sha, head_sha = facts.get("merge_base_sha"), facts.get("head_sha")
    result = report(bundle, args, mapping, uncovered, root, base_sha, head_sha)
    if facts is not None:
        result = as_v1(args, facts, result, patterns, excluded)
    if as_json or facts is not None:
        if collect is not None:
            collect(result)
            return int(fail_uncovered and bool(uncovered))
        print(json.dumps(result, ensure_ascii=False))
        return 0
    display(result, paths)
    if uncovered:
        print("\n未カバー:")
        for path in uncovered:
            print(f"  {path}")
    return int(fail_uncovered and bool(uncovered))
