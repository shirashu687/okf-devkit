"""Versioned warning baselines shared by the lint and stale commands."""
from __future__ import annotations

from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
import re

from .errors import OkfError
from .fsutil import atomic_write_bytes, read_text

SCAFFOLD_DOCS = ("AGENTS.md", "CONVENTIONS.md")


def scaffold_hash(text: str) -> str:
    normalized = text.removeprefix("\ufeff").replace("\r\n", "\n").replace("\r", "\n")
    return sha256(normalized.encode("utf-8")).hexdigest()


def scaffold_hashes(stale_config: dict) -> dict:
    enabled = stale_config.get("suppress_scaffold_unverified", False)
    if not isinstance(enabled, bool):
        raise OkfError("stale.suppress_scaffold_unverified は true / false で指定してください")
    hashes = stale_config.get("scaffold_hashes", {})
    if not isinstance(hashes, dict) or any(
        name not in SCAFFOLD_DOCS or not isinstance(digest, str) or not re.fullmatch(r"[0-9a-f]{64}", digest)
        for name, digest in hashes.items()
    ):
        raise OkfError("stale.scaffold_hashes は scaffold 文書名と SHA-256（小文字16進）のマップで指定してください")
    return hashes if enabled else {}


def _read_baseline(file: Path, scope: str) -> Counter:
    try:
        if not file.is_file():
            raise OSError("expected a regular file")
        data = json.loads(read_text(file))
    except (OSError, ValueError) as exc:
        raise OkfError(f"警告ベースラインを読めません: {file}") from exc
    if (not isinstance(data, dict) or isinstance(data.get("version"), bool)
            or data.get("version") != 1 or data.get("scope") != scope
            or not isinstance(data.get("warnings"), list)):
        raise OkfError(f"警告ベースラインの形式または検査モードが違います: {file} ({scope})")
    warnings = Counter()
    for key in data["warnings"]:
        if (not isinstance(key, list) or len(key) != 3
                or any(not isinstance(part, str) or not part for part in key)):
            raise OkfError(f"警告ベースラインの警告 ID が不正です: {file}")
        warnings[tuple(key)] += 1
    return warnings


def apply_baseline(root, args, scope, findings, level, key):
    """Return the report after matching warnings, or write an explicit snapshot."""
    compare_file = getattr(args, "baseline", None)
    write_file = getattr(args, "write_baseline", None)
    if compare_file is None and write_file is None:
        return findings
    if compare_file == "" or write_file == "":
        raise OkfError("警告ベースラインのファイル名を指定してください")
    if compare_file is not None:
        remaining = _read_baseline(root / compare_file, scope)
        result = []
        for item in findings:
            if level(item) == "warn":
                identity = key(item)
                if remaining[identity] > 0:
                    remaining[identity] -= 1
                    continue
            result.append(item)
        return result

    if not any(level(item) == "error" for item in findings):
        file = root / write_file
        if file.is_symlink() or (file.exists() and not file.is_file()):
            raise OkfError(f"警告ベースラインの書き込み先は通常のファイルを指定してください: {file}")
        if file.exists():
            _read_baseline(file, scope)
        data = {
            "version": 1, "scope": scope,
            "warnings": sorted(key(item) for item in findings if level(item) == "warn"),
        }
        try:
            content = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
            atomic_write_bytes(file, content.encode("utf-8", errors="backslashreplace"))
        except OSError as exc:
            raise OkfError(f"警告ベースラインを書き込めません: {file}") from exc
    return findings
