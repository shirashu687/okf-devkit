"""Opt out of the second OS comparison only for an unambiguous documentation PR."""

import os
import re
import subprocess


def git(*args):
    return subprocess.check_output(["git", *args]).rstrip(b"\n")


def classify(raw):
    # --raw -z --no-renames emits one header and one unquoted path per change.
    # A rename includes a deletion, which is never eligible.
    *fields, end = raw.split(b"\0")
    if end or not fields or len(fields) % 2:
        return "full"
    scope = "docs"
    for header, path in zip(fields[::2], fields[1::2]):
        old, new, _, _, status = header.split()
        if new != b"100644" or (old, status) not in {(b":000000", b"A"), (b":100644", b"M")}:
            return "full"
        name = path.decode("utf-8")
        if name == "README.md":
            scope = "readme"
            continue
        parts = name.split("/")
        if not name.isprintable() or "\\" in name or any(not p or p.startswith(".") for p in parts):
            return "full"
        if not name.endswith(".md") or not (
            parts[0] == "docs" or parts[:-1] == ["harness", "state", "journal"]
        ):
            return "full"
    return scope


def scope():
    base, head, merge = (os.getenv(key, "") for key in ("CHANGE_BASE", "CHANGE_HEAD", "GITHUB_SHA"))
    if os.getenv("GITHUB_EVENT_NAME") != "pull_request":
        return "full"
    if not all(re.fullmatch("[0-9a-f]{40}", sha) and sha != "0" * 40 for sha in (base, head, merge)):
        return "full"
    # Only an up-to-date PR, with the exact GitHub test merge checked out.
    if git("rev-parse", "--is-shallow-repository") != b"false":
        return "full"
    if git("rev-list", "-1", "--parents", "HEAD") != f"{merge} {base} {head}".encode():
        return "full"
    if git("merge-base", base, head) != base.encode():
        return "full"
    if git("rev-parse", head + "^{tree}") != git("rev-parse", merge + "^{tree}"):
        return "full"
    return classify(git("diff", "--raw", "-z", "--no-renames", "--no-ext-diff", "--no-textconv",
                        "--ignore-submodules=none", base, merge))


if __name__ == "__main__":
    try:
        print(scope())
    except (OSError, subprocess.CalledProcessError, ValueError):
        print("full")
