import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

test('Node.js 22 reports minimum and migration options before loading CLI dependencies', (t) => {
  assert.match(process.version, /^v22\./, 'Run this test with Node.js 22');
  const root = mkdtempSync(join(tmpdir(), 'okf-unsupported-node-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  cpSync(new URL('../../node/', import.meta.url), join(root, 'node'), { recursive: true });
  cpSync(new URL('../../src/node/', import.meta.url), join(root, 'src', 'node'), { recursive: true });

  const result = spawnSync(process.execPath, [join(root, 'node', 'cli.mjs'), 'init'], {
    cwd: root,
    encoding: 'utf8',
  });
  assert.ifError(result.error);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.ok(result.stderr.includes(process.version), result.stderr);
  assert.match(result.stderr, /Node\.js 24/);
  assert.match(result.stderr, /v0\.1\.0/);
  assert.doesNotMatch(result.stderr, /ERR_MODULE_NOT_FOUND/);
  assert.deepEqual(readdirSync(root).sort(), ['node', 'src']);
});
