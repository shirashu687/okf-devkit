"""Git and repository resources with explicit project roots and caller-owned caches."""
from __future__ import annotations

import datetime as _dt
import errno
import hashlib
import os
import posixpath
import re
import subprocess
import sys
import tempfile
from dataclasses import dataclass
from functools import lru_cache, partial
from pathlib import Path
from typing import Callable

from .errors import ComparisonError, OkfError
from .fsutil import parse_datetime, path_matches

GitRunner = Callable[..., tuple[int, str]]

# Repository-local settings reported by `git rev-parse --local-env-vars`.
_LOCAL_GIT_ENV = frozenset({
    "GIT_ALTERNATE_OBJECT_DIRECTORIES", "GIT_COMMON_DIR", "GIT_CONFIG",
    "GIT_CONFIG_COUNT", "GIT_CONFIG_PARAMETERS", "GIT_DIR", "GIT_GRAFT_FILE",
    "GIT_IMPLICIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_NO_REPLACE_OBJECTS",
    "GIT_OBJECT_DIRECTORY", "GIT_PREFIX", "GIT_REPLACE_REF_BASE",
    "GIT_SHALLOW_FILE", "GIT_WORK_TREE",
})


@dataclass
class CommitTimesCache:
    root: Path | None = None
    mapping: dict[str, str] | None = None
    revision: str | None = None


def git(
    root: Path, *args: str, cwd: Path | None = None,
    env: dict[str, str] | None = None, preserve_newlines: bool = False,
) -> tuple[int, str]:
    """git を実行して (returncode, stdout) を返す。失敗しても例外にしない。"""
    text_options = {} if preserve_newlines else {"text": True, "encoding": "utf-8", "errors": "replace"}
    try:
        proc = subprocess.run(
            ["git", *args],
            cwd=str(cwd or root),
            env=env,
            capture_output=True,
            **text_options,
        )
    except FileNotFoundError:
        return 127, ""
    if preserve_newlines:
        return proc.returncode, proc.stdout.decode("utf-8", errors="replace")
    return proc.returncode, proc.stdout or ""


def source_git(root: Path, *args: str, snapshot: bool = False) -> tuple[int, str]:
    """Let Git discover the selected source without inheriting another repo's index or worktree."""
    excluded = _LOCAL_GIT_ENV | {"GIT_ALLOW_PROTOCOL", "GIT_NO_LAZY_FETCH"} if snapshot else _LOCAL_GIT_ENV
    env = {key: value for key, value in os.environ.items() if key.upper() not in excluded}
    if snapshot:
        # Older Git versions can attempt a lazy fetch even with GIT_NO_LAZY_FETCH.
        env["GIT_ALLOW_PROTOCOL"] = ""
        env["GIT_NO_LAZY_FETCH"] = "1"
        args = ("--no-replace-objects", *args)
    return git(root, *args, env=env, preserve_newlines=snapshot)


def git_available(root: Path, *, runner: GitRunner | None = None) -> bool:
    run = runner if runner is not None else partial(git, root)
    code, _ = run("rev-parse", "--git-dir")
    return code == 0


def has_commits(root: Path, *, runner: GitRunner | None = None) -> bool:
    """1 つ以上のコミットがあるか（初回コミット前は False）。"""
    run = runner if runner is not None else partial(git, root)
    code, _ = run("rev-parse", "--verify", "--quiet", "HEAD")
    return code == 0


def is_shallow(root: Path, *, runner: GitRunner | None = None) -> bool:
    run = runner if runner is not None else partial(git, root)
    code, out = run("rev-parse", "--is-shallow-repository")
    return code == 0 and out.strip() == "true"


def repo_web_url(root: Path, *, runner: GitRunner | None = None) -> str | None:
    """origin の URL から GitHub の https URL を導出する。"""
    run = runner if runner is not None else partial(git, root)
    code, out = run("remote", "get-url", "origin")
    if code != 0 or not out.strip():
        return None
    url = out.strip()
    m = re.match(r"^git@([^:]+):(.+?)(?:\.git)?$", url)
    if m:
        return f"https://{m.group(1)}/{m.group(2)}"
    m = re.match(r"^(https?://[^\s]+?)(?:\.git)?$", url)
    if m:
        return m.group(1)
    return None


