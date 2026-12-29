"""Resolve current provenance declarations against already captured Git records."""
import posixpath
import re
from urllib.parse import unquote

from .resource_history import Unavailable, inventory, lookup

CHANGES = {"modified", "added", "deleted", "untracked"}


def _target(doc, raw):
    if not isinstance(raw, str) or not raw.strip():
        return dict(status="excluded", reason="invalid-resource")
    scheme = re.match(r"^([a-zA-Z][a-zA-Z0-9+.-]*):", raw)
    if scheme or raw.startswith("//"):
        url = not scheme or scheme[1].lower() in ("http", "https")
        return dict(status="excluded", reason="external-url" if url else "unsupported-scheme")
    path = re.split(r"[?#]", raw, 1)[0]
    if not path or path.endswith("/"):
        return dict(status="excluded", reason="ambiguous")
    if re.search(r"%(?![0-9a-f]{2})|%2f|%5c", path, re.I):
        return dict(status="excluded", reason="invalid-encoding")
    stack = [] if path.startswith("/") else doc.bundle_rel.split("/")[1:-1]
    try:
        for part in path.removeprefix("/").split("/"):
            value = unquote(part, errors="strict")
            if re.search(r"[\\\x00-\x1f\x7f]", value):
                return dict(status="excluded", reason="invalid-path")
            if value == "..":
                if not stack:
                    return dict(status="excluded", reason="outside-bundle")
                stack.pop()
            elif value not in ("", "."):
                stack.append(value)
    except UnicodeError:
        return dict(status="excluded", reason="invalid-encoding")
    if value in (".", ".."):
        return dict(status="excluded", reason="not-regular")
    return dict(path="/".join(stack), explicit="/" in path or bool(re.fullmatch(r"[^\s]+\.[\w-]+", value)))


def references(bundle, comparison, snapshot):
    if bundle.declared_version != "0.3":
        return {}
    result = {}
    prefix = bundle.root.relative_to(bundle.repo_root).as_posix()
    for doc in bundle.docs():
        sources = doc.get("sources", [])
        for i, source in enumerate(sources if isinstance(sources, list) else [sources], 1):
            source = source if isinstance(source, dict) else {}
            target = _target(doc, source.get("resource"))
            if "path" in target:
                name = target["path"]
                explicit = target.pop("explicit")
                if snapshot is None:
                    target.update(status="unverified", reason=comparison["reason"])
                else:
                    key = name if prefix == "." else posixpath.join(prefix, name)
                    target.update(lookup(snapshot, key, explicit))
            identifier = source.get("id")
            result.setdefault(doc.repo_rel, []).append(dict(
                kind="source", position=i, id=identifier if isinstance(identifier, str) else None, **target))
    return result


def report(bundle, args, mapping, uncovered, root, base=None, head=None):
    ref = getattr(args, "base", None)
    source = getattr(args, "source", None)
    active = not args.paths and source is None and ref is not None
    comparison = dict(source=source, kind="saved" if base else "merge-base", ref=ref,
                      base=base, head=head, working_tree=not base or bool(getattr(args, "include_working_tree", False)),
                      comparable=False, reason="not-requested")
    snapshot = None
    if active and (bundle.declared_version == "0.3" or getattr(args, "json", False)):
        try:
            snapshot = inventory(root, comparison)
            comparison.update(comparable=True, reason=None)
        except (Unavailable, OSError) as exc:
            comparison["reason"] = str(exc) if isinstance(exc, Unavailable) else "git-failed"
    refs = references(bundle, comparison, snapshot) if active else {}
    docs = []
    for name in sorted(mapping.keys() | refs.keys()):
        evidence = [dict(kind="code", path=p) for p in mapping.get(name, [])] + refs.get(name, [])
        candidate = name in mapping or any(e.get("status") in CHANGES for e in evidence)
        docs.append(dict(document=name, candidate=candidate, evidence=evidence))
    return dict(comparison=comparison, documents=docs, uncovered=uncovered)


def display(result, paths):
    lines = []
    for doc in result["documents"]:
        reasons = []
        for e in doc["evidence"]:
            if e["kind"] == "code":
                reasons.append(e["path"])
            elif e["status"] != "unchanged":
                label = e["position"] if e["id"] is None else f'{e["position"]}:{e["id"]}'
                reasons.append(f'出典[{label}] {e.get("path", "")} {e["status"]} ({e.get("reason") or ", ".join(e["stages"])})')
        if reasons:
            lines.append(doc["document"] + ("  <- " if doc["candidate"] else "  確認範囲: ") + ", ".join(reasons))
    if not lines:
        print("更新すべきドキュメントは見つかりませんでした。" if paths else "変更パスがありません。")
    for line in lines:
        print(line)
