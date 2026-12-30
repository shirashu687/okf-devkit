"""Read-only review. Project lint already checks index freshness (L13)."""
from __future__ import annotations

from argparse import Namespace
from collections import Counter
import json
import re

from ..config import Bundle
from ..code_sources import split_code_glob
from ..fsutil import path_matches
from ..errors import OkfError
from ..resource_impact import external_guidance
from .affected import cmd_affected
from .lint import cmd_lint
from .render import cmd_render
from .stale import run_stale


def _needs_freshness_review(item):
    return item["level"] == "warn" or item["kind"] == "external-unverified"


def _validate_comparison(args):
    if args.base is not None and args.paths:
        raise OkfError("--base と --paths は同時に指定できません")
    if args.base == "" or (args.paths and not all(args.paths)):
        raise OkfError("空の比較元やパスは指定できません")



def cmd_check(bundle: Bundle, args: Namespace) -> int:
    if getattr(args, "format", None) == "json":
        return _check_json(bundle, args)
    _validate_comparison(args)
    if args.base or args.paths:
        print("== 本文の確認候補 ==")
        uncovered = cmd_affected(bundle, args, fail_uncovered=True)
    else:
        print("変更パスは未指定です。差分の確認には --base または --paths を指定してください。")
        uncovered = 0

    external_guidance(bundle)
    print("== 規約・目次 ==")
    lint = cmd_lint(bundle, Namespace(project=True, strict=True))
    render = cmd_render(bundle, Namespace(check=True, output=None, hook=False), fail_warnings=True)

    findings = run_stale(bundle)
    outdated = Counter(item["path"] for item in findings if item["kind"] == "outdated")
    pending = 0
    for item in findings:
        if _needs_freshness_review(item):
            pending += 1
            if item["kind"] != "outdated":
                print(f"{item['path']} {item['kind']} {item['message']}")
    for path, count in outdated.items():
        print(f"{path} 更新時期を確認（{count} 件）")
    print(f"stale: 要確認 {pending} 件 / 通知 {len(findings) - pending} 件（詳細は stale）")
    if lint or render or pending or uncovered:
        print("要確認。上記の指摘を確認してください。")
        return 1
    print("自動検査に合格しました。本文の正しさは別途確認してください。")
    return 0


def _stage(status, reason=None, result=None):
    return dict(status=status, reason=reason, result=result)


def _skipped_stages():
    return {name: _stage("skipped", "PREVIOUS_STAGE_UNAVAILABLE")
            for name in ("affected", "lint", "render", "stale")}


def _unavailable(code):
    return dict(code=code, severity="error", message="点検を完了できませんでした。")


def check_unavailable():
    return dict(schema_version=1, status="unavailable", checks=_skipped_stages(),
                diagnostics=[_unavailable("CHECK_UNAVAILABLE")])


def print_check_json(result):
    print(json.dumps(result, ensure_ascii=False))


def _validate_stage_config(bundle, name):
    """Validate types only when the owning stage runs."""
    if name == "affected":
        rules = bundle.cfg.get("layer_map")
        if rules is None:
            rules = []
        if not isinstance(rules, list) or any(
            not isinstance(rule, dict) or not isinstance(rule.get("glob"), str)
            or not isinstance(rule.get("layer"), str) for rule in rules
        ):
            raise OkfError("layer_map は glob と layer のリストで指定してください。")
        for rule in rules:
            _, pattern = split_code_glob(rule["glob"])
            if pattern is not None:
                path_matches("", pattern)
    elif name == "lint":
        for key in ("states", "state_order", "priorities", "efforts"):
            items = bundle.backlog_cfg.get(key)
            if not isinstance(items, list) or any(not isinstance(item, str) for item in items):
                raise OkfError("Backlog の語彙は文字列のリストで指定してください。")
    elif name == "render":
        dirs = bundle.cfg.get("layer_dirs")
        if dirs is None:
            dirs = {}
        if not isinstance(dirs, dict) or any(not isinstance(value, str) for value in dirs.values()):
            raise OkfError("layer_dirs は文字列のマップで指定してください。")
    elif name == "stale":
        config = bundle.cfg.get("stale")
        if config is None:
            config = {}
        if not isinstance(config, dict):
            raise OkfError("鮮度設定はマップで指定してください。")
        days = config.get("draft_days", 30)
        if (type(days) not in (int, float) or not -9007199254740991 <= days <= 9007199254740991
                or int(days) != days):
            raise OkfError("draft_days は整数で指定してください。")


def _check_json(bundle, args):
    checks, diagnostics = _skipped_stages(), []
    exit_code, current = 0, "affected"
    results = []
    try:
        _validate_comparison(args)
        if args.base or args.paths:
            _validate_stage_config(bundle, current)
            comparison_args = Namespace(base=args.base, paths=args.paths, format="json",
                                        source=None, include_working_tree=False)
            exit_code |= cmd_affected(bundle, comparison_args, fail_uncovered=True, collect=results.append)
            result = results.pop()
            comparison = result["comparison"]["status"]
            if comparison == "unresolved":
                checks["affected"] = _stage("unavailable", "AFFECTED_UNAVAILABLE", result)
                raise OkfError("比較を完了できませんでした。")
            if comparison == "partial":
                checks["affected"] = _stage("needs_review", "PARTIAL_COMPARISON", result)
            elif exit_code:
                checks["affected"] = _stage("needs_review", "UNCOVERED_PATHS", result)
            else:
                checks["affected"] = _stage("passed", result=result)
        else:
            checks["affected"] = _stage("skipped", "NO_COMPARISON_REQUESTED")

        current = "lint"
        _validate_stage_config(bundle, current)
        exit_code |= cmd_lint(bundle, Namespace(project=True, strict=True, format="json"), collect=results.append)
        lint = results.pop()
        checks["lint"] = (_stage("passed", result=lint) if lint["status"] == "passed"
                          else _stage("needs_review", "LINT_FINDINGS", lint))

        current = "render"
        _validate_stage_config(bundle, current)
        exit_code |= cmd_render(bundle, Namespace(check=True, output=None, hook=False),
                                fail_warnings=True, collect=results.append)
        render = results.pop()
        checks["render"] = (_stage("needs_review", "RENDER_WARNINGS", render) if render["warnings"]
                            else _stage("passed", result=render))

        current = "stale"
        _validate_stage_config(bundle, current)
        findings = run_stale(bundle)
        pending = sum(_needs_freshness_review(item) for item in findings)
        stale = dict(pending=pending, notices=len(findings) - pending)
        checks["stale"] = (_stage("needs_review", "STALE_FINDINGS", stale) if pending
                           else _stage("passed", result=stale))
        exit_code |= int(bool(pending))
    except (OkfError, OSError, ValueError, re.error, TypeError, AttributeError):
        code = current.upper() + "_UNAVAILABLE"
        checks[current] = _stage("unavailable", code, checks[current]["result"])
        diagnostics.append(_unavailable(code))
        exit_code = 1
    status = ("unavailable" if diagnostics else
              "needs_review" if any(item["status"] == "needs_review" for item in checks.values()) else "passed")
    print_check_json(dict(schema_version=1, status=status, checks=checks, diagnostics=diagnostics))
    return exit_code