def resolve_ref(root: Path, ref: str, *, runner: GitRunner | None = None) -> str | None:
    """ref を解決できれば ref 名を返す（`<ref>` → `origin/<ref>` の順）。"""
    run = runner if runner is not None else partial(git, root)
    for candidate in (ref, f"origin/{ref}"):
        code, _ = run("rev-parse", "--verify", "--quiet", f"{candidate}^{{commit}}")
        if code == 0:
            return candidate
    return None


def resolve_commit(root: Path, ref: str, *, runner: GitRunner | None = None) -> str | None:
    """ref を full SHA に解決する。"""
    run = runner if runner is not None else partial(git, root)
    code, out = run("rev-parse", "--verify", "--quiet", f"{ref}^{{commit}}")
    if code != 0:
        return None
    return out.strip() or None


def _parse_log_z(out: str, field_count: int, *, literal_paths: bool = False) -> list[tuple[list[str], list[tuple[str, str]]]]:
    """`-z` + `--name-status` の出力を [(ヘッダ項目, [(status, path), ...])] にする。"""
    tokens = out.split("\0")
    records: list[tuple[list[str], list[tuple[str, str]]]] = []
    current: tuple[list[str], list[tuple[str, str]]] | None = None
    i = 0
    while i < len(tokens):
        tok = tokens[i]
        if tok == "":
            i += 1
            continue
        if tok.startswith("@@@"):
            head, nl, rest = tok.partition("\n")
            fields = head[3:].split("\t", field_count - 1)
            while len(fields) < field_count:
                fields.append("")
            current = (fields, [])
            records.append(current)
            if nl and rest:
                tokens[i] = rest  # 先頭のステータス/パスとして読み直す
                continue
            i += 1
            continue
        if current is None:
            i += 1
            continue
        i = _consume_change(tokens, i, current[1], literal_paths=literal_paths)
    return records


def _consume_change(tokens: list[str], i: int, out: list[tuple[str, str]], *, literal_paths: bool) -> int:
    status = tokens[i]
    if status[:1] in ("R", "C"):
        old = tokens[i + 1] if i + 1 < len(tokens) else ""
        new = tokens[i + 2] if i + 2 < len(tokens) else ""
        for p in (old, new):
            if p:
                out.append((status, p if literal_paths else p.replace("\\", "/")))
        return i + 3
    path = tokens[i + 1] if i + 1 < len(tokens) else ""
    if path:
        out.append((status, path if literal_paths else path.replace("\\", "/")))
    return i + 2


def project_prefix(run: GitRunner) -> str:
    """Porcelain paths always start at the worktree root, even with a pathspec."""
    code, out = run("rev-parse", "--show-prefix")
    prefix = out.removesuffix("\n")
    if code or not out.endswith("\n") or (prefix and not prefix.endswith("/")):
        raise OkfError("git rev-parse --show-prefix に失敗しました")
    return prefix


def parse_porcelain_z(out: str, *, prefix: str = "") -> list[str]:
    """`git status --porcelain -z` を解析する（rename は新旧の両方を返す）。"""
    tokens = out.split("\0")
    paths: list[str] = []
    i = 0
    while i < len(tokens):
        rec = tokens[i]
        if not rec:
            i += 1
            continue
        xy = rec[:2]
        path = rec[3:] if len(rec) > 3 else ""
        if path:
            paths.append(path)
        if "R" in xy or "C" in xy:
            if i + 1 < len(tokens) and tokens[i + 1]:
                paths.append(tokens[i + 1])
            i += 2
        else:
            i += 1
    return [p[len(prefix):].replace("\\", "/") for p in paths if p.startswith(prefix)]


def path_commit_times(root: Path, cache: CommitTimesCache, *, runner: GitRunner | None = None, revision: str | None = None) -> dict[str, str]:
    """全履歴を 1 回だけ走査して path → 最終コミット日時（ISO 8601）を作る。

    `git log -1 -- <paths>` をパス集合ごとに呼ぶ方式だと、パス数が増えるほど
    git プロセスが増え、引数上限で切り捨てる必要も出てくる。ここでは
    1 回の `git log --name-status -z` から全件の対応表を作る。
    """
    run = runner if runner is not None else partial(git, root)
    current_root = root.resolve()
    if cache.mapping is not None and cache.root == current_root and cache.revision == revision:
        return cache.mapping
    mapping: dict[str, str] = {}
    if revision is not None or has_commits(root, runner=run):
        args = ["log", "-z", "--pretty=format:@@@%cI", "--name-status"]
        if revision is not None:
            args += ["--first-parent", "--diff-merges=first-parent", "--root", "--no-renames", revision, "--"]
        else:
            args += ["--relative", "--no-renames"]
        code, out = run(*args)
        if code != 0 and revision is not None:
            raise OkfError("git log に失敗しました")
        if code == 0:
            for fields, changes in _parse_log_z(out, 1, literal_paths=revision is not None):
                when = fields[0].strip()
                if not when:
                    continue
                for _status, path in changes:
                    mapping.setdefault(path, when)  # 新しい順なので最初の 1 件が最新
    cache.mapping = mapping
    cache.root = current_root
    cache.revision = revision
    return mapping


