"""Repository-only hook contracts; no agent/model sessions or user settings."""
from __future__ import annotations

import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]


class RepoHookTests(unittest.TestCase):
    def test_tool_configs_are_bounded_advisory_completion_events(self):
        copilot = json.loads((ROOT / '.github/hooks/okf-render.json').read_text())
        self.assertEqual(copilot['version'], 1)
        self.assertEqual(set(copilot['hooks']), {'agentStop'})
        handler = copilot['hooks']['agentStop'][0]
        self.assertEqual(handler['cwd'], '.')
        self.assertEqual(handler['timeoutSec'], 60)
        self.assertIn('agent_stop.sh', handler['bash'])
        self.assertIn('agent_stop.ps1', handler['powershell'])
        codex = json.loads((ROOT / '.codex/hooks.json').read_text())
        self.assertEqual(set(codex['hooks']), {'Stop'})
        handler = codex['hooks']['Stop'][0]['hooks'][0]
        self.assertEqual(handler['timeout'], 60)
        self.assertIn('agent_stop.ps1', handler['commandWindows'])
        self.assertNotIn('Bypass', handler['commandWindows'])

    def _shell(self):
        found = shutil.which('sh') or shutil.which('bash')
        if found:
            return found
        git = shutil.which('git')
        if git and os.name == 'nt':
            candidate = Path(git).resolve().parents[1] / 'bin/sh.exe'
            if candidate.is_file():
                return str(candidate)
        return None

    def test_posix_advisory_success_failure_and_stderr(self):
        shell = self._shell()
        if not shell:
            self.skipTest('POSIX shell unavailable')
        for status in (0, 1, 2):
            with self.subTest(status=status), tempfile.TemporaryDirectory(prefix='okf hook ') as tmp:
                folder = Path(tmp)
                shutil.copyfile(ROOT / '.okf/hooks/agent_stop.sh', folder / 'agent_stop.sh')
                (folder / 'render_hook.sh').write_text(
                    f"printf 'untrusted output\\n'; printf 'diagnostic\\n' >&2; exit {status}\n")
                proc = subprocess.run([shell, str(folder / 'agent_stop.sh')], input='{"cwd":"secret; echo EXECUTED"}', capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=15)
                self.assertEqual(proc.returncode, 0, proc.stderr)
                self.assertEqual(proc.stdout.strip(), '{}')
                self.assertIn('diagnostic', proc.stderr)
                self.assertNotIn('secret', proc.stdout + proc.stderr)
                self.assertNotIn('EXECUTED', proc.stdout + proc.stderr)
                self.assertEqual('generation failed' in proc.stderr, status != 0)

    def test_powershell_advisory_success_failure_and_stderr(self):
        shell = shutil.which('powershell') or shutil.which('pwsh')
        if not shell:
            self.skipTest('PowerShell unavailable')
        for status in (0, 1, 2):
            with self.subTest(status=status), tempfile.TemporaryDirectory(prefix='okf hook ') as tmp:
                folder = Path(tmp)
                shutil.copyfile(ROOT / '.okf/hooks/agent_stop.ps1', folder / 'agent_stop.ps1')
                (folder / 'render_hook.ps1').write_text(
                    f"[Console]::Out.WriteLine('untrusted output'); [Console]::Error.WriteLine('diagnostic'); exit {status}\n")
                proc = subprocess.run([shell, '-NoProfile', '-File', str(folder / 'agent_stop.ps1')], input='{"cwd":"secret; echo EXECUTED"}', capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=20)
                self.assertEqual(proc.returncode, 0, proc.stderr)
                self.assertEqual(proc.stdout.strip(), '{}')
                self.assertIn('diagnostic', proc.stderr)
                self.assertNotIn('secret', proc.stdout + proc.stderr)
                self.assertNotIn('EXECUTED', proc.stdout + proc.stderr)
                self.assertEqual('generation failed' in proc.stderr, status != 0)

    def test_registered_launchers_resolve_nested_repository_with_spaces(self):
        shell = self._shell()
        powershell = shutil.which('powershell') or shutil.which('pwsh')
        with tempfile.TemporaryDirectory(prefix='okf hook repo ') as tmp:
            folder = Path(tmp)
            subprocess.run(['git', 'init', '-q', str(folder)], check=True, capture_output=True)
            hooks = folder / '.okf/hooks'
            hooks.mkdir(parents=True)
            nested = folder / 'nested folder'
            nested.mkdir()
            for suffix in ('sh', 'ps1'):
                shutil.copyfile(ROOT / f'.okf/hooks/agent_stop.{suffix}', hooks / f'agent_stop.{suffix}')
            (hooks / 'render_hook.sh').write_text("printf '{}\\n'; exit 0\n")
            (hooks / 'render_hook.ps1').write_text("[Console]::Out.WriteLine('{}'); exit 0\n")
            copilot = json.loads((ROOT / '.github/hooks/okf-render.json').read_text())['hooks']['agentStop'][0]
            codex = json.loads((ROOT / '.codex/hooks.json').read_text())['hooks']['Stop'][0]['hooks'][0]
            launchers = []
            if shell:
                launchers += [[shell, '-c', item] for item in (copilot['bash'], codex['command'])]
            # Registration selects the POSIX command on Linux, even when pwsh
            # is installed. commandWindows deliberately invokes Windows
            # PowerShell; the separate adapter test covers portable pwsh.
            if powershell and os.name == 'nt':
                launchers += [[powershell, '-NoProfile', '-Command', item] for item in (copilot['powershell'], codex['commandWindows'])]
                launchers.append(codex['commandWindows'])
            self.assertTrue(launchers, 'No supported command shell available')
            for command in launchers:
                with self.subTest(command=command[0]):
                    proc = subprocess.run(command, shell=isinstance(command, str), cwd=nested, capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=20)
                    self.assertEqual(proc.returncode, 0, proc.stderr)
                    self.assertEqual(proc.stdout.strip(), '{}')
                    self.assertEqual(proc.stderr, '')

    def _render_shells(self):
        node_ready = shutil.which('node') and (ROOT / 'node_modules/markdown-it/package.json').is_file()
        sh = self._shell()
        powershell = shutil.which('powershell') or shutil.which('pwsh')
        if os.environ.get('GITHUB_ACTIONS') == 'true':
            self.assertTrue(node_ready, 'CI must run npm ci before the hook tests')
            self.assertTrue(sh, 'CI must exercise the sh wrapper')
            self.assertTrue(powershell, 'CI must exercise the PowerShell wrapper')
        if not node_ready:
            self.skipTest('Node development runtime/dependencies unavailable; run npm ci first')
        shells = []
        if sh:
            shells.append((sh, 'sh'))
        if powershell:
            shells.append((powershell, 'ps1'))
        if not shells:
            self.skipTest('No hook command shell available')
        return shells

    def test_real_common_render_twice_and_failure_remains_strict(self):
        shells = self._render_shells()
        for installed in (True, False):
            with self.subTest(installed=installed):
                self._real_render(shells, installed)

    def _copy_checkout(self, folder):
        for name in ('node', 'src/node', 'src/okf_devkit/assets', 'src/okf_devkit/scaffold'):
            shutil.copytree(ROOT / name, folder / name)
        for name in ('package.json', 'package-lock.json', 'src/okf_devkit/defaults.yml'):
            shutil.copyfile(ROOT / name, folder / name)
        for name in json.loads((ROOT / 'package-lock.json').read_text())['packages']:
            if name.startswith('node_modules/'):
                shutil.copytree(ROOT / name, folder / name, dirs_exist_ok=True)

    def _real_render(self, shells, installed):
        with tempfile.TemporaryDirectory(prefix='okf real hook ') as tmp:
            folder = Path(tmp)
            subprocess.run(['git', 'init', '-q', str(folder)], check=True, capture_output=True)
            hooks = folder / '.okf/hooks'
            hooks.mkdir(parents=True)
            for source in (ROOT / '.okf/hooks').glob('*'):
                shutil.copyfile(source, hooks / source.name)
            if installed:
                # Keep exercising installed-runtime discovery in the distributed wrappers.
                for script in (ROOT / 'src/okf_devkit/scaffold/hooks').glob('render_hook.*'):
                    shutil.copyfile(script, hooks / script.name)
                entry = folder / 'node_modules/okf-devkit/node/cli.mjs'
                entry.parent.mkdir(parents=True)
                entry.write_text(f"import {{ main }} from {json.dumps((ROOT / 'node/cli.mjs').as_uri())};\nprocess.exitCode = await main();\n")
            else:
                self._copy_checkout(folder)
            docs = folder / 'docs'
            docs.mkdir()
            source = docs / 'index.md'
            content = b'---\nokf_version: "0.2"\n---\n# Hook fixture\n'
            source.write_bytes(content)
            config = folder / 'okf.yml'
            valid_config = (ROOT / 'src/okf_devkit/defaults.yml').read_bytes()
            config.write_bytes(valid_config)
            for shell, suffix in shells:
                with self.subTest(shell=suffix):
                    flags = [shell] if suffix == 'sh' else [shell, '-NoProfile', '-File']
                    script = hooks / f'render_hook.{suffix}'
                    # Keep the two native absolute invocations, including Windows backslashes.
                    paths = [str(script)] * 2
                    if suffix == 'sh':
                        paths.extend([str(script.relative_to(folder)), '.okf/hooks/render_hook.sh'])
                    for argument in paths:
                        proc = subprocess.run(flags + [argument], cwd=folder, capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=25)
                        self.assertEqual(proc.returncode, 0, proc.stderr)
                        self.assertEqual(proc.stdout.strip(), '{}')
                        self.assertTrue((folder / '_site/index.html').is_file())
                        self.assertEqual(source.read_bytes(), content)
                    config.write_text('[invalid yaml')
                    strict = subprocess.run(flags + [str(hooks / f'render_hook.{suffix}')], cwd=folder, capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=25)
                    advisory = subprocess.run(flags + [str(hooks / f'agent_stop.{suffix}')], cwd=folder, capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=25)
                    self.assertEqual(strict.returncode, 1, strict.stderr)
                    self.assertEqual(strict.stdout, '')
                    self.assertEqual(advisory.returncode, 0, advisory.stderr)
                    self.assertEqual(advisory.stdout.strip(), '{}')
                    self.assertIn('generation failed', advisory.stderr)
                    self.assertEqual(source.read_bytes(), content)
                    config.write_bytes(valid_config)

    def test_linked_checkout_ignores_other_clis_and_requires_own_dependencies(self):
        shells = self._render_shells()
        with tempfile.TemporaryDirectory(prefix='okf linked ') as tmp:
            primary = Path(tmp)
            linked = primary / 'linked checkout'

            def git(*args):
                subprocess.run(['git', *args], cwd=primary, capture_output=True, check=True)

            git('init', '-q')
            git('-c', 'user.name=Test', '-c', 'user.email=test@example.com',
                'commit', '--allow-empty', '-qm', 'fixture')
            git('worktree', 'add', '--detach', '-q', str(linked))
            self._copy_checkout(linked)
            hooks = linked / '.okf/hooks'
            shutil.copytree(ROOT / '.okf/hooks', hooks)
            shutil.copyfile(ROOT / 'src/okf_devkit/defaults.yml', linked / 'okf.yml')
            docs = linked / 'docs'
            docs.mkdir()
            (docs / 'index.md').write_text('---\nokf_version: "0.2"\n---\n# Linked\n')
            # Even an old CLI that claims success must not run.
            marker = linked / 'called-old'
            trap = primary / 'bin'
            trap.mkdir()
            (trap / 'okf').write_text('#!/bin/sh\necho old > called-old\necho "{}"\n')
            (trap / 'okf').chmod(0o755)
            (trap / 'okf.cmd').write_text('@echo old > called-old\n@echo {}\n')
            env = dict(os.environ, PATH=str(trap) + os.pathsep + os.environ['PATH'])
            asset = linked / '_site/_assets/docs.js'
            expected = (linked / 'src/okf_devkit/assets/docs.js').read_bytes()
            for location in ('PATH', 'primary', 'self', 'missing dependency'):
                if location in ('primary', 'self'):
                    root = primary if location == 'primary' else linked
                    entry = root / 'node_modules/okf-devkit/node/cli.mjs'
                    entry.parent.mkdir(parents=True)
                    entry.write_text('import fs from "node:fs"; fs.writeFileSync("called-old", "old"); console.log("{}");')
                if location == 'missing dependency':
                    # Normal Node resolution could silently borrow this from the parent.
                    shutil.move(linked / 'node_modules/yaml', primary / 'node_modules/yaml')
                for shell, suffix in shells:
                    with self.subTest(shell=suffix, location=location):
                        flags = [shell] if suffix == 'sh' else [shell, '-NoProfile', '-File']

                        def run(name):
                            return subprocess.run(flags + [str(hooks / f'{name}.{suffix}')], cwd=docs,
                                                  env=env, capture_output=True, text=True, encoding='utf-8',
                                                  errors='replace', timeout=25)

                        marker.unlink(missing_ok=True)
                        asset.unlink(missing_ok=True)
                        strict = run('render_hook')
                        self.assertFalse(marker.exists())
                        self.assertFalse((primary / '_site').exists())
                        if location == 'missing dependency':
                            self.assertEqual(strict.returncode, 1, strict.stderr)
                            self.assertEqual(strict.stdout, '')
                            self.assertIn('npm ci --ignore-scripts', strict.stderr)
                            advisory = run('agent_stop')
                            self.assertEqual(advisory.returncode, 0, advisory.stderr)
                            self.assertEqual(advisory.stdout.strip(), '{}')
                            self.assertIn('generation failed', advisory.stderr)
                            self.assertFalse(marker.exists())
                            self.assertFalse(asset.exists())
                        else:
                            self.assertEqual(strict.returncode, 0, strict.stderr)
                            self.assertEqual(strict.stdout.strip(), '{}')
                            self.assertEqual(asset.read_bytes(), expected)

    def test_checkout_rejects_linked_inputs_and_shadow_dependencies_before_render(self):
        shells = self._render_shells()
        cases = {
            'src/okf_devkit/assets': ROOT / 'src/okf_devkit/assets',
            'src/node/node_modules/yaml': ROOT / 'node_modules/yaml',
            'src/node_modules/yaml': ROOT / 'node_modules/yaml',
            'src/okf_devkit/assets/docs.css': None,
        }
        if os.name != 'nt':  # File symlinks require privileges on Windows.
            for file in ('src/node/core.mjs', 'src/okf_devkit/assets/docs.js'):
                cases[file] = ROOT / file
        for name, target in cases.items():
            with self.subTest(path=name), tempfile.TemporaryDirectory(prefix='okf inputs ') as tmp:
                root = Path(tmp)
                subprocess.run(['git', 'init', '-q', str(root)], check=True)
                self._copy_checkout(root)
                hooks = root / '.okf/hooks'
                shutil.copytree(ROOT / '.okf/hooks', hooks)
                shutil.copyfile(ROOT / 'src/okf_devkit/defaults.yml', root / 'okf.yml')
                (root / 'docs').mkdir()
                (root / 'docs/index.md').write_text('# Test\n')
                item = root / name
                if item.exists():
                    item.rename(root / 'original')
                if target:
                    item.parent.mkdir(exist_ok=True)
                    if os.name == 'nt':
                        subprocess.run(['node', '-e', 'require("node:fs").symlinkSync(process.argv[1], process.argv[2], "junction")',
                                        str(target), str(item)], check=True)
                    else:
                        item.symlink_to(target)
                # Detect both new files and replacement of existing output.
                site = root / '_site'
                saved = site / '_assets/docs.js'
                saved.parent.mkdir(parents=True)
                saved.write_bytes(b'keep')
                for shell, suffix in shells:
                    flags = [shell] if suffix == 'sh' else [shell, '-NoProfile', '-File']
                    for script, code, stdout in [('render_hook', 1, ''), ('agent_stop', 0, '{}')]:
                        with self.subTest(shell=suffix, script=script):
                            result = subprocess.run(flags + [str(hooks / f'{script}.{suffix}')], cwd=root,
                                                    capture_output=True, text=True, encoding='utf-8',
                                                    errors='replace', timeout=25)
                            self.assertEqual(result.returncode, code, result.stderr)
                            self.assertEqual(result.stdout.strip(), stdout)
                            self.assertIn('okf-devkit:', result.stderr)
                            self.assertEqual({p: p.read_bytes() for p in site.rglob('*') if p.is_file()},
                                             {saved: b'keep'})
