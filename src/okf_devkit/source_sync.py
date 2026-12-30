"""Shared review baselines and exact Git comparisons for external code sources."""
from __future__ import annotations

import json
import re
from functools import partial
from pathlib import Path

from . import gitutil
from .code_sources import is_code_source_name
from .config import Bundle
from .errors import ComparisonError, OkfError
from .fsutil import atomic_write_bytes

_STATE_PATH = ".okf/source-sync.json"
_SHA = re.compile(r"(?:[0-9a-f]{40}|[0-9a-f]{64})", re.ASCII | re.IGNORECASE)


def _state_file(root: Path) -> Path:
    file = root / _STATE_PATH
    try:
        parent = file.parent.resolve()
        if file.is_symlink():
            raise OkfError(f"{_STATE_PATH} にシンボリックリンクは使用できません")
    except (RuntimeError, ValueError) as exc:
        raise OkfError(f"{_STATE_PATH} の配置先を確認できません") from exc
    if not parent.is_relative_to(root):
        raise OkfError(f"{_STATE_PATH} はプロジェクト内に配置してください")
    return file


def _unique_json_object(entries: list[tuple[str, object]]) -> dict[str, object]:
    result: dict[str, object] = {}
    for key, value in entries:
        if key in result:
            raise OkfError(f"{_STATE_PATH} に重複するキーがあります")
        result[key] = value
    return result


def _read_state(file: Path) -> dict[str, str]:
    try:
        state = json.loads(file.read_text(encoding="utf-8"), object_pairs_hook=_unique_json_object)
    except FileNotFoundError:
        return {}
    except (OSError, ValueError, RecursionError) as exc:
        raise OkfError(f"{_STATE_PATH} を読み取れません。状態ファイルを確認してください") from exc

    if (not isinstance(state, dict) or state.keys() != {"version", "sources"}
            or isinstance(state["version"], bool) or state["version"] != 1
            or not isinstance(state["sources"], dict)):
        raise OkfError(f"{_STATE_PATH} の形式が不正です。version と sources を確認してください")
    sources = state["sources"]
    for name, sha in sources.items():
        if not is_code_source_name(name) or not isinstance(sha, str) or not _SHA.fullmatch(sha):
            raise OkfError(f"{_STATE_PATH} のソース名または SHA が不正です")
    return {name: sha.lower() for name, sha in sources.items()}


def saved_names(bundle: Bundle) -> set[str]:
    return set(_read_state(_state_file(bundle.repo_root)))


def _exact_commit(root: Path, sha: str, run: gitutil.GitRunner) -> bool:
    return bool(_SHA.fullmatch(sha) and gitutil.resolve_commit(root, sha, runner=run) == sha)


def _require_baseline(root: Path, source: str, sha: str, run: gitutil.GitRunner) -> None:
    if not _exact_commit(root, sha, run):
        raise OkfError(f"ソース `{source}` の反映済み SHA をコミットに解決できません: {sha}")


def compare_source(bundle: Bundle, source: str, *, include_working_tree: bool, facts: dict | None = None) -> tuple[str, str, list[str]]:
    try:
        root = bundle.code_sources.root(source)
        run = partial(gitutil.source_git, root, snapshot=True)
        head = gitutil.resolve_commit(root, "HEAD", runner=run)
        if facts is not None:
            facts["head_sha"] = head
        base = _read_state(_state_file(bundle.repo_root)).get(source)
        if facts is not None:
            facts["base_sha"] = base
        if base is None:
            raise ComparisonError("no-baseline",
                f"ソース `{source}` の反映済み SHA は未登録です。"
                f"`okf mark-synced {source} <SHA>` で登録するか、"
                f"`okf affected --source {source} --base <ref>` で調査してください"
            )
        if head is None:
            raise ComparisonError("no-head", f"ソース `{source}` の HEAD をコミットに解決できません")
        try:
            _require_baseline(root, source, base, run)
        except OkfError as exc:
            if facts is not None:
                raise ComparisonError("invalid-baseline", str(exc)) from exc
            raise

        diff = ("diff", "--name-only", "--no-renames", "--ignore-submodules=none", "-z")
        rc, out = run(*diff, base, head, "--")
        if rc != 0:
            raise OkfError(f"ソース `{source}` の git diff に失敗しました（{base} -> {head}）")
        changed = set(out.split("\0"))
        if include_working_tree:
            for args in ((*diff, "--cached", head, "--"), (*diff, "--"),
                         ("ls-files", "--others", "--exclude-standard", "-z", "--")):
                rc, out = run(*args)
                if rc != 0:
                    raise OkfError(f"ソース `{source}` の作業ツリーの変更を取得できません")
                changed.update(out.split("\0"))
    except OSError as exc:
        raise OkfError(f"ソース `{source}` の比較に失敗しました: {exc}") from exc
    changed.discard("")
    return base, head, sorted(changed)


def cmd_mark_synced(bundle: Bundle, args) -> int:
    source = args.source
    sha = args.sha.lower()
    try:
        root = bundle.code_sources.root(source)
        run = partial(gitutil.source_git, root, snapshot=True)
        file = _state_file(bundle.repo_root)
        lock = file.with_suffix(".json.lock")
        lock.parent.mkdir(parents=True, exist_ok=True)
        try:
            lock.mkdir()
        except FileExistsError as exc:
            raise OkfError(f"{_STATE_PATH} は別の更新と競合しています（{lock.name}）") from exc

        try:
            sources = _read_state(file)
            if not _exact_commit(root, sha, run):
                raise OkfError(f"ソース `{source}` に実在するコミットの完全な SHA を指定してください: {args.sha}")
            previous = sources.get(source)
            if previous != sha:
                if previous is not None:
                    _require_baseline(root, source, previous, run)
                    rc, _ = run("merge-base", "--is-ancestor", previous, sha)
                    if rc != 0:
                        raise OkfError(
                            f"ソース `{source}` の指定 SHA が反映済み SHA と同じか子孫かを確認できません。"
                            "基準を変更するには文書を再照合し、状態の変更を Git でレビューしてください"
                        )
                sources[source] = sha
                data = json.dumps({"version": 1, "sources": dict(sorted(sources.items()))}, indent=2) + "\n"
                atomic_write_bytes(file, data.encode("utf-8"))
        finally:
            lock.rmdir()
    except OSError as exc:
        raise OkfError(f"{_STATE_PATH} の更新に失敗しました: {exc}") from exc
    print(f"ソース `{source}` の反映済み SHA: {sha}")
    return 0