def last_commit_time(root: Path, paths: list[str], cache: CommitTimesCache, *, runner: GitRunner | None = None) -> str | None:
    """指定パス群の最終コミット日時（ISO 8601 文字列）。"""
    run = runner if runner is not None else partial(git, root)
    mapping = path_commit_times(root, cache, runner=run)
    return latest_commit_time(paths, mapping)


def latest_commit_time(paths: list[str], mapping: dict[str, str]) -> str | None:
    best: str | None = None
    best_dt: _dt.datetime | None = None
    for path in paths:
        raw = mapping.get(path)
        if not raw:
            continue
        parsed, _ = parse_datetime(raw)
        if parsed is None:
            continue
        if best_dt is None or parsed > best_dt:
            best_dt, best = parsed, raw
    return best


_CODE_DIRS_TO_SKIP = {"node_modules", "dist", ".git"}
_WILDCARDS = "*?["


def matches_code_path(path: str, pattern: str) -> bool:
    """Apply code_globs traversal rules to a file from a Git tree."""
    if not path_matches(path, pattern):
        return False
    if not any(char in pattern for char in _WILDCARDS):
        return True
    parts, segments = path.split("/"), pattern.split("/")

    @lru_cache(maxsize=None)
    def visit(part_index: int, segment_index: int) -> bool:
        if segment_index == len(segments):
            return part_index == len(parts)
        segment = segments[segment_index]
        if segment == "**" and visit(part_index, segment_index + 1):
            return True
        if part_index == len(parts):
            return False
        part = parts[part_index]
        is_dir = part_index < len(parts) - 1
        if not any(char in segment for char in _WILDCARDS):
            return part == segment and visit(part_index + 1, segment_index + 1)
        if (part.startswith(".") and not segment.startswith(".")) or (is_dir and part in _CODE_DIRS_TO_SKIP):
            return False
        if segment == "**" and is_dir:
            return visit(part_index + 1, segment_index)
        return path_matches(part, segment) and visit(part_index + 1, segment_index + 1)

    return visit(0, 0)


def require_full_source_history(run: GitRunner) -> None:
    code, out = run("rev-parse", "--is-shallow-repository")
    state = out.strip()
    if code or state not in {"true", "false"}:
        raise OkfError("Git 履歴の深さを確認できません")
    if state == "true":
        raise OkfError("shallow clone のため Git 履歴を確認できません")


def source_head_files(run: GitRunner, head: str, exclusions: list[str]) -> list[str]:
    code, out = run("ls-tree", "-rz", head, "--")
    if code:
        raise OkfError("HEAD のファイル一覧を取得できません")
    paths = []
    for entry in out.split("\0"):
        metadata, _, path = entry.partition("\t")
        if not path or " blob " not in metadata:
            continue
        parents = [path]
        while "/" in parents[-1]:
            parents.append(parents[-1].rsplit("/", 1)[0])
        if not any(
            path_matches(parent, rule) or path_matches(parent + "/", rule)
            for parent in parents for rule in exclusions
        ):
            paths.append(path)
    return paths


def code_glob_no_match(pattern: str, exclusions=()) -> str:
    suffix = "（走査除外と code_glob_exclude を確認してください）" if exclusions or any(ch in pattern for ch in _WILDCARDS) else ""
    return "にマッチするファイルがありません" + suffix


