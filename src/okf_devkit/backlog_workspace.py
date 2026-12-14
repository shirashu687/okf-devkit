"""An opt-in, clone-local Backlog binding. Never follow it recursively."""
from __future__ import annotations

import os
from pathlib import Path

from .config import Bundle, CONFIG_FILENAME
from .errors import OkfError
from .gitutil import source_git

_KEY = "okf.backlogWorkspace"


def _validate(bundle: Bundle, args) -> None:
    root = bundle.root
    tasks = bundle.backlog_dir().resolve(strict=True)
    if not root.is_relative_to(bundle.repo_root) or not tasks.is_relative_to(root) or not tasks.is_dir():
        raise ValueError
    if args.command == "new":
        template = (root / bundle.cfg["templates"]["Backlog Item"]).resolve(strict=True)
        if not template.is_relative_to(root) or not template.is_file():
            raise ValueError
        if any(c in str(bundle.backlog_cfg["prefix"]) for c in "/\\:"):
            raise ValueError

    # Legacy indexes can traverse linked directories. Check before writing the
    # item as well, rather than discovering a bad destination after saving it.
    pending = [root] if getattr(args, "index", False) else []
    for path in tasks.iterdir():
        if path.is_symlink():
            raise ValueError
    while pending:
        for path in pending.pop().iterdir():
            if path.is_symlink() or not path.resolve().is_relative_to(root):
                raise ValueError
            if path.is_dir() and bundle.includes_dir(path):
                pending.append(path)


def _check_shared_roots(project: Path, workspace: Path) -> None:
    # A junction can enter the shared tree and another can leave it. Resolve
    # each parent separately, retaining the path before the final redirect.
    parents = [parent.resolve(strict=True) for parent in workspace.parents]
    # Document discovery can cross a Git boundary or start in a subdirectory.
    for directory in dict.fromkeys((project, *project.parents, *workspace.parents)):
        config = directory / CONFIG_FILENAME
        if not config.exists() and not config.is_symlink():
            continue
        shared = Bundle(repo_root=directory)
        if not shared.root.is_relative_to(directory.resolve()) or not shared.root.is_dir():
            raise ValueError
        for root in (shared.root, (directory / "_site").resolve()):
            if (workspace.is_relative_to(root) or root.is_relative_to(workspace)
                    or any(parent.is_relative_to(root) for parent in parents)):
                raise ValueError


def local_backlog(project: Path, args) -> Bundle | None:
    if args.config or not (args.command in ("status", "backlog") or
                           (args.command == "new" and args.kind == "backlog")):
        return None
    markers = (d / ".git" for d in (project, *project.parents))
    if not any(marker.is_file() or (marker / "HEAD").is_file() for marker in markers):
        return None
    rc, raw = source_git(project, "config", "--local", "--no-includes", "--null", "--get-all", _KEY)
    if rc == 1:  # no such key
        return None
    if rc:
        raise OkfError(f"Git のローカル設定 {_KEY} を確認できません")
    values = raw.removesuffix("\0").split("\0")
    if len(values) != 1 or not values[0].strip() or "\n" in raw:
        raise OkfError(f"{_KEY} には外部の OKF ルートを一つだけ指定してください")
    # Resolving a link before or after ".." can select different workspaces.
    target = Path(values[0])
    if any(part == ".." and prev != ".." for prev, part in zip(target.parts, target.parts[1:])):
        raise OkfError(f"{_KEY}: .. は相対パスの先頭でのみ使用できます")
    try:
        rc, top = source_git(project, "rev-parse", "--show-toplevel")
        if rc or not top.strip():
            raise ValueError
        code = Path(top.rstrip("\r\n")).resolve(strict=True)
        registered = Path(os.path.abspath(code / target))
        workspace = registered.resolve(strict=True)
        if workspace.is_relative_to(code) or code.is_relative_to(workspace):
            raise ValueError
        for location in {registered, workspace}:
            _check_shared_roots(project, location)
        config = workspace / CONFIG_FILENAME
        if config.is_symlink() or not config.is_file():
            raise ValueError
        bundle = Bundle(repo_root=workspace)
        _validate(bundle, args)
        return bundle
    except (OkfError, OSError, ValueError, RuntimeError, KeyError, TypeError, AttributeError):
        # Do not expose private paths or retry against the shared project.
        raise OkfError(f"{_KEY}: モノレポ外の okf.yml、バンドル、Backlog の配置を確認してください") from None
