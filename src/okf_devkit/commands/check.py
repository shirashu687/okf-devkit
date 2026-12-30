"""Read-only review. Project lint already checks index freshness (L13)."""
from __future__ import annotations

from argparse import Namespace
from collections import Counter

from ..config import Bundle
from ..errors import OkfError
from ..resource_impact import external_guidance
from .affected import cmd_affected
from .lint import cmd_lint
from .render import cmd_render
from .stale import run_stale


def cmd_check(bundle: Bundle, args: Namespace) -> int:
    if args.base is not None and args.paths:
        raise OkfError("--base と --paths は同時に指定できません")
    if args.base == "" or (args.paths and not all(args.paths)):
        raise OkfError("空の比較元やパスは指定できません")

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
        if item["level"] == "warn" or item["kind"] == "external-unverified":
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
