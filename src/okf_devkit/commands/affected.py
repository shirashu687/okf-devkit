"""Changed-path mapping using the bundle project root and pure glob matching."""
from __future__ import annotations
import json
import sys
from ..code_sources import split_code_glob
from ..config import Bundle
from .. import gitutil
from ..errors import ComparisonError, OkfError
from ..fsutil import path_matches
from ..source_sync import compare_source
from .log import layer_of
from ..resource_impact import display, report


def compute_affected(bundle: Bundle, paths: list[str], *, source: str | None = None) -> tuple[dict[str, list[str]], list[str]]:
    """変更パス → 更新すべきドキュメントの対応表と、未カバーのパスを返す。"""
    mapping: dict[str, list[str]] = {}
    covered: set[str] = set()
    for doc in bundle.docs():
        resources = [
            pattern for name, pattern in map(split_code_glob, doc.code_globs())
            if name == source and pattern is not None
        ]
        if not resources:
            continue
        hits = []
        for path in paths:
            if any(path == r.lstrip("/") or path_matches(path, r.lstrip("/")) for r in resources):
                hits.append(path)
        if hits:
            mapping[doc.repo_rel] = sorted(set(hits))
            covered.update(hits)
    uncovered = sorted(p for p in paths if p not in covered)
    return mapping, uncovered


def cmd_affected(bundle: Bundle, args, *, runner=None, path_provider=None, fail_uncovered=False) -> int:
    try:
        return _affected(bundle, args, runner, path_provider, fail_uncovered)
    except (OkfError, OSError) as exc:
        if not getattr(args, "json", False):
            raise
        print(f"エラー: {exc}", file=sys.stderr)
        _failure(bundle, args, exc)
        return 1


def _failure(bundle, args, exc):
    reason = exc.reason if isinstance(exc, ComparisonError) else "comparison-failed"
    print(json.dumps(report(bundle, args, {}, [], None, error=reason), ensure_ascii=False))


def _affected(bundle, args, runner, path_provider, fail_uncovered):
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
                base_sha, head_sha, paths = compare_source(bundle, source, include_working_tree=include_working_tree)
            except OkfError as exc:
                raise ComparisonError(getattr(exc, "reason", "comparison-failed"),
                                      f"[okf affected] 差分未確認。{exc}") from exc
            root = bundle.code_sources.root(source)
            if not as_json:
                print(f"ソース `{source}`: {base_sha} -> {head_sha}")
        else:
            if not args.base:
                raise OkfError("--base に比較対象を指定してください")
            try:
                root = bundle.code_sources.root(source)
                paths = gitutil.changed_paths(root, args.base, require_history=True)
            except (OkfError, OSError) as exc:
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
            paths = gitutil.changed_paths(bundle.repo_root, base, runner=runner)
        else:
            paths = path_provider(base)
    if source is None or args.base is not None:
        paths = [p.replace("\\", "/") for p in paths if not p.endswith("/")]
    if source is None:
        paths = [p for p in paths if layer_of(bundle, p) is not None]
    mapping, uncovered = compute_affected(bundle, paths, source=source) if paths else ({}, [])
    result = report(bundle, args, mapping, uncovered, root, base_sha, head_sha)
    if as_json:
        print(json.dumps(result, ensure_ascii=False))
        return 0
    display(result, paths)
    if uncovered:
        print("\n未カバー:")
        for path in uncovered:
            print(f"  {path}")
    return int(fail_uncovered and bool(uncovered))