def resolve_resource(root: Path, resource: str, *, exclude=(), confined: bool = False) -> list[str]:
    """code_globs を走査し、除外ディレクトリに降りる前に枝刈りする。"""
    pattern = resource.replace("\\", "/").lstrip("/")
    if not pattern:
        return []
    parts = pattern.split("/")
    try:
        path_matches("", pattern)
    except re.error:
        return []

    def excluded(relative: str) -> bool:
        normalized = posixpath.normpath(relative)
        return normalized != "." and any(
            path_matches(normalized, rule) or path_matches(normalized + "/", rule)
            for rule in exclude
        )

    def within_source(candidate: Path) -> bool:
        if not confined:
            return True
        try:
            return candidate.resolve(strict=True).is_relative_to(root)
        except RuntimeError:  # Symlink loop on Python < 3.13.
            return False
        except OSError as exc:
            if exc.errno in (errno.ENOENT, errno.ENOTDIR, errno.ELOOP):
                return False
            raise

    if not any(ch in pattern for ch in _WILDCARDS):
        if any(excluded("/".join(parts[:index])) for index in range(1, len(parts) + 1)):
            return []
        file = root / pattern
        return [pattern] if within_source(file) and file.is_file() else []

    found: set[str] = set()

    def walk(current: Path, index: int, relative: str, ancestors: frozenset[Path]) -> None:
        if excluded(relative) or not within_source(current):
            return
        if index == len(parts):
            if current.is_file() and path_matches(relative, pattern):
                found.add(relative)
            return
        if not current.is_dir():
            return
        segment = parts[index]
        if not any(ch in segment for ch in _WILDCARDS):
            child_relative = f"{relative}/{segment}" if relative else segment
            walk(current / segment, index + 1, child_relative, frozenset())
            return
        recursive = segment == "**"
        if recursive:
            walk(current, index + 1, relative, ancestors)
            canonical = current.resolve()
            if canonical in ancestors:
                return
            ancestors = ancestors | {canonical}
        try:
            children = list(current.iterdir())
        except OSError:
            if confined:
                raise
            return
        for child in children:
            name = child.name
            if name.startswith(".") and not segment.startswith("."):
                continue
            child_relative = f"{relative}/{name}" if relative else name
            if excluded(child_relative) or not within_source(child) or (name in _CODE_DIRS_TO_SKIP and child.is_dir()):
                continue
            if recursive:
                if child.is_dir():
                    walk(child, index, child_relative, ancestors)
                elif index == len(parts) - 1:
                    walk(child, index + 1, child_relative, ancestors)
            elif path_matches(name, segment):
                walk(child, index + 1, child_relative, frozenset())

    walk(root, 0, "", frozenset())
    return sorted(found)


class Commit:
    def __init__(self, sha: str, short: str, date: str, subject: str, paths: list[str]):
        self.sha = sha          # full SHA（既出判定に使う）
        self.short = short      # 短縮ハッシュ（log.md への出力に使う）
        self.date = date
        self.subject = subject
        self.paths = paths


def collect_commits(root: Path, rev_range: str | None, exclude: str | None = None, *, runner: GitRunner | None = None, external: bool = False) -> list[Commit]:
    """git 履歴からコミットを収集する。

    既定では `--first-parent`。これは「マージコミットを 1 件に畳む」という意味で
    あって「PR 単位」を保証するものではない（main への直接コミットもそのまま
    1 件として現れる）。
    """
    run = runner if runner is not None else partial(git, root)
    if not git_available(root, runner=run):
        raise OkfError("git リポジトリが見つかりません。リポジトリ内で実行してください。")
    if not external and not has_commits(root, runner=run):
        return []
    args = [
        "log",
        "--first-parent",
        "-z",
        "--pretty=format:@@@%H\t%h\t%cs\t%s",
        "--name-status",
    ]
    # 除外だけを渡すと git は「positive ref なし」とみなして何も返さないため、
    # 範囲未指定のときは明示的に HEAD を positive ref にする。
    if external:
        if rev_range and rev_range.startswith("-"):
            raise OkfError("不正なリビジョン範囲です")
        args += ["--root", "--diff-merges=first-parent", "--no-renames"]
    else:
        args += ["--relative", "--no-renames"]
    args.append(rev_range if rev_range else "HEAD")
    if exclude:
        args.append(f"^{exclude}")
    if external:
        args.append("--")
    code, out = run(*args)
    if code != 0:
        raise OkfError(
            "git log の実行に失敗しました"
            + (f"（範囲: {rev_range}）" if rev_range else "")
            + "。リビジョン指定と git リポジトリの状態を確認してください。"
        )
    commits: list[Commit] = []
    for fields, changes in _parse_log_z(out, 4, literal_paths=external):
        sha, short, date, subject = fields[0], fields[1], fields[2], fields[3]
        if not sha:
            continue
        paths = [p for _status, p in changes]
        commits.append(Commit(sha, short, date, subject, paths))
    return commits


