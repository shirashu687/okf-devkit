"""Resolve current provenance declarations against already captured Git records."""
import posixpath
import re
from urllib.parse import unquote

from .errors import OkfError
from .source_sync import saved_names
from .resource_history import Unavailable, inventory, lookup

CHANGES = {"modified", "added", "deleted", "untracked"}


def _external(bundle, raw):
    match = re.fullmatch(r"okf-git://([a-z][a-z0-9-]*)(?<!-)/([^?#]+)", raw)
    if not match:
        return dict(status="excluded", reason="invalid-git-url")
    name, path = match.groups()
    if re.search(r"%(?![0-9a-f]{2})|%2f|%5c", path, re.I):
        return dict(status="excluded", reason="invalid-encoding")
    try:
        parts = [unquote(p, errors="strict") for p in path.split("/")]
    except UnicodeError:
        return dict(status="excluded", reason="invalid-encoding")
    if any(p in ("", ".", "..") or re.search(r"[\\\x00-\x1f\x7f]", p) for p in parts):
        return dict(status="excluded", reason="invalid-git-path")
    entries = bundle.cfg.get("code_sources")
    names = [e.get("name") for e in entries if isinstance(e, dict)] if isinstance(entries, list) else []
    matches = [n for n in names if isinstance(n, str) and n.lower() == name]
    if matches != [name]:
        return dict(status="unresolved", reason="ambiguous-source" if matches else "unknown-source")
    return dict(source=name, path="/".join(parts), explicit=True)


def _target(bundle, doc, raw):
    if not isinstance(raw, str) or not raw.strip():
        return dict(status="excluded", reason="invalid-resource")
    scheme = re.match(r"^([a-zA-Z][a-zA-Z0-9+.-]*):", raw)
    if scheme and scheme[1].lower() == "okf-git":
        return _external(bundle, raw)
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
            target = _target(bundle, doc, source.get("resource"))
            if "path" in target:
                name = target["path"]
                explicit = target.pop("explicit")
                if target.get("source") != comparison["source"]:
                    target.update(status="unverified", reason="not-selected")
                elif snapshot is None:
                    target.update(status="unavailable" if comparison["reason"] == "git-failed" else "unverified",
                                  reason=comparison["reason"])
                else:
                    key = name if comparison["source"] or prefix == "." else posixpath.join(prefix, name)
                    target.update(lookup(snapshot, key, explicit))
            identifier = source.get("id")
            result.setdefault(doc.repo_rel, []).append(dict(
                kind="source", position=i, id=identifier if isinstance(identifier, str) else None, **target))
    return result


def report(bundle, args, mapping, uncovered, root, base=None, head=None, error=None):
    ref = getattr(args, "base", None)
    source = getattr(args, "source", None)
    active = not args.paths and (source is not None or ref is not None)
    saved = source is not None and ref is None
    kind = "paths" if args.paths else "saved" if saved else "merge-base" if active else "default"
    comparison = dict(source=source, kind=kind, ref=ref,
                      base=base, head=head, working_tree=not args.paths and (not saved or bool(getattr(args, "include_working_tree", False))),
                      comparable=False, reason="not-requested")
    snapshot = None
    if error:
        comparison["reason"] = error
    elif active and (bundle.declared_version == "0.3" or getattr(args, "json", False)):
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


def external_guidance(bundle):
    if bundle.declared_version != "0.3":
        return
    refs = references(bundle, {"source": None, "reason": "not-requested"}, None)
    names = {e["source"] for entries in refs.values() for e in entries if "source" in e}
    if not names:
        return
    try:
        saved = saved_names(bundle)
    except (OkfError, OSError):
        saved = set()
    for name in sorted(names):
        suffix = "" if name in saved else " --base <外部側の比較元SHA>"
        print(f"{name} は今回の実行では未調査: okf affected --source {name}{suffix}")


def display(result, paths):
    comparison = result["comparison"]
    if any(e["kind"] == "source" for d in result["documents"] for e in d["evidence"]):
        if comparison["comparable"]:
            scope = " + 作業ツリー" if comparison["working_tree"] else ""
            print(f'出典比較 ({comparison["kind"]}): {comparison["base"]} -> {comparison["head"]}{scope}')
        else:
            print(f'出典比較は未検証: {comparison["reason"]}')
    lines = []
    for doc in result["documents"]:
        reasons = []
        for e in doc["evidence"]:
            if e["kind"] == "code":
                reasons.append(e["path"])
            elif e["status"] != "unchanged":
                label = e["position"] if e["id"] is None else f'{e["position"]}:{e["id"]}'
                label = re.sub(r"[\x00-\x1f\x7f]", "?", str(label))
                path = f'okf-git://{e["source"]}/{e["path"]}' if "source" in e else e.get("path", "")
                reasons.append(f'出典[{label}] {path} {e["status"]} ({e.get("reason") or ", ".join(e["stages"])})')
        if reasons:
            lines.append(doc["document"] + ("  <- " if doc["candidate"] else "  確認範囲: ") + ", ".join(reasons))
    if not lines:
        print("更新すべきドキュメントは見つかりませんでした。" if paths else "変更パスがありません。")
    for line in lines:
        print(line)
