"""Git-only inventory. No document reference enters this module."""
from __future__ import annotations

import os
import stat
from .gitutil import source_git


class Unavailable(Exception):
    pass


def _working(root, name):
    # Only names enumerated by Git, never URI input. Refuse linked ancestors too.
    path = root
    for part in name.split("/"):
        if part in ("", ".", "..") or (os.name == "nt" and ("\\" in part or ":" in part)):
            return "unsafe"
        path = path / part
        try:
            info = path.lstat()
        except (FileNotFoundError, NotADirectoryError):
            return "missing"
        except OSError:
            return "unavailable"
        if stat.S_ISLNK(info.st_mode) or getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT:
            return "link"
    return "file" if stat.S_ISREG(info.st_mode) else "other"


def _blocked(blocked, name):
    parts = name.split("/")
    return any(os.path.normcase("/".join(parts[:i])) in blocked for i in range(1, len(parts) + 1)) if blocked else False


def inventory(root, comparison):
    blocked, sparse = set(), set()

    def run(*args, reason="git-failed"):
        rc, out = source_git(root, *args, snapshot=True)
        if rc or "\ufffd" in out:
            raise Unavailable(reason)
        return out

    def records(*args):
        return filter(None, run(*args, "-z", "--", ".").split("\0"))

    def files(*args):
        result = {}
        for record in records(*args):
            meta, name = record.split("\t", 1)
            if args[0] == "ls-files":
                tag, meta = meta.split(" ", 1)
                if tag == "S":
                    sparse.add(name)
            mode, _, stage = meta.split()
            if args[0] == "ls-files" and stage != "0":
                raise Unavailable("index-conflict")
            result[name] = {"100644": "file", "100755": "file", "120000": "link",
                            "160000": "submodule"}.get(mode, "other")
            if result[name] in ("link", "submodule"):
                blocked.add(os.path.normcase(name))
        return result

    head = run("rev-parse", "--verify", "HEAD^{commit}", reason="no-head").strip()
    if comparison["head"] and comparison["head"] != head:
        raise Unavailable("head-changed")
    comparison["head"] = head
    if run("rev-parse", "--is-shallow-repository").strip() != "false":
        raise Unavailable("shallow")
    base = comparison["base"]
    if not base:
        ref = comparison["ref"]
        for value in (ref, "origin/" + ref):
            rc, sha = source_git(root, "rev-parse", "--verify", "--quiet", "--end-of-options",
                                 value + "^{commit}", snapshot=True)
            if not rc:
                break
        else:
            raise Unavailable("unknown-ref")
        base = run("merge-base", sha.strip(), head, reason="no-common-ancestor").strip()
        comparison["base"] = base

    before = files("ls-tree", "-r", base)
    current = files("ls-tree", "-r", head)
    diff = ("diff", "--name-only", "--relative", "--no-renames", "--no-ext-diff",
            "--no-textconv", "--ignore-submodules=all")
    stages = {"committed": set(records(*diff, base, head))}
    if comparison["working_tree"]:
        index = files("ls-files", "--stage", "-t")
        stages["staged"] = set(records(*diff, "--cached", head))
        stages["unstaged"] = set(records(*diff))
        stages["untracked"] = set(records("ls-files", "--others", "--exclude-standard"))
        names = before.keys() | current.keys() | index.keys() | stages["untracked"]
        current = {}
        for name in names:
            # A former regular file may now be inside a gitlink. Never probe it.
            kind = "blocked" if _blocked(blocked, name) else _working(root, name)
            # A missing skip-worktree entry is not a worktree deletion.
            current[name] = index[name] if kind == "missing" and name in sparse else kind
        blocked.update(os.path.normcase(k) for k, v in current.items() if v in ("link", "unsafe"))
    return before, current, stages, blocked


def lookup(snapshot, name, explicit):
    before, current, stages, blocked = snapshot
    old, new = before.get(name, "missing"), current.get(name, "missing")
    result = dict(before=old, current=new, stages=[k for k, paths in stages.items() if name in paths])
    if _blocked(blocked, name):
        return dict(result, status="excluded", reason="link-or-submodule")
    if new == "unavailable":
        return dict(result, status="unavailable", reason="stat-failed")
    if "other" in (old, new):
        return dict(result, status="excluded", reason="not-regular")
    if old == new == "missing":
        return dict(result, status="unresolved" if explicit else "excluded",
                    reason="missing" if explicit else "ambiguous")
    if not result["stages"]:
        return dict(result, status="unchanged")
    status = "deleted" if new == "missing" else "modified" if old == "file" else (
        "untracked" if "untracked" in result["stages"] else "added")
    return dict(result, status=status)