def changed_paths(root: Path, base: str, *, runner: GitRunner | None = None, require_history: bool = False, facts: dict | None = None) -> list[str]:
    """base からの変更パス。未コミットの作業ツリー変更も含める。

    base は `<base>` → `origin/<base>` の順に解決し、HEAD との merge-base で
    比較する（detached HEAD やローカル ref が無い環境でも動くようにする）。
    名前付きソースの比較では、共通祖先と作業ツリーの両方の確認を要求する。
    """
    run = runner if runner is not None else partial(source_git if require_history else git, root)
    if not git_available(root, runner=run):
        raise OkfError("git リポジトリが見つかりません。リポジトリ内で実行してください。")

    paths: set[str] = set()
    head = resolve_commit(root, "HEAD", runner=run) if facts is not None else "HEAD"
    if facts is not None:
        facts["head_sha"] = head
    if (head if facts is not None else has_commits(root, runner=run)):
        if facts is not None or require_history:
            ref = None if base.startswith("-") else (
                resolve_commit(root, base, runner=run) or resolve_commit(root, f"origin/{base}", runner=run)
            )
        else:
            ref = resolve_ref(root, base, runner=run)
        if facts is not None:
            facts["base_sha"] = ref
        if ref is None:
            if require_history:
                raise ComparisonError("unknown-ref", f"base ref を解決できませんでした: {base}")
            raise ComparisonError("unknown-ref",
                f"base ref を解決できませんでした: {base}"
                "。実在するコミット SHA を --base で指定するか、--paths src/main.js のように変更パスを指定してください。"
            )
        code, out = run("merge-base", ref, head)
        merge_base = out.strip() if code == 0 else ""
        if facts is not None:
            facts["merge_base_sha"] = merge_base or None
        relative = [] if require_history else ["--relative"]
        if merge_base:
            # 移動元・移動先を個別に層判定するため、削除と追加に分ける。
            code, out = run("diff", "--name-only", "-z", "--no-renames", *relative, merge_base, head)
        elif require_history:
            raise ComparisonError("no-common-ancestor", f"共通祖先を特定できませんでした（base: {base}）")
        else:
            # 履歴が交わらない（shallow / 別ルート）ときは直接比較にフォールバック
            code, out = run("diff", "--name-only", "-z", "--no-renames", *relative, ref)
        if code != 0:
            raise OkfError(f"git diff に失敗しました（base: {base}）")
        paths.update(p.replace("\\", "/") for p in out.split("\0") if p)
    elif require_history:
        raise ComparisonError("no-head", "外部ソースにコミットがありません")
    elif facts is None:
        print("[okf affected] コミットがまだないため、作業ツリーの変更のみを対象にします。",
              file=sys.stderr)

    prefix = "" if require_history else project_prefix(run)
    code, out = run("status", "--porcelain", "-z", "--untracked-files=all", "--", ".")
    if code != 0:
        raise OkfError("git status に失敗しました")
    paths.update(parse_porcelain_z(out, prefix=prefix))
    return sorted(paths)


def gate_state_dir(root: Path, *, runner: GitRunner | None = None) -> Path:
    """gate 状態の保存先（git 管理外）。

    作業ツリーに置くと `.gitignore` 漏れで常に dirty になり、
    「変更が無ければ即終了」が機能しなくなるため git ディレクトリ配下に置く。
    """
    run = runner if runner is not None else partial(git, root)
    code, out = run("rev-parse", "--git-path", "okf-gate", "--show-prefix")
    directory, _, prefix = out.removesuffix("\n").partition("\n")
    if code == 0 and directory:
        path = Path(directory)
        if prefix:
            path /= hashlib.sha256(prefix.encode("utf-8")).hexdigest()
        if not path.is_absolute():
            path = root / path
        return path
    return Path(tempfile.gettempdir()) / "okf-gate"


def _has_local_changes(root: Path, *, runner: GitRunner | None = None) -> bool:
    run = runner if runner is not None else partial(git, root)
    code, out = run("status", "--porcelain", "--", ".")
    if code != 0:
        return True  # git が使えないときは判断できないので処理を続ける
    return bool(out.strip())
