#!/usr/bin/env python3
"""CLI entry: resolve projects, dispatch commands, preserve legacy exports.

Canonical parsing, models, Git helpers and commands have separate owners.
Mutable legacy injection state and public constructor classes remain here.
"""
from __future__ import annotations

import sys
from pathlib import Path
from . import compat, parser, config as _config, yamlio as _yamlio
from .doc import Doc as _Doc
from .source_sync import cmd_mark_synced
from .backlog_workspace import local_backlog
from .commands import new, status
from .commands.backlog import cmd_backlog
from .commands.check import cmd_check
from .commands.setup_checks import cmd_doctor, cmd_upgrade

PACKAGE_DIR = Path(__file__).resolve().parent
SCAFFOLD_DIR = PACKAGE_DIR / "scaffold"
REPO_ROOT = Path.cwd()
_pyyaml = _yamlio._pyyaml
_PATH_TIME_MAP: dict[str, str] | None = None
_PATH_TIME_ROOT: Path | None = None


class Doc(_Doc):
    """Legacy Doc constructor using the current injected project root."""
    def __init__(self, path: Path, bundle_root: Path, *, repo_root: Path | None = None, okf03: bool = False):
        super().__init__(path, bundle_root, repo_root=REPO_ROOT if repo_root is None else repo_root, okf03=okf03)


class Bundle(_config.Bundle):
    """Legacy Bundle constructor using the current injected project root."""
    def __init__(self, config_path: Path | None = None, *, validate_check_config: bool = False):
        super().__init__(config_path, repo_root=REPO_ROOT, doc_factory=Doc, defaults_path=DEFAULTS_PATH,
                         validate_check_config=validate_check_config)


compat.install_legacy_exports(globals())


def build_parser() -> argparse.ArgumentParser:
    return parser.build_parser()


def resolve_root(args) -> Path:
    """プロジェクトルートを決める。``--root`` > ``--config`` の親 > 自動探索。"""
    if getattr(args, "root", None):
        try:
            target = Path(args.root).expanduser()
            # A parent following a link can mean either its lexical or physical parent.
            current = Path.cwd()
            for part in target.parts:
                if part == ".." and current.resolve(strict=True).parent != current.parent.resolve(strict=True):
                    raise OkfError("--root のリンクを経由する親参照は使えません")
                current = current.parent if part == ".." else current / part
            root = current.resolve()
        except (OSError, RuntimeError) as exc:
            raise OkfError("--root を解決できません") from exc
        if not root.is_dir():
            raise OkfError(f"--root がディレクトリではありません: {root}")
        return root
    if getattr(args, "config", None):
        return Path(args.config).expanduser().resolve().parent
    return find_project_root()


def main(argv: list[str] | None = None) -> int:
    global REPO_ROOT, _PATH_TIME_MAP
    if argv is None:
        argv = sys.argv[1:]
    arg_parser = build_parser()
    args = arg_parser.parse_args(parser.forwarded_args(argv))
    if args.command == "lint" and args.format == "json" and args.write_baseline is not None:
        arg_parser.error("--format json と --write-baseline は併用できません")
    gate = args.command == "sync" and getattr(args, "gate", False)
    try:
        REPO_ROOT = resolve_root(args)
        # A repeated CLI invocation must observe new commits even in the same root.
        _PATH_TIME_MAP = None
        if args.command == "init":
            return cmd_init(args)
        if args.command == "doctor":
            return cmd_doctor(REPO_ROOT, Path(args.config) if args.config else None)
        private = local_backlog(REPO_ROOT if args.root else Path.cwd(), args)
        if private is not None:
            print("外部 Backlog を使用中 (okf.backlogWorkspace)", file=sys.stderr)
            # Canonical owners take the workspace from Bundle. Legacy adapters
            # intentionally still use the code project's REPO_ROOT.
            return {"status": status.cmd_status, "new": new.cmd_new, "backlog": cmd_backlog}[args.command](private, args)
        config = Path(args.config) if args.config else None
        bundle = (Bundle(config, validate_check_config=True)
                  if args.command == "check" and args.format == "json" else Bundle(config))
        if not bundle.root.exists():
            raise OkfError(f"バンドルルートがありません: {bundle.root}")
        handlers = {
            "check": cmd_check,
            "index": cmd_index,
            "log": cmd_log,
            "lint": cmd_lint,
            "stale": cmd_stale,
            "affected": cmd_affected,
            "mark-synced": cmd_mark_synced,
            "new": cmd_new,
            "backlog": cmd_backlog,
            "upgrade": cmd_upgrade,
            "status": cmd_status,
            "render": cmd_render,
            "sync": cmd_sync,
        }
        return handlers[args.command](bundle, args)
    except (TypeError, AttributeError):
        if args.command != "check" or args.format != "json":
            raise
        from .commands.check import print_check_json, check_unavailable
        print_check_json(check_unavailable())
        return 1
    except (OkfError, OSError, ValueError) as exc:
        if args.command == "check" and args.format == "json":
            from .commands.check import print_check_json, check_unavailable
            print_check_json(check_unavailable())
            return 1
        if args.command == "lint" and args.format == "json":
            from .commands.lint import print_lint_json, lint_unavailable
            print_lint_json(lint_unavailable())
            return 1
        if args.command == "affected" and args.format == "json":
            import json
            from .affected_v1 import as_v1
            print(json.dumps(as_v1(args, {}, failure="configuration"), ensure_ascii=False))
            return 1
        if not isinstance(exc, OkfError):
            raise
        print(f"エラー: {exc}", file=sys.stderr)
        if args.command == "affected" and args.json:
            print('{"comparison":{"comparable":false,"reason":"configuration"},"documents":[],"uncovered":[]}')
        if gate:
            # gate 中の運用エラーは fail-open にせず、安全側（差し戻し）に倒す
            print("[okf gate] 上記エラーのため検証を完了できませんでした。", file=sys.stderr)
            return 2
        return 1


def run() -> int:
    """コンソールスクリプト（`okf`）のエントリーポイント。"""
    try:
        sys.stdout.reconfigure(encoding="utf-8")  # Windows のコンソール対策
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:  # pragma: no cover
        pass
    return main()


if __name__ == "__main__":
    sys.exit(run())
