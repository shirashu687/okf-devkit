"""Exercise the CI selector with actual two-parent PR merges, not a list from an API."""

import os
import runpy
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


SELECTOR = Path(__file__).resolve().parents[1] / "scripts" / "ci_scope.py"


class CiScopeTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.git("init", "-b", "main")
        self.git("config", "user.email", "test@example.com")
        self.git("config", "user.name", "CI example")
        self.git("config", "commit.gpgsign", "false")
        self.put("README.md")
        self.put("docs/old.md")
        self.put("src/node/cli.mjs")
        self.git("commit", "-m", "base")
        self.base = self.git("rev-parse", "HEAD")
        self.git("switch", "-c", "topic")

    def git(self, *args):
        return subprocess.check_output(["git", *args], cwd=self.root, stderr=subprocess.PIPE).decode().strip()

    def put(self, name, content="original"):
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding="utf-8")
        self.git("add", "--", name)

    def merge(self, advance=False):
        self.git("commit", "--allow-empty", "-m", "topic")
        head = self.git("rev-parse", "HEAD")
        self.git("switch", "main")
        if advance:
            self.put("src/new.py")
            self.git("commit", "-m", "advance")
            self.base = self.git("rev-parse", "HEAD")
        self.git("merge", "--no-ff", "-m", "merge", "topic")
        self.event = dict(GITHUB_EVENT_NAME="pull_request", CHANGE_BASE=self.base,
                          CHANGE_HEAD=head, GITHUB_SHA=self.git("rev-parse", "HEAD"))

    def scope(self, **changes):
        return subprocess.check_output([sys.executable, "-I", str(SELECTOR)], cwd=self.root,
                                       env={**os.environ, **self.event, **changes}, text=True).strip()

    def test_docs_and_event_identity(self):
        self.put("docs/日本語 guide/usage.md")
        self.put("docs/old.md", "edit")
        self.put("harness/state/journal/149.md")
        self.merge()
        self.assertEqual(self.scope(), "docs")
        for changes in (dict(GITHUB_EVENT_NAME="push"), dict(CHANGE_BASE="0" * 40),
                        dict(CHANGE_HEAD="HEAD"), dict(GITHUB_SHA=self.base),
                        dict(CHANGE_HEAD=self.base), dict(CHANGE_BASE="")):
            with self.subTest(changes=changes):
                self.assertEqual(self.scope(**changes), "full")
        self.git("checkout", "--detach", self.event["CHANGE_HEAD"])
        self.assertEqual(self.scope(), "full")

    def test_readme_and_docs(self):
        self.put("README.md", "edited")
        self.put("docs/guide.md")
        self.merge()
        self.assertEqual(self.scope(), "readme")

    def test_mixed_change(self):
        self.put("README.md", "edited")
        self.put("unknown.md")
        self.merge()
        self.assertEqual(self.scope(), "full")

    def test_rename_from_code_and_deleted_docs(self):
        self.git("mv", "src/node/cli.mjs", "docs/guide.md")
        self.git("rm", "docs/old.md")
        self.merge()
        self.assertEqual(self.scope(), "full")

    def test_link_even_with_markdown_suffix(self):
        self.git("config", "core.symlinks", "false")
        oid = self.git("rev-parse", "HEAD:README.md")
        self.git("update-index", "--add", "--cacheinfo", f"120000,{oid},docs/link.md")
        self.merge()
        self.assertEqual(self.scope(), "full")

    def test_base_has_advanced(self):
        self.put("docs/guide.md")
        self.merge(advance=True)
        self.assertEqual(self.scope(), "full")

    def test_empty_diff(self):
        self.merge()
        self.assertEqual(self.scope(), "full")

    def test_deleting_only_documentation(self):
        self.git("rm", "docs/old.md")
        self.merge()
        self.assertEqual(self.scope(), "full")

    def test_shallow_history(self):
        self.put("docs/guide.md")
        self.merge()
        (self.root / ".git" / "shallow").write_text(self.base + "\n", encoding="ascii")
        self.assertEqual(self.scope(), "full")

    def test_full_for_unrecognised_paths_even_alongside_readme(self):
        classify = runpy.run_path(str(SELECTOR))["classify"]
        change = b":100644 100644 1234567 abcdef0 M\0"
        readme = change + b"README.md\0"
        self.assertEqual(classify(readme), "readme")
        for path in (
            "docs/readme.py", "docs/guide.md\nmore.md", "docs/.hidden/item.md", "docs/../file.md",
            "docs/x\\y.md", "src/node/cli.mjs", "src/okf_devkit/assets/docs.js", "node/cli.mjs",
            "src/okf_devkit/cli.py", "src/okf_devkit/scaffold/AGENTS.md.tmpl", "tests/test_init.py",
            "package-lock.json", "pyproject.toml", ".okf/hooks/render_hook.sh", "AGENTS.md",
            "harness/state/journal/149.changes.json", "harness/project/config.md", "scripts/ci_scope.py",
            ".github/workflows/ci.yml", ".github/workflows/release.yml",
        ):
            with self.subTest(path=path):
                self.assertEqual(classify(readme + change + path.encode() + b"\0"), "full")
