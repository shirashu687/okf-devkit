import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import YAML from "yaml";
import { Bundle } from "../../src/node/core.mjs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import {
  cli,
  document,
  git,
  init,
  ok,
  put,
  python,
  run,
  runHook,
  snapshot,
  temp,
} from "./helpers.mjs";

// This suite deliberately requires Python: npm test is the independent Node-only suite.
assert.ok(
  fs.existsSync(python),
  `比較用Pythonがありません。OKF_TEST_PYTHON を指定してください: ${python}`,
);
const normalize = (text) =>
  text.replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z/g, "<timestamp>");
const normalized = (files) =>
  Object.fromEntries(Object.entries(files).map(([k, v]) => [k, normalize(v)]));

test("affected only uses changes from the selected code source", (t) => {
  const root = temp(t);
  const app = temp(t);
  init(root);
  fs.appendFileSync(path.join(root, "okf.yml"), `\ncode_sources:\n  - name: app\n    path: missing-checkout\n    path_env: OKF_TEST_APP_REPO\n`);
  put(root, "docs/api/app.md", document().replace("[src/**]", '["app:src/**", "app:docs/examples/**"]'));
  put(root, "docs/api/local.md", document());
  put(root, "src/login.ts", "local login");
  put(root, "src/docs-only.ts", "tracked only in the documentation repository");
  git(root, "add", "src");

  git(app, "init", "-qb", "comparison");
  put(app, "src/login.ts", "first login");
  put(app, "src/unchanged.ts", "unchanged tracked code");
  git(app, "add", ".");
  git(app, "commit", "-qm", "initial app");
  git(app, "branch", "feature");
  put(app, "src/register.ts", "comparison only");
  git(app, "add", ".");
  git(app, "commit", "-qm", "comparison only");
  git(app, "checkout", "-q", "feature");
  put(app, "src/login.ts", "updated login");
  git(app, "commit", "-qam", "feature login");
  put(app, "src/session.ts", "staged session");
  git(app, "add", "src/session.ts");
  put(app, "docs/examples/login.ts", "untracked example");
  put(app, "README.md", "uncovered change");
  const unrelated = git(app, "commit-tree", git(app, "rev-parse", "HEAD^{tree}"), "-m", "unrelated history");

  for (const runtime of ["node", "python"]) {
    const options = { runtime, env: { OKF_TEST_APP_REPO: app } };
    const result = run(root, ["affected", "--source", "app", "--base", "comparison"], options);
    const output = ok(result);
    assert.match(output, /docs\/api\/app\.md\s+<- .*docs\/examples\/login\.ts.*src\/login\.ts.*src\/session\.ts/, `${runtime}: ${result.stderr}`);
    assert.match(output, /未カバー:[\s\S]*README\.md/);
    assert.doesNotMatch(output, /docs\/api\/local\.md|src\/register\.ts/);
    const inheritedIndex = { ...options, env: { ...options.env, GIT_INDEX_FILE: path.join(root, ".git", "index") } };
    assert.equal(ok(run(root, ["affected", "--source", "app", "--base", "comparison"], inheritedIndex)), output);
    const local = ok(run(root, ["affected", "--paths", "src/login.ts"], options));
    assert.match(local, /docs\/api\/local\.md/);
    assert.doesNotMatch(local, /docs\/api\/app\.md/);
    for (const base of ["missing-ref", unrelated]) {
      const result = run(root, ["affected", "--source", "app", "--base", base], options);
      assert.equal(ok(result), "");
      assert.match(result.stderr, /差分未確認/);
    }
    const missing = run(root, ["affected", "--source", "app", "--base", "comparison"], {
      runtime, env: { OKF_TEST_APP_REPO: "" },
    });
    assert.equal(ok(missing), "");
    assert.match(missing.stderr, /差分未確認.*チェックアウト/);
    assert.notEqual(run(root, ["affected", "--source", "app", "--paths", "src/login.ts"], options).status, 0);
  }
});

function sourceSyncProject(t, sources = ["app"]) {
  const root = temp(t);
  const app = temp(t);
  init(root);
  const declarations = sources.map((name) =>
    `  - name: ${name}\n    path: missing-checkout\n    path_env: OKF_TEST_APP_REPO\n`,
  );
  fs.appendFileSync(path.join(root, "okf.yml"), `\ncode_sources:\n${declarations.join("")}`);
  return { root, app, env: { OKF_TEST_APP_REPO: app } };
}

test("source sync records an exact checked commit and compares to the current HEAD", (t) => {
  const { root, app, env } = sourceSyncProject(t);
  put(root, "docs/api/app.md", document().replace("[src/**]", '["app:src/**"]'));
  git(app, "init", "-q");
  put(app, "src/login.ts", "reviewed login");
  git(app, "add", ".");
  git(app, "commit", "-qm", "reviewed version");
  const base = git(app, "rev-parse", "HEAD");
  put(app, "src/login.ts", "updated login");
  put(app, "README.md", "uncovered update");
  git(app, "add", ".");
  git(app, "commit", "-qm", "new version");
  const head = git(app, "rev-parse", "HEAD");
  const affected = ["affected", "--source", "app"];
  for (const runtime of ["python", "node"]) {
    const missing = run(root, affected, { runtime, env });
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /未登録.*mark-synced.*--base/);
  }
  assert.match(ok(run(root, ["mark-synced", "app", base], { runtime: "python", env })), new RegExp(base));
  const diff = ok(run(root, affected, { env }));
  assert.match(diff, new RegExp(`${base}.*${head}`));
  assert.match(diff, /docs\/api\/app\.md\s+<- src\/login\.ts/);
  assert.match(diff, /未カバー:[\s\S]*README\.md/);
  assert.equal(ok(run(root, affected, { runtime: "python", env })), diff);
  const state = path.join(root, ".okf/source-sync.json");
  const before = fs.readFileSync(state, "utf8");
  assert.deepEqual(JSON.parse(before), { version: 1, sources: { app: base } });
  git(root, "add", ".okf/source-sync.json");
  assert.equal(git(root, "diff", "--cached", "--name-only"), ".okf/source-sync.json");
  ok(run(root, ["mark-synced", "app", base], { env }));
  assert.equal(fs.readFileSync(state, "utf8"), before);
  ok(run(root, ["mark-synced", "app", head], { env }));
  for (const runtime of ["python", "node"]) {
    const output = ok(run(root, affected, { runtime, env }));
    assert.match(output, new RegExp(`${head}.*${head}`));
    assert.match(output, /変更パスがありません。/);
  }
});

test("source sync compares diverged trees even when both tips are shallow", (t) => {
  const { root, app, env } = sourceSyncProject(t);
  const clone = temp(t);
  put(root, "docs/api/app.md", document().replace("[src/**]", '["app:src/**"]'));
  git(app, "init", "-qb", "main");
  put(app, "src/reverted.ts", "original code");
  git(app, "add", ".");
  git(app, "commit", "-qm", "common ancestor");
  git(app, "checkout", "-qb", "reviewed");
  put(app, "src/reverted.ts", "code changed on the reviewed branch");
  put(app, "src/deleted.ts", "code only on the reviewed branch");
  git(app, "add", ".");
  git(app, "commit", "-qm", "reviewed branch");
  const reviewed = git(app, "rev-parse", "HEAD");
  git(app, "checkout", "-q", "main");
  put(app, "README.md", "uncovered change on main");
  git(app, "add", ".");
  git(app, "commit", "-qm", "main branch");
  const head = git(app, "rev-parse", "HEAD");
  git(clone, "clone", "-q", "--depth", "1", "--no-local", app, ".");
  assert.equal(git(clone, "rev-parse", "--is-shallow-repository"), "true");

  const cloneEnv = { OKF_TEST_APP_REPO: clone };
  const affected = ["affected", "--source", "app"];
  ok(run(root, ["mark-synced", "app", reviewed], { env }));
  git(app, "replace", reviewed, head);
  for (const runtime of ["node", "python"]) {
    const diff = ok(run(root, affected, { runtime, env }));
    assert.match(diff, new RegExp(`${reviewed}.*${head}`));
    assert.match(diff, /docs\/api\/app\.md\s+<- src\/deleted\.ts, src\/reverted\.ts/);
    assert.match(diff, /未カバー:[\s\S]*README\.md/);

    const missing = run(root, affected, { runtime, env: cloneEnv });
    assert.equal(missing.status, 1);
    assert.equal(missing.stdout, "");
    assert.match(missing.stderr, /差分未確認.*反映済み SHA.*解決できません/);
    const unrelated = run(root, ["mark-synced", "app", head], { runtime, env });
    assert.equal(unrelated.status, 1);
    assert.match(unrelated.stderr, /子孫.*確認できません/);
  }
  git(clone, "fetch", "-q", "--depth", "1", "origin", "reviewed");
  for (const runtime of ["node", "python"]) {
    const diff = ok(run(root, affected, { runtime, env: cloneEnv }));
    assert.match(diff, /docs\/api\/app\.md\s+<- src\/deleted\.ts, src\/reverted\.ts/);
    assert.match(diff, /未カバー:[\s\S]*README\.md/);
  }

  const subtree = git(app, "rev-parse", "HEAD:src");
  const looseObject = path.join(app, ".git", "objects", subtree.slice(0, 2), subtree.slice(2));
  fs.unlinkSync(looseObject);
  for (const runtime of ["node", "python"]) {
    const failed = run(root, affected, { runtime, env });
    assert.equal(failed.status, 1);
    assert.equal(failed.stdout, "");
    assert.match(failed.stderr, /差分未確認.*git diff に失敗/);
  }
});

test("source sync adds staged, unstaged and untracked paths only when requested", (t) => {
  const { root, app } = sourceSyncProject(t);
  put(root, "docs/api/app.md", document().replace("[src/**]", '["app:src/**"]'));
  git(app, "init", "-q");
  put(app, "src/unstaged.ts", "checked content");
  git(app, "add", ".");
  git(app, "commit", "-qm", "checked code");
  const head = git(app, "rev-parse", "HEAD");
  put(app, "src/staged.ts", "staged addition");
  git(app, "add", "src/staged.ts");
  put(app, "src/unstaged.ts", "new working tree content");
  put(app, "src/untracked.ts", "untracked addition");
  const affected = ["affected", "--source", "app"];
  const env = {
    OKF_TEST_APP_REPO: app,
    GIT_DIR: path.join(root, ".git"),
    GIT_WORK_TREE: root,
    GIT_INDEX_FILE: path.join(root, ".git/index"),
  };
  ok(run(root, ["mark-synced", "app", head], { env }));
  for (const runtime of ["node", "python"]) {
    const options = { runtime, env };
    const committed = ok(run(root, affected, options));
    assert.match(committed, /変更パスがありません。/);
    assert.doesNotMatch(committed, /staged\.ts|untracked\.ts/);
    const working = ok(run(root, [...affected, "--include-working-tree"], options));
    assert.match(working, /docs\/api\/app\.md\s+<- src\/staged\.ts, src\/unstaged\.ts, src\/untracked\.ts/);
  }
});

test("source sync preserves literal characters in Git tree paths", (t) => {
  const { root, app, env } = sourceSyncProject(t);
  git(app, "init", "-q");
  put(app, "contents.txt", "reviewed code");
  git(app, "add", "contents.txt");
  git(app, "commit", "-qm", "reviewed code");
  const base = git(app, "rev-parse", "HEAD");
  const blob = git(app, "rev-parse", "HEAD:contents.txt");
  const unusualPath = "code\rname.txt";
  const literalBackslash = "src\\login.ts";
  if (process.platform !== "win32") {
    put(app, literalBackslash, "literal backslash");
    git(app, "add", "--all");
  }
  git(app, "-c", "core.protectNTFS=false", "update-index", "--add", "--cacheinfo", `100644,${blob},${unusualPath}`);
  git(app, "commit", "-qm", "path with carriage return");
  ok(run(root, ["mark-synced", "app", base], { env }));

  const affected = ["affected", "--source", "app"];
  const nodeOutput = ok(run(root, affected, { env }));
  assert.ok(nodeOutput.includes(unusualPath));
  if (process.platform !== "win32") assert.ok(nodeOutput.includes(literalBackslash));
  assert.equal(ok(run(root, affected, { runtime: "python", env })), nodeOutput);
});

test("source sync preserves other entries and refuses invalid updates and competing writers", (t) => {
  const { root, app, env } = sourceSyncProject(t, ["app", "constructor"]);
  const empty = temp(t);
  git(empty, "init", "-q");
  git(app, "init", "-q");
  git(app, "commit", "-q", "--allow-empty", "-m", "first");
  const base = git(app, "rev-parse", "HEAD");
  git(app, "commit", "-q", "--allow-empty", "-m", "second");
  const head = git(app, "rev-parse", "HEAD");
  git(app, "tag", "-a", "checked", "-m", "reviewed tag");
  const tag = git(app, "rev-parse", "checked");
  const tree = git(app, "rev-parse", "HEAD^{tree}");
  const state = path.join(root, ".okf/source-sync.json");
  const affected = ["affected", "--source", "app"];
  const mark = ["mark-synced", "app"];
  ok(run(root, ["mark-synced", "constructor", base.toUpperCase()], { env }));
  ok(run(root, [...mark, head], { runtime: "python", env }));
  const before = fs.readFileSync(state, "utf8");
  assert.deepEqual(JSON.parse(before).sources, { app: head, constructor: base });

  for (const runtime of ["node", "python"]) {
    const options = { runtime, env };
    for (const bad of ["HEAD", head.slice(0, 10), tag, tree, "0".repeat(head.length)]) {
      const invalid = run(root, [...mark, bad], options);
      assert.equal(invalid.status, 1);
      assert.match(invalid.stderr, /完全な SHA/);
    }
    const backward = run(root, [...mark, base], options);
    assert.equal(backward.status, 1);
    assert.match(backward.stderr, /子孫.*確認できません/);
    assert.equal(fs.readFileSync(state, "utf8"), before);

    const lock = `${state}.lock`;
    fs.mkdirSync(lock);
    const competing = run(root, [...mark, head], options);
    assert.equal(competing.status, 1);
    assert.match(competing.stderr, /更新と競合/);
    assert.ok(fs.statSync(lock).isDirectory());
    assert.equal(fs.readFileSync(state, "utf8"), before);
    fs.rmdirSync(lock);

    for (const damaged of [
      "{",
      '{"version":2,"sources":{}}',
      '{"version":1,"sources":{"app":"HEAD"}}',
      `{"version":1,"sources":{"app":"${base}","app":"${head}"}}`,
    ]) {
      fs.writeFileSync(state, damaged);
      const comparison = run(root, affected, options);
      assert.equal(comparison.status, 1);
      assert.match(comparison.stderr, /差分未確認.*source-sync\.json/);
      const write = run(root, [...mark, head], options);
      assert.equal(write.status, 1);
      assert.match(write.stderr, /source-sync\.json/);
      assert.equal(fs.readFileSync(state, "utf8"), damaged);
      assert.equal(fs.existsSync(lock), false);
    }
    fs.writeFileSync(state, before);

    for (const [checkout, reason] of [
      [path.join(root, "missing-checkout"), /チェックアウトが見つかりません/],
      [empty, /HEAD.*解決できません/],
    ]) {
      const unavailable = run(root, affected, { runtime, env: { OKF_TEST_APP_REPO: checkout } });
      assert.equal(unavailable.status, 1);
      assert.match(unavailable.stderr, reason);
    }
    assert.match(ok(run(root, ["affected", "--source", "constructor"], options)), new RegExp(base));
    ok(run(root, ["sync"], options));
    assert.equal(fs.readFileSync(state, "utf8"), before);
  }
});

test("lint and stale distinguish unavailable code sources and unmatched patterns", (t) => {
  const root = temp(t);
  const app = path.join(root, "checkout");
  init(root);
  fs.appendFileSync(path.join(root, "okf.yml"), `\ncode_sources:\n  - name: app\n    path: checkout\n    path_env: OKF_TEST_APP_REPO\n`);
  put(app, "src/login.ts", "external login");
  git(app, "init", "-q");
  put(root, "src/login.ts", "local login");
  put(root, "docs/api/mixed.md", document("stale_after: 2020-01-01\n")
    .replace("[src/**]", '["app:src/login.ts", "src/login.ts"]'));
  put(root, "docs/api/other.md", document().replace("[src/**]", '["app:src/**"]'));
  git(root, "add", "src/login.ts");
  git(root, "commit", "-qm", "local login");
  ok(run(root, ["index", "--write"]));
  for (const runtime of ["node", "python"]) {
    const options = { runtime, env: { OKF_TEST_APP_REPO: "" } };
    assert.match(ok(run(root, ["lint", "--strict"], options)), /warn 0 件/);
    if (process.platform === "win32") {
      // Exercise an alternate spelling even on volumes without DOS short names.
      const alias = { runtime, env: { OKF_TEST_APP_REPO: path.toNamespacedPath(app) } };
      assert.match(ok(run(root, ["lint", "--strict"], alias)), /warn 0 件/);
    }
    const missing = { runtime, env: { OKF_TEST_APP_REPO: path.join(root, "missing") } };
    const warnings = ok(run(root, ["lint"], missing));
    assert.equal((warnings.match(/チェックアウトが見つかりません/g) || []).length, 1);
    assert.doesNotMatch(warnings, /マッチするファイルがありません/);
    assert.equal(run(root, ["lint", "--strict"], missing).status, 1);
    assert.match(ok(run(root, ["lint"], { runtime, env: { OKF_TEST_APP_REPO: path.join(app, "src") } })), /作業ツリールート/);
    const stale = JSON.parse(ok(run(root, ["stale", "--format", "json"], missing)));
    const mixed = stale.filter(({ path }) => path.endsWith("/mixed.md"));
    assert.ok(mixed.some(({ kind, level }) => kind === "external-unverified" && level === "info"));
    assert.ok(mixed.some(({ kind }) => kind === "outdated"));
    assert.ok(mixed.some(({ kind }) => kind === "expired"));
    assert.ok(!stale.some(({ kind }) => kind === "orphan"));
  }

  put(root, "docs/api/mismatch.md", document()
    .replace("[src/**]", '["app:src/missing.ts", "appp:src/login.ts", "app:../src/login.ts"]'));
  ok(run(root, ["index", "--write"]));
  for (const runtime of ["node", "python"]) {
    const output = ok(run(root, ["lint"], { runtime, env: { OKF_TEST_APP_REPO: "" } }));
    assert.match(output, /app:src\/missing\.ts.*マッチするファイルがありません/);
    assert.match(output, /appp.*登録されていません/);
    assert.match(output, /app:\.\.\/src\/login\.ts.*相対/);
  }
});

test("stale compares external HEAD files and diagnoses unavailable history", (t) => {
  const { root, app, env } = sourceSyncProject(t);
  const shallow = temp(t);
  git(app, "init", "-qb", "main");
  put(app, "src/committed.ts", "committed");
  put(app, "src/deleted.ts", "old file");
  git(app, "add", ".");
  git(app, "commit", "-qm", "initial source");
  git(app, "rm", "src/deleted.ts");
  git(app, "commit", "-qm", "remove old file");
  fs.unlinkSync(path.join(app, "src/committed.ts"));
  put(app, "src/untracked.ts", "untracked");
  git(shallow, "clone", "--depth=1", "--no-local", app, ".");
  put(root, "docs/api/external.md", document("stale_after: 2020-01-01\n")
    .replace("[src/**]", '["app:src/committed.ts", "app:src/deleted.ts", "app:src/untracked.ts"]'));
  put(root, "docs/api/same-day.md", document()
    .replace("2026-01-01T00:00:00Z", "2026-01-02")
    .replace("[src/**]", '["app:src/**"]'));

  let expected;
  for (const runtime of ["node", "python"]) {
    const reports = (env) => JSON.parse(ok(run(root, ["stale", "--format", "json"], { runtime, env })));
    const fresh = reports(env);
    if (expected) assert.deepEqual(fresh, expected);
    expected = fresh;
    assert.deepEqual(fresh.filter(({ kind }) => kind === "outdated").map(({ message }) => message), [
      "app:src/committed.ts の最終コミット 2026-01-02T12:00:00Z > generated.at 2026-01-01T00:00:00Z",
    ]);
    const baseline = path.join(root, runtime + "-warnings.json");
    ok(run(root, ["stale", "--write-baseline", baseline], { runtime, env }));
    const orphanTargets = JSON.parse(fs.readFileSync(baseline, "utf8")).warnings
      .filter(([, kind]) => kind === "orphan").map(([, , target]) => target);
    assert.deepEqual(orphanTargets, ["app:src/deleted.ts", "app:src/untracked.ts"]);
    const unmatched = fresh.filter(({ kind }) => kind === "orphan").map(({ message }) => message);
    assert.equal(unmatched.length, 2);
    assert.match(unmatched.join("\n"), /app:src\/deleted\.ts.*\n.*app:src\/untracked\.ts/);
    assert.equal(fresh.filter(({ kind }) => kind === "external-unverified").length, 0);
    for (const [checkout, reason] of [[shallow, /shallow/], [path.join(root, "missing"), /チェックアウト/]]) {
      const unavailable = reports({ OKF_TEST_APP_REPO: checkout });
      assert.equal(unavailable.filter(({ kind }) => kind === "external-unverified").length, 2);
      assert.ok(unavailable.filter(({ kind }) => kind === "external-unverified")
        .every(({ message }) => reason.test(message)));
      assert.ok(unavailable.some(({ kind }) => kind === "expired"));
      assert.ok(!unavailable.some(({ kind }) => kind === "outdated" || kind === "orphan"));
    }
  }
});

test("external stale follows effective HEAD changes and preserves code glob exclusions", (t) => {
  const { root, app, env } = sourceSyncProject(t);
  git(app, "init", "-qb", "main");
  git(app, "config", "log.showRoot", "false");
  put(app, "src/unchanged.ts", "original content");
  put(app, "src/dist/generated.js", "generated content");
  git(app, "add", ".");
  const initial = spawnSync("git", ["commit", "-qm", "initial source"], {
    cwd: app,
    encoding: "utf8",
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "OKF Test",
      GIT_AUTHOR_EMAIL: "test@example.invalid",
      GIT_COMMITTER_NAME: "OKF Test",
      GIT_COMMITTER_EMAIL: "test@example.invalid",
      GIT_AUTHOR_DATE: "2025-12-31T00:00:00+00:00",
      GIT_COMMITTER_DATE: "2025-12-31T00:00:00+00:00",
    },
  });
  assert.equal(initial.status, 0, initial.stderr);
  git(app, "checkout", "-qb", "discarded");
  put(app, "src/unchanged.ts", "discarded content");
  git(app, "commit", "-qam", "discarded change");
  git(app, "checkout", "-q", "main");
  git(app, "merge", "-q", "-s", "ours", "--no-ff", "discarded");
  put(root, "docs/api/external.md", document().replace(
    "[src/**]", '["app:src/unchanged.ts", "app:src/**/*.js", "app:src/dist/**"]',
  ));
  for (const runtime of ["node", "python"]) {
    const reports = JSON.parse(ok(run(root, ["stale", "--format", "json"], { runtime, env })));
    assert.deepEqual(reports.filter(({ kind }) => kind === "orphan").map(({ message }) => message), [
      "code_globs: app:src/**/*.js にマッチするファイルがありません（走査除外と code_glob_exclude を確認してください）",
    ]);
    assert.ok(!reports.some(({ kind }) => kind === "outdated" || kind === "external-unverified"));
  }
});

test("external log selects its own history and records one entry per source and layer", (t) => {
  const { root, app, env } = sourceSyncProject(t, ["app", "api"]);
  const shallow = temp(t);
  const configPath = path.join(root, "okf.yml");
  const config = YAML.parse(fs.readFileSync(configPath, "utf8"));
  config.layers = ["api", "shared"];
  config.log.layers = ["api", "shared"];
  config.log.baseline = "document-only-baseline";
  config.layer_map = [
    { glob: "app:src/private/**", layer: "skip" },
    { glob: "app:src/**", layer: "api" },
    { glob: "app:README.md", layer: "shared" },
    { glob: "api:src/**", layer: "api" },
    { glob: "src/**", layer: "shared" },
  ];
  fs.writeFileSync(configPath, YAML.stringify(config));
  put(root, "src/local.ts", "local");
  git(root, "add", "src/local.ts");
  git(root, "commit", "-qm", "local change");
  const localShort = git(root, "rev-parse", "HEAD").slice(0, 7);
  git(app, "init", "-qb", "main");
  git(app, "config", "log.showRoot", "false");
  put(app, "src/first.ts", "first file");
  git(app, "add", ".");
  git(app, "commit", "-qm", "first external");
  git(app, "tag", "before");
  put(app, "src/current.ts", "current file");
  put(app, "README.md", "external readme");
  git(app, "add", ".");
  git(app, "commit", "-qm", `second external\u2028 refers to \`${localShort}\``);
  const second = git(app, "rev-parse", "HEAD");
  put(app, "src/private/skip.ts", "excluded file");
  git(app, "add", ".");
  git(app, "commit", "-qm", "private external");
  git(shallow, "clone", "--depth=1", "--no-local", app, ".");
  const apiLog = put(root, "docs/api/log.md", `# API\n\n## 2026-01-01\n- **Update** Local history. (\`${second.slice(0, 7)}\`)\n`);
  const baseline = snapshot(root);
  const runLog = (runtime, args, checkout = env.OKF_TEST_APP_REPO) =>
    run(root, ["log", ...args], { runtime, env: { OKF_TEST_APP_REPO: checkout } });
  const range = ["--range", `before..${second}`];

  for (const runtime of ["node", "python"]) {
    const doctor = ok(run(root, ["doctor"], { runtime, env }));
    assert.match(doctor, /layer_map api \(app:src\/\*\*\): 外部履歴は log --source app --dry-run で確認/);
    const all = ok(runLog(runtime, ["--source", "app", "--dry-run"]));
    assert.match(all, /first external/);
    assert.match(all, /second external/);
    assert.doesNotMatch(all, /private external/);
    const selected = ok(runLog(runtime, ["--source", "app", ...range, "--layer", "shared", "--dry-run"]));
    assert.match(selected, /docs\/log\.md.*\n[\s\S]*second external/);
    assert.doesNotMatch(selected, /first external|docs\/api\/log\.md/);
    for (const [checkout, args, reason] of [
      [app, ["--range", "no-such-ref"], /git log/],
      [shallow, [], /shallow/],
      [path.join(root, "missing"), [], /チェックアウト/],
    ]) {
      const failed = runLog(runtime, ["--source", "app", "--write", ...args], checkout);
      assert.equal(failed.status, 1);
      assert.match(failed.stderr, reason);
    }
    assert.deepEqual(snapshot(root), baseline);
  }

  ok(runLog("python", ["--source", "app", ...range, "--write"]));
  const afterApp = snapshot(root);
  assert.match(afterApp["docs/api/log.md"], new RegExp(`app:${second}`));
  assert.match(afterApp["docs/log.md"], new RegExp(`app:${second}`));
  assert.doesNotMatch(afterApp["docs/api/log.md"], /first external/);
  ok(runLog("node", ["--source", "app", ...range, "--write"]));
  assert.deepEqual(snapshot(root), afterApp);
  ok(runLog("node", ["--source", "api", ...range, "--write"]));
  assert.match(fs.readFileSync(apiLog, "utf8"), new RegExp(`api:${second}`));
  const afterApi = snapshot(root);
  ok(runLog("python", ["--source", "api", ...range, "--write"]));
  assert.deepEqual(snapshot(root), afterApi);
  assert.equal(fs.existsSync(path.join(root, ".okf/source-sync.json")), false);

  delete config.log.baseline;
  fs.writeFileSync(configPath, YAML.stringify(config));
  for (const runtime of ["node", "python"]) {
    const local = ok(runLog(runtime, ["--dry-run"]));
    assert.match(local, /local change/);
    assert.doesNotMatch(local, /first external|second external/);
  }
  ok(runLog("node", ["--write"]));
  ok(runLog("python", ["--write"]));
  const sharedLog = fs.readFileSync(path.join(root, "docs/log.md"), "utf8");
  assert.equal(sharedLog.match(/local change/g)?.length, 1);
  assert.equal(sharedLog.match(/second external/g)?.length, 1);
});

test("sync reports a missing local code glob once and standalone checks keep their diagnostics", async (t) => {
  for (const runtime of ["node", "python"]) {
    for (const version of ["0.2", "0.3"]) {
      await t.test(`${runtime} OKF ${version}`, (t) => {
        const root = temp(t);
        git(root, "init", "-q");
        put(root, "okf.yml", `bundle_root: docs\nlayers: [api]\nindex:\n  okf_version: "${version}"\n`);
        const verified = 'verified: [{by: "human:reviewer", at: "2026-01-01T00:00:00Z"}]\n';
        const concept = (name, globs, extra = "") =>
          put(root, `docs/api/${name}.md`, document(extra).replace("[src/**]", globs));
        concept("sample", "[src/missing.ts]", verified);
        const options = { runtime };
        const l10 = /^docs\/api\/sample\.md:\d+ warn L10 `code_globs: src\/missing\.ts`.*$/gm;
        const orphan = /^docs\/api\/sample\.md warn orphan .*src\/missing\.ts.*$/m;
        const sync = ok(run(root, ["sync"], options));
        if (version === "0.3")
          assert.match(fs.readFileSync(path.join(root, "docs/index.md"), "utf8"), /okf_version: "0\.3"/);
        assert.equal(sync.match(l10)?.length, 1);
        assert.doesNotMatch(sync, orphan);
        assert.match(sync, /== stale ==\n.*lint 欄で報告済み/);
        assert.doesNotMatch(sync, /陳腐化の兆候はありません/);

        const lintArgs = version === "0.3" ? ["lint", "--project", "--strict"] : ["lint", "--strict"];
        const lint = run(root, lintArgs, options);
        assert.equal(lint.status, 1, lint.stderr);
        assert.match(lint.stdout, l10);
        assert.match(ok(run(root, ["stale"], options)), orphan);
        assert.deepEqual(JSON.parse(ok(run(root, ["stale", "--format", "json"], options))), [{
          path: "docs/api/sample.md",
          kind: "orphan",
          level: "warn",
          message: "code_globs: src/missing.ts にマッチするファイルがありません",
        }]);

        fs.appendFileSync(path.join(root, "okf.yml"), "code_sources:\n  - name: app\n    path: checkout\n");
        const checkout = path.join(root, "checkout");
        fs.mkdirSync(checkout);
        git(checkout, "init", "-q");
        put(root, "src/current.ts", "current code");
        git(root, "add", "src/current.ts");
        git(root, "commit", "-qm", "update current code");
        concept("sample", '[src/missing.ts, src/missing.ts, src/another.ts, "app:src/missing.ts", src/current.ts, 42]',
          verified + 'stale_after: "2020-01-01T00:00:00Z"\n');
        concept("second", "[src/missing.ts]", verified);
        concept("empty", "[]");

        const mixed = run(root, ["sync"], options);
        assert.equal(mixed.status, 1, mixed.stderr);
        const localPairs = [...mixed.stdout.matchAll(/^docs\/api\/(sample|second)\.md:\d+ warn L10 `code_globs: (src\/[^`]+)`/gm)]
          .map(([, name, glob]) => `${name} ${glob}`).sort();
        assert.deepEqual(localPairs, ["sample src/another.ts", "sample src/missing.ts", "second src/missing.ts"]);
        assert.match(mixed.stdout, /sample\.md:\d+ warn L10 `code_globs: app:src\/missing\.ts`/);
        assert.match(mixed.stdout, /sample\.md:\d+ error L10 `code_globs\[6\]`/);
        assert.match(mixed.stdout, /empty\.md:\d+ warn L10 `code_globs` がありません/);
        assert.match(mixed.stdout, /lint: error 1 件 \/ warn 5 件/);
        assert.match(mixed.stdout, /sample\.md info external-unverified/);
        assert.match(mixed.stdout, /sample\.md warn expired/);
        assert.match(mixed.stdout, /sample\.md warn outdated/);
        assert.match(mixed.stdout, /empty\.md info unverified/);
        assert.doesNotMatch(mixed.stdout, / warn orphan |lint 欄で報告済み/);
        const standalone = run(root, lintArgs, options);
        assert.equal(standalone.status, 1, standalone.stderr);
        assert.equal(standalone.stdout.match(l10)?.length, 2);
        const gate = ["sync", "--gate", "--session-id", "sync-diagnostics"];
        assert.equal(run(root, gate, options).status, 2);
        ok(run(root, gate, options));
      });
    }
  }
});

test("sync locates unmatched local code globs in valid YAML mappings", async (t) => {
  for (const runtime of ["node", "python"]) {
    for (const version of ["0.2", "0.3"]) {
      await t.test(`${runtime} OKF ${version}`, (t) => {
        const root = temp(t);
        git(root, "init", "-q");
        put(root, "okf.yml", `bundle_root: docs\nlayers: [api]\nindex:\n  okf_version: "${version}"\n`);
        for (const [name, key] of [["double", '"code_globs"'], ["single", "'code_globs'"]]) {
          put(root, `docs/api/${name}.md`, document()
            .replace("code_globs: [src/**]", `${key}: [src/missing.ts]`));
        }
        put(root, "docs/api/flow.md", "---\n# Frontmatter\n"
          + "{type: Reference, title: Example, description: One sentence., layer: api,\n"
          + " code_globs: [src/missing.ts]}\n---\n\n# Example\n\nBody.\n");
        const [header, body] = document().split("\n---");
        const indented = header.replaceAll("\n", "\n  ").replace("[src/**]", "[src/missing.ts]");
        put(root, "docs/api/indented.md", `${indented}\n---${body}`);
        put(root, "docs/api/nested.md", "---\n"
          + "{type: Reference, title: Example, description: One sentence., layer: api, x: {\n"
          + 'code_globs: true},\n "code_globs": [src/missing.ts]}\n---\n\n# Example\n\nBody.\n');

        const options = { runtime };
        if (version === "0.2") {
          put(root, "docs/api/merged.md", document().replace("code_globs: [src/**]",
            "defaults: &defaults {code_globs: [src/missing.ts]}\n<<: *defaults"));
        }
        const sync = ok(run(root, ["sync"], options));
        const warnings = /^(docs\/api\/[^ ]+) warn L10 `code_globs: src\/missing\.ts`.*$/gm;
        const locations = (output) => [...output.matchAll(warnings)].map(([, location]) => location);
        assert.deepEqual(locations(sync), [
          "docs/api/double.md:10", "docs/api/flow.md:4", "docs/api/indented.md:10",
          ...(version === "0.2" ? ["docs/api/merged.md:11"] : []),
          "docs/api/nested.md:4", "docs/api/single.md:10",
        ]);
        assert.doesNotMatch(sync, / warn orphan /);

        const lintArgs = version === "0.3" ? ["lint", "--project", "--strict"] : ["lint", "--strict"];
        const lint = run(root, lintArgs, options);
        assert.equal(lint.status, 1, lint.stderr);
        assert.deepEqual(locations(lint.stdout), [
          "docs/api/double.md", "docs/api/flow.md", "docs/api/indented.md",
          ...(version === "0.2" ? ["docs/api/merged.md"] : []),
          "docs/api/nested.md:3", "docs/api/single.md",
        ]);
      });
    }
  }
});

test("existing Python install wins over a development checkout without npm dependencies", (t) => {
  const root = temp(t);
  init(root, "python");
  put(
    root,
    "node/cli.mjs",
    'throw new Error("npm dependencies are not installed");',
  );
  put(root, "src/okf_devkit/defaults.yml", "bundle_root: docs\n");
  const windows = process.platform === "win32";
  const name = windows ? "okf.exe" : "okf";
  const candidates = [
    path.join(path.dirname(python), name),
    path.join(path.dirname(python), "Scripts", name),
  ];
  const launcher = candidates.find((p) => fs.existsSync(p));
  assert.ok(
    launcher,
    "Python比較環境にpip install -e .でokfコマンドを導入してください",
  );
  const installed = path.join(
    root,
    windows ? ".venv/Scripts/okf.exe" : ".venv/bin/okf",
  );
  fs.mkdirSync(path.dirname(installed), { recursive: true });
  fs.copyFileSync(launcher, installed);
  if (!windows) fs.chmodSync(installed, 0o755);
  const hook = runHook(root);
  assert.equal(hook.status, 0, hook.stderr);
  assert.equal(hook.stdout.trim(), "{}");
});

test("init and new produce the same scaffold bytes (except generation time)", (t) => {
  const py = temp(t),
    js = temp(t);
  init(py, "python");
  init(js);
  // The per-init SHA-256 values include the generation time of each guide.
  const configWithoutDigests = (root) => fs.readFileSync(path.join(root, "okf.yml"), "utf8")
    .replace(/^(    (?:AGENTS|CONVENTIONS)\.md: )"[0-9a-f]{64}"$/gm, '$1"<digest>"');
  assert.equal(
    configWithoutDigests(py),
    configWithoutDigests(js),
  );
  assert.deepEqual(normalized(snapshot(js)), normalized(snapshot(py)));
  for (const [root, runtime] of [[py, "python"], [js, "node"]]) {
    for (const dir of [".claude", ".codex", ".github"])
      assert.equal(fs.existsSync(path.join(root, dir)), false);
    ok(run(root, ["init", "--agent", "all", "--layer", "api=src/**"], { runtime }));
  }
  for (const dir of [".okf", ".claude", ".codex", ".github"])
    assert.deepEqual(snapshot(js, dir), snapshot(py, dir), dir);
  assert.equal(fs.readFileSync(path.join(js, ".gitignore"), "utf8"),
    fs.readFileSync(path.join(py, ".gitignore"), "utf8"));
  for (const args of [
    [
      "new",
      "backlog",
      "--title",
      'API: "quoted" # note',
      "--slug",
      "quoted",
      "--priority",
      "high",
    ],
    [
      "new",
      "doc",
      "--title",
      "Design choice",
      "--layer",
      "shared",
      "--type",
      "Decision Record",
      "--dir",
      "decisions",
    ],
    [
      "new",
      "doc",
      "--title",
      "Reference",
      "--layer",
      "api",
      "--type",
      "Reference",
      "--code-globs",
      "src/**",
    ],
  ]) {
    ok(run(py, args, { runtime: "python" }));
    ok(run(js, args));
  }
  assert.deepEqual(normalized(snapshot(js)), normalized(snapshot(py)));
});
test("both runtimes preserve existing agent settings, other hooks and ignore rules even with force", (t) => {
  for (const runtime of ["python", "node"]) {
    const root = temp(t);
    git(root, "init", "-q");
    const files = [".claude/settings.json", ".codex/hooks.json", ".github/hooks/okf-render.json", ".github/hooks/other.json", ".gitignore"];
    for (const file of files) put(root, file, "user content\n");
    for (const force of [false, true]) {
      const output = ok(run(root, ["init", "--agent", "all", ...(force ? ["--force"] : [])], {runtime}));
      for (const file of files) assert.equal(fs.readFileSync(path.join(root, file), "utf8"), "user content\n", file);
      assert.match(output, /既存のエージェント設定は保持/);
      assert.match(output, /既存の .gitignore は保持/);
    }
  }
});
for (const style of ["relative", "bundle-absolute"])
  test(`index golden parity: ${style}, draft/deprecated/backlog/escaped paths`, (t) => {
    const root = temp(t);
    init(root);
    fs.appendFileSync(
      path.join(root, "okf.yml"),
      `\nindex:\n  link_style: ${style}\n`,
    );
    // Avoid a duplicate mapping key: replace the initial index section.
    let cfg = fs.readFileSync(path.join(root, "okf.yml"), "utf8");
    cfg = cfg.replace(/index:\n  root_heading:[^\n]+\n/, "");
    fs.writeFileSync(path.join(root, "okf.yml"), cfg);
    put(root, "src/main.js", "code");
    put(root, "docs/api/a (50%).md", document("", "# One\n"));
    put(
      root,
      "docs/api/draft.md",
      document()
        .replace("status: stable", "status: draft")
        .replace("title: Example", "title: Z draft"),
    );
    put(
      root,
      "docs/api/old.md",
      document().replace("status: stable", "status: deprecated"),
    );
    const backlog = ok(run(root, ["new", "backlog", "--title", "todo item"])).trim();
    put(root, backlog, fs.readFileSync(path.join(root, backlog), "utf8").replace(/<[^<>\n]+>/g, "Fixture content"));
    ok(run(root, ["index", "--write"], { runtime: "python" }));
    const golden = snapshot(root);
    ok(run(root, ["index", "--check"]));
    ok(run(root, ["index", "--write"]));
    assert.deepEqual(snapshot(root), golden);
    assert.equal(
      ok(run(root, ["lint", "--strict"])),
      ok(run(root, ["lint", "--strict"], { runtime: "python" })),
    );
  });
test("Git log, affected, stale and status agree with the Python CLI", (t) => {
  const root = temp(t);
  init(root);
  put(root, "src/旧.js", "one");
  put(root, "docs/api/example.md", document());
  git(root, "add", ".");
  git(root, "commit", "-qm", "feat: first");
  const base = git(root, "rev-parse", "HEAD");
  git(root, "mv", "src/旧.js", "src/新.js");
  git(root, "commit", "-qam", "feat: rename (#42)");
  for (const args of [
    ["affected", "--base", base],
    ["stale", "--format", "json"],
    ["status", "--format", "json"],
    ["log", "--dry-run"],
  ])
    assert.equal(
      ok(run(root, args)),
      ok(run(root, args, { runtime: "python" })),
      args.join(" "),
    );
  const log = path.join(root, "docs/api/log.md"),
    original = fs.readFileSync(log, "utf8");
  ok(run(root, ["log", "--write"], { runtime: "python" }));
  const golden = fs.readFileSync(log, "utf8");
  fs.writeFileSync(log, original);
  ok(run(root, ["log", "--write"]));
  assert.equal(fs.readFileSync(log, "utf8"), golden);
});
test("L1-L14 finding rules, severity, locations and exit codes agree", (t) => {
  const root = temp(t);
  init(root);
  put(root, "src/main.js", "code");
  put(
    root,
    "docs/api/bad.md",
    document("verified: []\nsources: [bad]\nrelated: [/missing.md]\n")
      .replace("status: stable", "status: 123")
      .replace("layer: api", "layer: unknown")
      .replace("code_globs: [src/**]", "code_globs: [missing/**, 2]"),
  );
  put(root, "docs/missing.md", "# no metadata");
  ok(run(root, ["index", "--write"]));
  const py = run(root, ["lint"], { runtime: "python" }),
    js = run(root, ["lint"]);
  assert.equal(js.status, py.status);
  assert.equal(js.stdout, py.stdout);
});

test("both CLIs select hooks, render the chosen runner and compare scaffold read-only", (t) => {
  for (const runtime of ["python", "node"]) {
    const root = temp(t);
    git(root, "init", "-q");
    put(root, "package.json", '{"private":true}\n');
    put(root, "node_modules/fixture/index.js", "fixture\n");
    put(root, "src/app.ts", "fixture\n");
    const manifest = JSON.parse(fs.readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
    assert.equal(ok(run(root, ["--version"], {runtime})).trim(), "okf-devkit " + manifest.version);
    const selected = ["--agent", "claude,codex", "--runner", "pnpm run okf"];
    const output = ok(run(root, ["init", "--templates", "--bundle-root", "knowledge", "--site-name", "Example",
      "--layer", "app=src/**:appClient", ...selected], {runtime}));
    assert.match(output, /pnpm run okf index --write/);
    assert.match(fs.readFileSync(path.join(root, "knowledge/AGENTS.md"), "utf8"), /pnpm run okf lint/);
    assert.match(fs.readFileSync(path.join(root, "knowledge/_templates/log.md"), "utf8"), /pnpm run okf log --write/);
    assert.match(fs.readFileSync(path.join(root, "knowledge/_templates/reference.md"), "utf8"), /layer: <app \| shared>/);
    assert.match(fs.readFileSync(path.join(root, ".gitignore"), "utf8"), /^\/node_modules\/$/m);
    const claude = JSON.parse(fs.readFileSync(path.join(root, ".claude/settings.json"), "utf8"));
    assert.equal(claude.hooks.Stop[0].hooks[0].shell, process.platform === "win32" ? "powershell" : "bash");
    assert.equal(fs.existsSync(path.join(root, ".github/hooks/okf-render.json")), false);
    const fresh = ok(run(root, ["upgrade", "--check", ...selected], {runtime}));
    assert.match(fresh, /一致: knowledge\/AGENTS\.md/);
    assert.match(fresh, /一致: okf\.yml/);
    put(root, "knowledge/AGENTS.md", "Maintainer content\n");
    put(root, "knowledge/log.html", "Legacy HTML candidate\n");
    fs.unlinkSync(path.join(root, ".codex/hooks.json"));
    put(root, ".gitignore", "/_site/*\n!/_site/index.html\n/node_modules/\n/.okf/render-backups/\n");
    const reference = path.join(root, "knowledge/_templates/reference.md");
    fs.writeFileSync(reference, fs.readFileSync(reference, "utf8")
      .replace("at: <YYYY-MM-DDTHH:MM:SSZ>", "at: custom maintainer text"));
    fs.writeFileSync(path.join(root, "knowledge/asset.bin"), Buffer.from([0, 255, 10]));
    const before = snapshot(root, ".", null);
    const diff = ok(run(root, ["upgrade", "--check", ...selected], {runtime}));
    assert.match(diff, /差分あり（手動確認）: knowledge\/AGENTS\.md/);
    assert.match(diff, /追加候補: \.codex\/hooks\.json/);
    assert.match(diff, /差分あり（手動確認）: knowledge\/_templates\/reference\.md/);
    assert.match(diff, /差分あり（手動確認）: \.gitignore/);
    const doctor = ok(run(root, ["doctor"], {runtime}));
    assert.match(doctor, /layer_map app \(src\/\*\*\): 1 件一致/);
    assert.match(doctor, /hook claude .*登録あり/);
    assert.match(doctor, /Git 除外 node_modules\/: 除外済み/);
    assert.match(doctor, /Git 除外 _site\/index\.html: 要確認/);
    assert.match(doctor, /knowledge\/log\.html/);
    assert.deepEqual(snapshot(root, ".", null), before);
    assert.equal(fs.existsSync(path.join(root, ".codex/hooks.json")), false);
    const config = path.join(root, "okf.yml");
    fs.writeFileSync(config, fs.readFileSync(config, "utf8").replace(/^    app:.*\/log\.md$/m, "    app: appClient/history.md"));
    fs.renameSync(path.join(root, "knowledge/appClient/log.md"), path.join(root, "knowledge/appClient/history.md"));
    const relocated = ok(run(root, ["upgrade", "--check", ...selected], {runtime}));
    assert.match(relocated, /一致: knowledge\/appClient\/history\.md/);
    assert.doesNotMatch(relocated, /追加候補: knowledge\/appClient\/log\.md/);
    fs.writeFileSync(config, "layers: 123\n");
    const invalid = run(root, ["doctor"], {runtime});
    assert.equal(invalid.status, 1);
    assert.match(invalid.stdout, /設定 \/ layer_map: 要確認/);
    assert.match(invalid.stdout, /hook claude .*登録あり/);
    put(root, ".claude/settings.json", '{"hooks":{"Stop":[{"hooks":{"command":"sh .okf/hooks/agent_stop.sh"}}]}}');
    put(root, "okf.yml", 'bundle_root: "."\nlayers: [app, shared]\nlayer_map: [bad]\n');
    const malformed = run(root, ["doctor"], {runtime});
    assert.match(malformed.stdout, /hook claude .*判定不能/);
    const badUpgrade = run(root, ["upgrade", "--check"], {runtime});
    assert.equal(badUpgrade.status, 1);
    assert.match(badUpgrade.stderr, /layer_map の各項目/);
    put(root, "okf.yml", 'bundle_root: "."\n');
    put(root, "AGENTS.md", "Maintainer root guide\n");
    const rootUpgrade = ok(run(root, ["upgrade", "--check"], {runtime}));
    assert.match(rootUpgrade, /差分あり（手動確認）: AGENTS\.md/);
    assert.doesNotMatch(rootUpgrade, /docs\/AGENTS|\.\/AGENTS/);
    const outside = temp(t);
    put(outside, "unrelated.html", "Outside the project\n");
    put(root, "okf.yml", "bundle_root: " + JSON.stringify(outside) + "\n");
    const outOfBounds = run(root, ["doctor"], {runtime});
    assert.equal(outOfBounds.status, 1);
    assert.match(outOfBounds.stdout, /旧出力候補: 判定不能/);
    assert.doesNotMatch(outOfBounds.stdout + outOfBounds.stderr, /unrelated\.html|Traceback/);

    const disabled = temp(t);
    ok(run(disabled, ["init", "--agent", "none"], {runtime}));
    assert.equal(fs.existsSync(path.join(disabled, ".okf/hooks/render_hook.sh")), true);
    assert.equal(fs.existsSync(path.join(disabled, ".okf/hooks/agent_stop.sh")), false);
    assert.equal(fs.existsSync(path.join(disabled, ".claude/settings.json")), false);
    assert.match(run(disabled, ["doctor", "--"], {runtime}).stderr, /--/);
  }
});

test("both CLIs handle forwarded options and optional index updates", (t) => {
  for (const runtime of ["python", "node"]) {
    const root = temp(t);
    init(root, runtime);
    put(root, "src/app.ts", "code\n");
    put(root, "docs/index.md", "# Root\n\nMaintainer introduction\n");
    const options = ["--title", "日本語 API", "--layer", "api", "--type", "Project Overview",
      "--code-globs", "src/app.ts", "--dir", "nested", "--index"];
    assert.match(run(root, ["new", "doc", "--", ...options], {runtime}).stderr, /--slug/);
    const newFile = path.join(root, "docs/api/nested/api.md");
    assert.equal(fs.existsSync(newFile), true);
    assert.match(fs.readFileSync(path.join(root, "docs/index.md"), "utf8"), /Maintainer introduction/);
    ok(run(root, ["new", "backlog", "--", "--title", "日本語", "--index"], {runtime}));
    const halfWidth = run(root, ["new", "backlog", "--", "--title", "ﾃｽﾄ API", "--index"], {runtime});
    assert.match(ok(halfWidth), /-api\.md/);
    assert.match(halfWidth.stderr, /--slug/);
    assert.equal(run(root, ["new", "backlog", "--", "--title", "-h"], {runtime}).status, 2);
    assert.equal(run(root, ["affected", "--", "--config=", "--paths", "example.py"], {runtime}).status, 2);
    ok(run(root, ["index", "--check"], {runtime}));
    assert.equal(run(root, ["new", "doc", "--", "--", "--title", "Bad"], {runtime}).status, 2);
    assert.equal(run(root, ["new", "doc", "--title", "--"], {runtime}).status, 2);
    assert.match(ok(run(root, ["affected", "--", "--paths", "src/app.ts"], {runtime})), /docs\/api\/nested\/api\.md/);
    assert.match(ok(run(root, ["affected", "--", "--root", root, "--config", path.join(root, "okf.yml"), "--paths", "src/app.ts"], {runtime})),
      /docs\/api\/nested\/api\.md/);
    put(root, "docs/api/index.md", "# Broken\n\n<!-- okf:auto:start -->\n");
    const partial = run(root, ["new", "backlog", "--title", "Recovery", "--index"], {runtime});
    assert.equal(partial.status, 1);
    assert.match(partial.stderr, /文書は作成済み.*index --write/);
    assert.equal(fs.existsSync(path.join(root, "docs/backlog/B-0003-recovery.md")), true);
  }
});

test("recursive globs track directory identity when a junction spells its target differently", t => {
  const root = temp(t);
  init(root);
  const app = path.join(root, "src/app");
  put(root, "src/app/local/generated.ts", "generated");
  fs.appendFileSync(path.join(root, "okf.yml"), "\ncode_glob_exclude: [src/app/local/**]\n");
  fs.symlinkSync(app, path.join(app, "cycle"), "junction");
  const bundle = new Bundle(root);
  // Model the short/long path spellings a Windows junction can return for one directory.
  const realpath = fs.realpathSync;
  t.mock.method(fs, "realpathSync", file => path.basename(file) === "cycle"
    ? path.join(root, "APP~1") : realpath(file));
  assert.deepEqual(bundle.resources("src/**"), []);
  assert.deepEqual(bundle.resources("./src/**"), []);
});

test("both CLIs prune code glob directories and flag only known placeholders", (t) => {
  for (const runtime of ["python", "node"]) {
    const root = temp(t);
    init(root, runtime);
    put(root, "src/app/node_modules/pkg/vendored.ts", "code\n");
    put(root, "src/app/dist/bundled.ts", "code\n");
    put(root, "src/app/local/generated.ts", "code\n");
    fs.symlinkSync(path.join(root, "src", "app"), path.join(root, "src", "app", "cycle"), "junction");
    const config = path.join(root, "okf.yml");
    fs.appendFileSync(config, "\ncode_glob_exclude: [src/app/local/**]\nexclude: [agents, agents/**]\n");
    put(root, "docs/agents/tool.md", "# Tool config without frontmatter\n");
    put(root, "docs/api/explicit.md", document().replace("src/**", "src/app/dist/**"));
    put(root, "docs/api/broad.md", document());
    put(root, "docs/api/relative.md", document().replace("src/**", "./src/**"));
    put(root, "docs/api/literal.md", document().replace("src/**", "src/app/local/generated.ts"));
    put(root, "docs/api/invalid-glob.md", document().replace("src/**", "'src/app/[z-a]*'"));
    put(root, "docs/api/known.md", document().replace("description: One sentence.", "description: <一文で何の一覧かを説明する。>"));
    const prompt = fs.readFileSync(new URL("../../src/okf_devkit/scaffold/templates/architecture.md", import.meta.url), "utf8")
      .split("\n").find((line) => line.includes("`Decision Record`"));
    const prompted = document("", "# Example\n\n`multiline\ncode example`\n" + prompt + "\n")
      .replace("src/**", "src/app/dist/**");
    put(root, "docs/api/prompt.md", prompted);
    put(root, "docs/api/comment.md", document().replace("src/**", "src/app/dist/**")
      .replace("description: One sentence.", "description: One sentence. # <一文で何の一覧かを説明する。>"));
    const examples = "# Example\n\n<https://example.com> <div>HTML</div> `<path>`\n\n" +
      "> ~~~md\n> <カテゴリ名>\n> ~~~\n\n`multiline\n<カテゴリ名>`\n";
    put(root, "docs/api/examples.md", document("", examples).replace("src/**", "src/app/dist/**"));
    ok(run(root, ["index", "--write"], {runtime}));
    const result = run(root, ["lint", "--strict"], {runtime});
    assert.equal(result.status, 1);
    assert.match(result.stdout, /docs\/api\/known\.md:\d+ warn L15/);
    const promptLine = prompted.split("\n").indexOf(prompt) + 1;
    assert.ok(result.stdout.includes("docs/api/prompt.md:" + promptLine + " warn L15"));
    for (const name of ["broad", "relative", "literal", "invalid-glob"]) {
      assert.match(result.stdout, new RegExp(name + "\\.md:\\d+ warn L10.*走査除外"), runtime + ": " + result.stdout);
    }
    assert.doesNotMatch(result.stdout, /docs\/api\/(?:comment|examples|explicit)\.md:|docs\/agents\//);
    assert.equal(fs.existsSync(path.join(root, "docs/agents/index.md")), false);
    fs.writeFileSync(config, fs.readFileSync(config, "utf8")
      .replace("code_glob_exclude: [src/app/local/**]", "code_glob_exclude: ['src/[z-a]*']"));
    const invalid = run(root, ["lint"], {runtime});
    assert.equal(invalid.status, 1);
    assert.match(invalid.stderr, /code_glob_exclude に不正な glob/);
  }
});
test("HTML golden parity and idempotence on shared Markdown and assets", (t) => {
  const root = temp(t);
  init(root);
  put(root, "src/main.js", "code");
  put(
    root,
    "docs/api/example.md",
    document(
      "related: [/api/other.md]\n",
      '# Example\n\n[Other](/api/other.md?q=one#日本語)\n\n{{TITLE}} & <unsafe>\n\n## First\n## First\n## Third\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n```mermaid\ngraph TD; A-->B\n```\n\n```js\nconst n = "one";\n```\n',
    ),
  );
  put(root, "docs/api/other.md", document("", "# Other\n\nText.\n"));
  ok(run(root, ["index", "--write"]));
  ok(run(root, ["render", "--output", "_site"], { runtime: "python" }));
  const golden = snapshot(root, "_site");
  ok(run(root, ["render", "--output", "_site"]));
  const result = snapshot(root, "_site");
  for (const [file, content] of Object.entries(golden))
    assert.equal(result[file], content, file);
  assert.deepEqual(Object.keys(result), Object.keys(golden));
  assert.match(ok(run(root, ["render", "--output", "_site"])), /書き込み 0 件/);
});


test("Python and Node render identical readonly backlog progress sections", t => {
  const py = temp(t), js = temp(t);
  init(py, "python"); init(js);
  for (const root of [py, js]) put(root, "docs/index.md", "# Docs\n");
  for (const root of [py, js]) {
    const config = fs.readFileSync(path.join(root, "okf.yml"), "utf8");
    put(root, "okf.yml", config + "\nbacklog:\n  dir: work/tasks\n  states: [queued, doing, done, dropped]\n  state_order: [done, queued, doing, dropped]\n  priorities: [urgent]\n  efforts: [small]\n");
    put(root, "docs/work/tasks/index.md", "# Tasks\n");
    for (const [index, state] of ["queued", "doing", "done", "dropped", "unexpected", null].entries())
      put(root, `docs/work/tasks/B-000${index + 1}-x #%.md`, document((state ? `state: ${state}\n` : "")+"priority: urgent\neffort: small\n").replace("type: Reference", "type: Backlog Item"));
  }
  ok(run(py, ["render", "--output", "_site"], {runtime: "python"}));
  ok(run(js, ["render", "--output", "_site"]));
  for (const file of ["index.html", "work/tasks/index.html"]) {
    const summary = root => fs.readFileSync(path.join(root, "_site", file), "utf8").split('<section class="backlog-progress"')[1].split('</section>')[0];
    assert.equal(summary(py), summary(js));
  }
});


test("Python and Node hierarchical nav and source metadata remain identical", t => {
  const py=temp(t),js=temp(t);init(py,"python");init(js);
  for (const root of [py,js]) {
    const config=YAML.parse(fs.readFileSync(path.join(root,"okf.yml"),"utf8"));
    config.layers=["preferred","secondary"];config.layer_dirs={preferred:"z-team",secondary:"a-team"};
    put(root,"okf.yml",YAML.stringify(config));
    put(root,"docs/index.md","# Docs\n");
    put(root,"docs/z-team/deep/a #%.md",document());put(root,"docs/a-team/b.md",document());
  }
  ok(run(py,["render","--output","_site"],{runtime:"python"}));ok(run(js,["render","--output","_site"]));
  const read=root=>fs.readFileSync(path.join(root,"_site/z-team/deep/a #%.html"),"utf8");
  const nav=text=>text.split('<nav class="site-nav"')[1].split('</nav>')[0];
  const source=text=>text.split('<p class="source-meta">')[1].split('</p>')[0];
  assert.equal(nav(read(py)),nav(read(js)));assert.equal(source(read(py)),source(read(js)));
});

test("decision search uses only rendered records and keeps evidence and replacements on the page", t => {
  const root = temp(t);
  init(root);
  put(root, "docs/index.md", '---\nokf_version: "0.3"\n---\n# Docs\n');
  const record = (name, body, metadata = "") => put(root, `docs/api/${name}.md`,
    `---\ntype: Decision Record\ntitle: ${name}\n${metadata}---\n\n# 記録\n\n${body}\n`);
  record("old", "スラッグを変更。[根拠](./basis.md)", "status: deprecated\nsuperseded_by: ./new.md\n");
  record("new", "## 背景\n\n**同名**の項目がある。\n\n## 理由と境界\n\n- 移動時の `ID` を維持。\n\n" +
    "## 影響\n\n無関係な話。\n");
  record("missing", "## 理由\n\n[合意](./absent.md)を参照。 `\"><img>`", "status: deprecated\nsuperseded_by: ./absent.md\n");
  put(root, "docs/api/basis.md", document("", "## 背景\n\n別種の本文。\n"));
  put(root, ".local-okf/docs/backlog/B-0001.md", "---\ntype: Backlog Item\ntitle: 非公開タスク\n---\n非公開本文");
  const results = [];
  for (const runtime of ["node", "python"]) {
    const rendered = run(root, ["render", "--output", runtime], {runtime});
    ok(rendered);
    assert.match(rendered.stderr + rendered.stdout, /absent\.md/);
    const files = snapshot(root, runtime);
    assert.doesNotMatch(Object.values(files).join(""), /非公開タスク|非公開本文/);
    const nav = files[`${runtime}/index.html`].split('<nav class="site-nav"')[1].split("</nav>")[0];
    for (const term of ["スラッグ", "同名の項目", "移動時の ID", "合意を参照"]) assert.ok(nav.includes(term));
    assert.doesNotMatch(nav, /別種の本文|無関係な話|absent/);
    assert.match(nav, /&quot;&gt;&lt;img&gt;/);
    assert.match(nav, /href="api\/old\.html"[^>]*>old.*?deprecated/s);
    assert.match(files[`${runtime}/api/old.html`], /href="basis\.html">根拠/);
    assert.match(files[`${runtime}/api/old.html`], /後継文書 — <a href="new\.html"/);
    assert.match(files[`${runtime}/api/missing.html`], /後継文書 — \.\/absent\.md/);
    results.push(nav);
  }
  assert.equal(results[0], results[1]);
});

for (const runtime of ["node", "python"]) {
  test(`${runtime}: decision excerpts skip autolinks and keep the outer section`, t => {
    const root = temp(t);
    init(root);
    put(root, "docs/index.md", "# Docs\n");
    const url = "https://example.invalid/" + "x".repeat(180);
    const record = (name, body) => put(root, `docs/api/${name}.md`,
      `---\ntype: Decision Record\ntitle: ${name}\n---\n\n# 記録\n\n${body}\n`);
    record("links", `## 理由\n\n<${url}> [合意内容](${url})を保存。\n`);
    record("quote", "## 背景\n\n> ### 引用\n\n引用後の課題。\n\n- ### メモ\n\n箇条書き後の制約。\n\n## 影響\n\n節外の情報。");
    record("legacy", `> ## 補足\n\n<${url}>\n\n従来の事情。\n\n次の段落。\n`);
    ok(run(root, ["render"], {runtime}));
    const site = snapshot(root, "_site");
    const nav = site["_site/index.html"].split('<nav class="site-nav"')[1].split("</nav>")[0];
    assert.doesNotMatch(nav, /example\.invalid|節外の情報|次の段落/);
    for (const term of ["合意内容を保存", "引用後の課題", "箇条書き後の制約", "従来の事情"])
      assert.ok(nav.includes(term), term);
    assert.ok(site["_site/api/links.html"].includes(`href="${url}"`));
  });
}

test("default render output and explicit legacy layout agree across runtimes", (t) => {
  const root = temp(t);
  init(root);
  ok(run(root, ["index", "--write"]));
  for (const [args, output] of [[[], "_site"], [["--output", "docs"], "docs"]]) {
    ok(run(root, ["render", ...args], { runtime: "python" }));
    const golden = snapshot(root, output);
    ok(run(root, ["render", ...args]));
    assert.deepEqual(snapshot(root, output), golden);
    assert.equal(fs.existsSync(path.join(root, output, "index.html")), true);
  }
});

test("command help has Python/Node option and purpose parity without writes", (t) => {
  const root = temp(t);
  init(root);
  ok(run(root, ["index", "--write"]));
  ok(run(root, ["render"]));
  const capture = () => {
    const files = {};
    const visit = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === ".git") continue;
        const file = path.join(dir, entry.name);
        if (entry.isDirectory()) visit(file);
        else files[path.relative(root, file)] = fs.readFileSync(file).toString("base64");
      }
    };
    visit(root);
    return files;
  };
  const before = capture();
  const commands = [[], ["init"], ["index"], ["log"], ["lint"], ["stale"],
    ["affected"], ["mark-synced"], ["new"], ["new", "doc"], ["new", "backlog"], ["backlog"], ["backlog", "set"], ["backlog", "migrate"], ["status"], ["render"], ["sync"]];
  const flags = text => [...new Set(text.match(/--[a-z][a-z-]*/g))].sort();
  for (const command of commands) {
    const args = ["--config", path.join(root, "does-not-exist.yml"), ...command, "--help"];
    const py = ok(run(root, args, { runtime: "python" }));
    const js = ok(run(root, args));
    assert.deepEqual(flags(js), flags(py), command.join(" "));
    const purpose = py.split("\n\n")[1].trim();
    assert.ok(js.includes(purpose), command.join(" "));
    if (command.length) assert.match(js, /例:/);
    assert.deepEqual(capture(), before);
  }
});

test("both CLIs preserve YAML-sensitive layer names and directories", (t) => {
  for (const runtime of ["python", "node"]) {
    const root = temp(t);
    ok(run(root, ["init", "--layer", "on=src/**:appClient", "--layer", "0x1=lib/**:libCode"], {runtime}));
    const config = YAML.parse(fs.readFileSync(path.join(root, "okf.yml"), "utf8"), { version: "1.1" });
    assert.deepEqual(config.log.layers, ["on", "0x1"]);
    for (const [layer, dir] of [["on", "appClient"], ["0x1", "libCode"]]) {
      assert.equal(config.log.paths[layer], dir + "/log.md");
      const relative = ok(run(root, ["new", "doc", "--layer", layer, "--type", "Glossary", "--title", "Example"], {runtime})).trim();
      assert.equal(relative, "docs/" + dir + "/example.md");
      assert.match(fs.readFileSync(path.join(root, relative), "utf8"), new RegExp('^layer: "' + layer + '"$', "m"));
    }
  }
});

test("OKF 0.3 reads core YAML concepts and preserves the root index metadata", (t) => {
  for (const runtime of ["python", "node"]) {
    const root = temp(t);
    init(root, runtime);
    const config = path.join(root, "okf.yml");
    fs.writeFileSync(config, fs.readFileSync(config, "utf8")
      .replace(/^index:\n/m, 'index:\n  okf_version: "0.3"\n'));
    put(root, "docs/api/sample.md", "---\ntype: on\ntitle: yes\ndescription: 00:00\nx-extra: { nested: [false, off, 0o17] }\n---\n\n# Heading\n");
    put(root, "docs/api/readme.md", "# Plain Markdown\n");
    put(root, "docs/api/tool.md", "---\nx-tool: yes\n---\n\n# Tool configuration\n");
    put(root, "docs/api/.hidden.md", "---\ntype: Secret\n---\n# Dot path\n");
    put(root, "docs/api/_nested/note.md", "---\ntype: Note\n---\n# Note\n");
    ok(run(root, ["lint", "--strict"], {runtime}));
    ok(run(root, ["index", "--write"], {runtime}));
    const rootIndex = path.join(root, "docs/index.md");
    assert.match(fs.readFileSync(rootIndex, "utf8"), /okf_version: "0\.3"/);

    const header = '\uFEFF---\r\nokf_version: "0.3"\r\ntitle: yes\r\ndescription: Existing bundle\r\n' +
      'license: CC-BY-4.0\r\nx-team: {keep: [on, false]} # keep comment\r\n---\r\n\r\n# Handwritten heading\r\n\r\n';
    const tail = "\r\n\r\nAfter the marker.\n";
    fs.writeFileSync(rootIndex, header + "<!-- okf:auto:start -->\r\nOld\r\n<!-- okf:auto:end -->" + tail);
    ok(run(root, ["index", "--write"], {runtime}));
    const rebuilt = fs.readFileSync(rootIndex, "utf8");
    assert.ok(rebuilt.startsWith(header));
    assert.ok(rebuilt.endsWith(tail));
    ok(run(root, ["index", "--check"], {runtime}));
    ok(run(root, ["render"], {runtime}));
    const html = fs.readFileSync(path.join(root, "_site/api/sample.html"), "utf8");
    assert.match(html, /<title>yes — Test Site<\/title>/);
    assert.match(html, /OKF <span>v0\.3<\/span>/);
    assert.equal(fs.existsSync(path.join(root, "_site/api/readme.html")), false);
    assert.equal(fs.existsSync(path.join(root, "_site/api/.hidden.html")), false);
    assert.equal(fs.existsSync(path.join(root, "_site/api/_nested/note.html")), true);
    const project = run(root, ["lint", "--project"], {runtime});
    assert.equal(project.status, 1);
    assert.match(project.stdout, /warn L9|error L3/);
    put(root, "docs/api/duplicate.md", "---\ntype: Note\nx-meta: {again: 1, again: 2}\n---\n");
    assert.match(run(root, ["lint"], {runtime}).stdout, /duplicate\.md:1 error L1/);
  }
});

for (const runtime of ["python", "node"]) {
  const start = "<!-- okf:auto:start -->", end = "<!-- okf:auto:end -->";
  const header = (example) =>
    '\uFEFF---\r\nokf_version: "0.3"\nx-note: |\r\n  ---\n' +
    '  原文\rx-team: {keep: [on, false]} # comment\r\n' +
    `x-example: "${example}"\n---\r\n# 手書き\n`;
  const fixture = (t, config = "") => {
    const root = temp(t);
    git(root, "init", "-q");
    put(root, "okf.yml", "bundle_root: docs\nlog: {layers: []}\n" + config);
    put(root, "docs/api/index.md", "# API\n");
    put(root, "docs/log.md", "# History\n");
    return root;
  };

  const indented = `  ---\nokf_version: "0.2"\nx-note: |\n  text\n  ---\n  ${start}\n---\n# KEEP\n${end}\n`;
  const scalar = "x-note: |\n  first\n  ---\n  second\n";
  const v3 = 'okf_version: "0.3"\n';
  const example = `${start}KEEP${end}`;
  const duplicate = (fence, eol = "\n", bom = "", version = "0.2") =>
    bom + ["---", `okf_version: "${version}"`, fence, "# Intro", start, "old", end,
      "---", "# Example", start, "# KEEP", end, ""].join(eol);
  for (const [name, source, target = "docs/index.md"] of [
    ["space before horizontal rule", duplicate("--- ")],
    ["space on legacy closer", duplicate("... ", "\r")],
    ["tab on child closer", duplicate("...\t", "\r\n"), "docs/z/index.md"],
    ["BOM on closer", duplicate("---\uFEFF", "\r", "\uFEFF")],
    ["NEL on closer", duplicate("...\u0085")],
    ["wide space on closer", duplicate("---\u3000", "\r\n", "\uFEFF", "0.3")],
    ["BOM before closer", duplicate("\uFEFF---"), "docs/z/index.md"],
    ["indented ambiguous closer", duplicate("  ---")],
    ["v3 end followed by non-YAML", duplicate("...", "\n", "", "0.3")],
    ["indented root", indented],
    ["indented child", indented, "docs/z/index.md"],
    ["late version", `---\n${scalar}${v3}...\n# ${example}\n`],
    ["early version", `---\n${v3}${scalar}...\n# ${example}\n`],
    ["undeclared legacy closer", `---\ntitle: No version\n...\n# ${example}\n`],
    ["non-scalar version", `---\nokf_version: ["0.2"]\n...\n# ${example}\n`],
    ["BOM suffix", `---\uFEFF\nokf_version: "0.2"\nx-example: "${example}"\n---\n`],
    ["NEL suffix", `---\u0085\nokf_version: "0.2"\nx-example: "${example}"\n---\n`],
  ]) {
    test(`index boundary: refuse ${name} before writing any index (${runtime})`, (t) => {
      for (const args of [["index", "--write"], ["sync"]]) {
        const root = fixture(t);
        put(root, "docs/index.md", "---\nokf_version: \"0.2\"\n---\n# Root\n");
        put(root, "docs/new/note.md", "# No index here yet\n");
        put(root, target, source);
        const before = snapshot(root, "docs", null);
        const result = run(root, args, { runtime });
        assert.deepEqual(snapshot(root, "docs", null), before, args.join(" "));
        assert.equal(result.status, 1);
        assert.ok(result.stderr.includes(target + ":") && result.stderr.includes("frontmatter"));
      }
    });
  }

  const v2 = 'okf_version: "0.2"\n';
  for (const [name, pre] of [
    ["v3 explicit YAML end", `---\n${v3}...\n---\n# KEEP\n`],
    ["v3 end with comments", `\uFEFF---\r\n${scalar}${v3}...\r\n\n# ${example}\r---\n# KEEP\r\n`],
    ["v3 inline comment", `---\n${v3}... # end\n# ${example}\n---\n# KEEP\n`],
    ["v1 explicit end", '\uFEFF---\r\nokf_version: "0.1"\r\n...\r\n# KEEP\r\n'],
    ["v2 mixed CR", '---\nokf_version: "0.2"\r...\n# KEEP\n'],
    ["v2 final CR", `---\n${v2}---\n# KEEP\r`],
    ["v3 CR only", `---\n${v3}---\n# KEEP\n`.replaceAll("\n", "\r")],
  ]) {
    test(`index boundary: preserve ${name} through repeated writes (${runtime})`, (t) => {
      const root = fixture(t);
      const file = put(root, "docs/index.md", pre);
      ok(run(root, ["index", "--write"], { runtime }));
      const first = fs.readFileSync(file);
      assert.ok(first.toString().startsWith(pre));
      assert.ok(first.toString().slice(pre.length).includes(start));
      ok(run(root, ["index", "--check"], { runtime }));
      ok(run(root, ["index", "--write"], { runtime }));
      assert.deepEqual(fs.readFileSync(file), first);
      ok(run(root, ["sync"], { runtime }));
      assert.deepEqual(fs.readFileSync(file), first);
    });
  }

  test(`index boundary: lone CR at end of custom start marker (${runtime})`, (t) => {
    const open = "<!-- BEGIN -->\n", close = "<!-- END -->";
    const root = fixture(t, YAML.stringify({ index: { start_marker: open, end_marker: close } }));
    const pre = `---\n${v3}---\n<!-- BEGIN -->\r`, tail = close + "\n";
    const file = put(root, "docs/index.md", pre + "old\n" + tail);
    ok(run(root, ["index", "--write"], { runtime }));
    const first = fs.readFileSync(file);
    assert.equal(first.toString(), pre + "\r\n## ディレクトリ\r\n* [API](/api/index.md)\r\n" + tail);
    ok(run(root, ["index", "--check"], { runtime }));
    ok(run(root, ["index", "--write"], { runtime }));
    assert.deepEqual(fs.readFileSync(file), first);
  });

  test(`index boundary: explicit legacy terminator after a scalar (${runtime})`, (t) => {
    const root = fixture(t);
    const pre = `---\n${scalar}okf_version: "0.2"\n...\n# KEEP\n`;
    const file = put(root, "docs/index.md", pre);
    ok(run(root, ["index", "--write"], { runtime }));
    assert.ok(fs.readFileSync(file, "utf8").startsWith(pre + "\n" + start));
    ok(run(root, ["index", "--check"], { runtime }));
  });

  for (const version of ["0.2", "0.3"]) {
    test(`index boundary: multiline markers in CRLF ${version} (${runtime})`, (t) => {
      const open = "<!-- BEGIN\nTAG -->", close = "<!-- END\nTAG -->";
      const root = fixture(t, YAML.stringify({ index: { start_marker: open, end_marker: close } }));
      const pre = `---\r\nokf_version: "${version}"\r\n---\r\n# KEEP\r\n`;
      const file = put(root, "docs/index.md", pre);
      const block = "\r\n## ディレクトリ\r\n* [API](/api/index.md)\r\n";
      const crlf = (s) => s.replaceAll("\n", "\r\n");
      const expected = pre + "\r\n" + crlf(open) + block + crlf(close) + "\r\n";
      for (let i = 0; i < 3; i++) {
        ok(run(root, ["index", "--write"], { runtime }));
        assert.deepEqual(fs.readFileSync(file), Buffer.from(expected));
        ok(run(root, ["index", "--check"], { runtime }));
      }
      const tail = "\n手書き\r\n";
      fs.writeFileSync(file, pre + open + "\nold\n" + crlf(close) + tail);
      ok(run(root, ["sync"], { runtime }));
      assert.equal(fs.readFileSync(file, "utf8"), pre + open + block + crlf(close) + tail);
      ok(run(root, ["index", "--check"], { runtime }));
    });
  }

  for (const mode of ["YAML only", "YAML and body", "custom sync"]) {
    test(`index frontmatter: ${mode} (${runtime})`, (t) => {
      const custom = mode === "custom sync";
      const [open, close] = custom ? ["<!-- BEGIN -->", "<!-- END -->"] : [start, end];
      const root = fixture(t, custom ? `index:\n  start_marker: "${open}"\n  end_marker: "${close}"\n` : "");
      const pre = header(open + "KEEP" + close);
      const tail = mode === "YAML only" ? "\r\n" : "\n\r\n手書きの末尾";
      const old = mode === "YAML only" ? "" : open + "\nobsolete\n" + close + tail;
      const file = put(root, "docs/index.md", pre + old);
      ok(run(root, custom ? ["sync"] : ["index", "--write"], { runtime }));
      const expected = pre + (old ? "" : "\r\n\r\n") + open +
        "\r\n## ディレクトリ\r\n* [API](/api/index.md)\r\n" + close + tail;
      assert.equal(fs.readFileSync(file, "utf8"), expected);
      ok(run(root, ["index", "--write"], { runtime }));
      ok(run(root, ["index", "--check"], { runtime }));
      assert.deepEqual(fs.readFileSync(file), Buffer.from(expected));
    });
  }

  for (const [name, broken] of [
    ["start in YAML", header(start) + end],
    ["end in YAML", header(end) + start],
    ["unclosed", '---\nokf_version: "0.3"\nx-note: |\n  ---\n  ' + start + "KEEP" + end],
  ]) {
    test(`index frontmatter: reject ${name} before any index write (${runtime})`, (t) => {
      const root = fixture(t);
      put(root, "docs/index.md", broken);
      const before = snapshot(root, "docs", null);
      for (const args of [["index", "--write"], ["sync"]]) {
        const result = run(root, args, { runtime });
        assert.deepEqual(snapshot(root, "docs", null), before);
        assert.equal(result.status, 1);
        assert.match(result.stderr, /docs\/index\.md: .*(?:マーカー|frontmatter)/);
      }
    });
  }

  test(`index frontmatter: legacy, undeclared and unknown versions (${runtime})`, (t) => {
    const root = fixture(t);
    for (const version of ["0.2", null, "0.10", "future"]) {
      const field = version ? `okf_version: "${version}"\n` : "";
      const pre = `\uFEFF---\r\n${field}# ${start}KEEP${end}\r\n${version === "0.2" ? "..." : "---"}\n# Manual\r\n`;
      const file = put(root, "docs/index.md", pre);
      ok(run(root, ["index", "--write"], { runtime }));
      assert.ok(fs.readFileSync(file, "utf8").startsWith(pre + "\r\n" + start));
      ok(run(root, ["index", "--check"], { runtime }));
    }
  });

  test(`index frontmatter: closing line at EOF and reserved files (${runtime})`, (t) => {
    const root = fixture(t);
    const pre = `---\nokf_version: "0.3"\nx-example: "${start}KEEP${end}"\n---`;
    const file = put(root, "docs/index.md", pre);
    const child = put(root, "docs/api/index.md", pre + "\n# API\n");
    const log = put(root, "docs/log.md", `# History\n${start}KEEP${end}\n`);
    const originalLog = fs.readFileSync(log);
    ok(run(root, ["index", "--write"], { runtime }));
    assert.ok(fs.readFileSync(file, "utf8").startsWith(pre + "\n\n" + start));
    assert.ok(fs.readFileSync(child, "utf8").startsWith(pre + "\n# API\n\n" + start));
    assert.deepEqual(fs.readFileSync(log), originalLog);
    assert.match(run(root, ["lint", "--project"], { runtime }).stdout, /api\/index\.md.*error L7/);
  });

  test(`index frontmatter: unsafe child prevents parent update (${runtime})`, (t) => {
    const root = fixture(t);
    put(root, "docs/index.md", '---\nokf_version: "0.3"\n---\n# Root\n');
    put(root, "docs/api/index.md", `---\nx-note: "${start}KEEP${end}"\n`);
    const before = snapshot(root, "docs", null);
    const result = run(root, ["index", "--write"], { runtime });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /docs\/api\/index\.md: .*frontmatter/);
    assert.deepEqual(snapshot(root, "docs", null), before);
  });
}

for (const runtime of ["python", "node"]) {
  const fixture = (t) => {
    const root = temp(t);
    put(root, "okf.yml", "bundle_root: docs\nsite_name: Example\n");
    return root;
  };
  const html = (root, file = "index") => fs.readFileSync(path.join(root, "_site", file + ".html"), "utf8");
  const render = (root, fm, body = "# Guide\n") => {
    const source = `---\n${YAML.stringify(fm)}---\n${body}`;
    const file = put(root, "docs/index.md", source);
    ok(run(root, ["render"], { runtime }));
    assert.equal(fs.readFileSync(file, "utf8"), source);
    return html(root);
  };
  const summary = (page) => page.match(/<section class="bundle-summary"[^>]*>(.*?)<\/section>/s)?.[1] ?? null;

  test(`bundle summary: only the modern root index (${runtime})`, (t) => {
    const root = fixture(t);
    const fm = { title: "Atlas", description: "Field notes", license: "CC BY 4.0" };
    for (const file of ["child/index", "note", "log"])
      put(root, "docs/" + file + ".md", "---\ntype: Reference\n" + YAML.stringify(fm) + "---\n# Example\n");
    for (const version of ["0.2", null, "0.3", "0.10", "future"]) {
      const page = render(root, version ? { okf_version: version, ...fm } : fm);
      assert.ok(page.includes(`OKF <span>v${version ?? "0.2"}</span>`));
      if (!version || version === "0.2") assert.equal(summary(page), null);
      else {
        for (const text of Object.values(fm)) assert.ok(summary(page)?.includes(text), text);
        assert.ok(page.indexOf('class="bundle-summary"') < page.indexOf('class="backlog-progress"'));
        assert.equal(page.match(/<h1\b/g)?.length, 1);
      }
      for (const file of ["child/index", "note", "log"]) assert.equal(summary(html(root, file)), null);
    }
  });

  test(`bundle summary: optional strings and matching H1 (${runtime})`, (t) => {
    const root = fixture(t);
    const display = (fm, body) => summary(render(root, { okf_version: "0.3", ...fm }, body));
    for (const fm of [{}, { title: " ", description: "", license: "　" },
      { title: "\uFEFF", description: "\u0085", license: null },
      { title: 123, description: false, license: ["MIT"] },
      { title: ["A"], description: { name: "B" }, license: null }, { title: "Guide" }])
      assert.equal(display(fm), null);
    assert.equal(display({ title: "Guide" }, "**Guide**\n=======\n"), null);
    assert.match(display({ title: "Atlas" }, "No heading\n"), />Atlas</);
    assert.match(display({ description: "Overview" }), />Overview</);
    assert.doesNotMatch(display({ license: "MIT" }), /Guide/);
    const duplicate = display({ title: " Guide ", license: "MIT" });
    assert.match(duplicate, /MIT/);
    assert.doesNotMatch(duplicate, /Guide/);
    const long = "Long".repeat(250);
    assert.ok(display({ title: long, description: false, license: ["MIT"] }).includes(long));
  });

  test(`bundle summary: escaped text, no link or file resolution (${runtime})`, (t) => {
    const root = fixture(t);
    put(root, "LICENSE", "Do not read this file");
    const page = render(root, {
      okf_version: "0.3", title: '<img src=x onerror="alert(1)">', description: "</section><script>'&</script>",
      license: "LICENSE [link](https://example.org) <b>MIT</b>", "x-extra": "Hidden",
    });
    const text = summary(page);
    assert.ok(text?.includes("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;"));
    assert.ok(text.includes("&lt;/section&gt;&lt;script&gt;&#x27;&amp;&lt;/script&gt;"));
    assert.ok(text.includes("LICENSE [link](https://example.org) &lt;b&gt;MIT&lt;/b&gt;"));
    assert.doesNotMatch(text, /Hidden|Do not read|<a |<img|<script/);
    assert.match(ok(run(root, ["render"], { runtime })), /書き込み 0 件/);
  });
}

for (const runtime of ["python", "node"]) {
  const fixture = (t, version = "0.3") => {
    const root = temp(t);
    git(root, "init", "-q");
    put(root, "okf.yml", "bundle_root: docs\nlog: {layers: []}\n");
    put(root, "docs/index.md", version ? `---\nokf_version: "${version}"\n---\n# Docs\n` : "# Docs\n");
    const add = (name, successor, fields = {}, body = "History") => {
      const fm = { type: "Reference", title: name, description: "API history", tags: ["api"],
        status: "deprecated", layer: "shared", generated: { by: "process:docs", at: "2026-01-01T00:00:00Z" },
        superseded_by: successor, ...fields };
      put(root, "docs/" + name + ".md", "---\n" + YAML.stringify(fm) + `---\n# ${name}\n\n${body}\n`);
    };
    const read = (name) => fs.readFileSync(path.join(root, "_site", name + ".html"), "utf8");
    const notice = (name) => read(name).match(/<aside class="replacement-notice".*?<\/aside>/s)?.[0] ?? "";
    const render = () => {
      const before = snapshot(root, "docs", null);
      assert.match(ok(run(root, ["render"], { runtime })), /warn 0 件/);
      assert.deepEqual(snapshot(root, "docs", null), before);
    };
    return { root, add, read, notice, render };
  };

  test(`successor notice: resolved cycles and incoming paths (${runtime})`, (t) => {
    const { add, read, notice, render } = fixture(t);
    add("a", "b.md#new");
    add("b", "/a%2Emd?rev=1#old");
    add("sub/entry", "../a.md");
    add("z", "sub/entry.md");
    add("three", "four.md");
    add("four", "five.md");
    add("five", "three.md");
    add("self", "./self.md#history");
    add("incoming", "self.md");
    render();
    for (const name of ["a", "b", "sub/entry", "z", "three", "four", "five", "incoming"])
      assert.match(notice(name), /循環/, name);
    assert.match(notice("self"), /この文書自身/);
    assert.match(read("self"), /後継文書 — <a href="self.html#history">/);
    assert.match(read("b"), /後継文書 — <a href="a.html\?rev=1#old">/);
    assert.match(read("a"), /status-deprecated.*deprecated/);
    assert.match(read("a"), /<p>History<\/p>/);
    assert.doesNotMatch(read("a"), /http-equiv="refresh"/i);
  });

  test(`successor notice: unresolved targets stay escaped and unlinked (${runtime})`, (t) => {
    const { root, add, read, notice, render } = fixture(t);
    put(root, "docs/plain.md", "# No type\n");
    put(root, "outside.md", "# Outside\n");
    add("log", "missing.md");
    add("sub/index", "missing.md");
    const refs = ["missing.md", "plain.md", "log.md", "/index.md", "sub/index.md", "../outside.md",
      "%2e%2e/outside.md", "sub%2Fpage.md", "https://example.invalid/doc", "//example.invalid/doc",
      "urn:example:id", "#fragment", "javascript:alert(1)", "<img src=x>" + "x".repeat(1000)];
    refs.forEach((ref, i) => add("bad" + i, ref));
    render();
    for (const name of ["index", "log", "sub/index"]) assert.equal(notice(name), "");
    refs.forEach((ref, i) => {
      assert.match(notice("bad" + i), /確認できません/, ref);
      assert.doesNotMatch(read("bad" + i), /後継文書 — <a |<img src=x>/);
    });
    assert.ok(read("bad" + (refs.length - 1)).includes("&lt;img src=x&gt;"));
  });

  test(`successor notice: ignore unrelated edges and optional fields (${runtime})`, (t) => {
    const { add, read, notice, render } = fixture(t);
    add("one", "two.md?lang=ja&v=1#new");
    add("two", "three.md", { resource: "one.md", related: ["one.md"] }, "[History](one.md)");
    add("three", "one.md", { status: "stable" });
    add("none", undefined);
    add("empty", "");
    add("sub/no-retry", "three.md");
    render();
    for (const name of ["one", "two", "three", "none", "empty"]) assert.equal(notice(name), "");
    assert.match(notice("sub/no-retry"), /確認できません/);
    assert.ok(read("one").includes('後継文書 — <a href="two.html?lang=ja&amp;v=1#new">'));
    assert.match(read("two"), /後継文書 — <a href="three.html">/);
    assert.doesNotMatch(read("three"), /後継文書 — /);
  });

  test(`successor notice: only string statuses participate in cycles (${runtime})`, (t) => {
    for (const version of ["0.3", "0.2", null]) {
      const { root, add, read, notice, render } = fixture(t, version);
      const modern = version === "0.3";
      add("a", "b.md", { type: "Note" });
      add("b", "a.md", { type: "Note", status: ["deprecated"] });
      if (modern) ok(run(root, ["lint"], { runtime }));
      render();
      assert.equal(notice("a"), "");
      assert.equal(notice("b"), "");
      assert.equal(read("a").includes('後継文書 — <a href="b.html">'), modern);
      // Preserve the existing Node-only coercion for badges and links.
      assert.equal(read("b").includes('後継文書 — <a href="a.html">'), modern && runtime === "node");
      assert.equal(read("b").includes('class="badge status-deprecated"'), modern && runtime === "node");
      assert.match(read("b"), /<p>History<\/p>/);

      add("b", "a.md", { type: "Note", status: "deprecated" });
      render();
      for (const name of ["a", "b"]) assert.equal(notice(name).includes("循環"), modern);
      assert.equal(read("b").includes('後継文書 — <a href="a.html">'), modern);
    }
  });

  test(`successor notice: non-string statuses never trigger unresolved notices (${runtime})`, (t) => {
    const { add, notice, render } = fixture(t);
    const values = [null, { name: "deprecated" }, [], ["deprecated"], [["deprecated"]], 1, true];
    values.forEach((status, i) => add("bad" + i, "missing.md", { status }));
    render();
    values.forEach((_, i) => assert.equal(notice("bad" + i), ""));
  });

  test(`successor notice: legacy path fallback without a notice (${runtime})`, (t) => {
    for (const version of ["0.2", null]) {
      const { add, notice, read, render } = fixture(t, version);
      add("sub/old", "target.md");
      add("target", "sub/old.md");
      render();
      assert.match(read("target"), /href="sub\/old.html">sub\/old<\/a>/);
      assert.equal(notice("target") + notice("sub/old"), "");
      assert.doesNotMatch(read("sub/old"), /後継文書 — /);
    }
  });

  test(`successor notice: check preserves warning and exit contracts (${runtime})`, (t) => {
    const { root, add } = fixture(t);
    add("old", "new.md");
    add("new", "old.md");
    add("self", "self.md");
    add("missing", "unknown.md");
    ok(run(root, ["index", "--write"], { runtime }));
    assert.match(ok(run(root, ["check"], { runtime })), /HTML 検証: .*warn 0 件/);
    add("missing", "unknown.md", {}, "[Broken](broken.md)");
    const broken = run(root, ["check"], { runtime });
    assert.equal(broken.status, 1);
    assert.match(broken.stdout, /HTML 検証: .*warn 1 件/);
    assert.equal(fs.existsSync(path.join(root, "_site")), false);
  });
}

test("OKF resolves path fields, preserves broken links and limits the legacy retry", (t) => {
  for (const runtime of ["python", "node"]) {
    const root = temp(t);
    init(root, runtime);
    const declared = (version) => put(root, "docs/index.md", '---\nokf_version: "' + version + '"\n---\n# Bundle\n');
    const concept = (file, title, metadata = "", text = "") =>
      put(root, file, "---\ntype: Reference\ntitle: " + title + "\n" + metadata + "---\n\n" + text);
    concept("docs/root-only.md", "Legacy root target");
    concept("docs/target one.md", "Encoded target");
    concept("docs/duplicate.md", "Root duplicate");
    concept("docs/api/duplicate.md", "Local duplicate");
    concept("docs/api/computation.md", "Computation target");
    concept("docs/api/executor.md", "Executor target");
    concept("docs/api/attester.md", "Attester target");
    concept("docs/api/replacement.md", "Replacement",
      "status: deprecated\nsuperseded_by: ./origin.md\n");
    put(root, "docs/logo.img", "content");
    put(root, "outside.md", "Must never render.");
    concept("docs/api/origin.md", "Origin concept",
      'status: deprecated\ntags: "one,tag"\nresource: duplicate.md\nsources: {resource: root-only.md}\n' +
      'computation: ./computation.md\nexecutor: {resource: ./executor.md}\nattester: {resource: ./attester.md}\n' +
      'superseded_by: ./replacement.md#new\n',
      "# Origin\n\n[encoded](/target%20one%2Emd?x=1#heading) [broken](root-only.md) " +
      "[outside](../../outside.md)\n\n![asset](/logo.img#image)\n\n" +
      "| A | B |\n|---|---|\n| 1 | 2 |\n\nSource.[^origin]\n\n[^origin]: Source note.\n");
    const html = (file) => fs.readFileSync(path.join(root, "_site", file), "utf8");
    const backlinks = (file) => html(file).match(/<aside class="backlinks">.*?<\/aside>/s)?.[0] ?? "";
    for (const version of ["0.2", "0.3", "0.10", null]) {
      if (version === null) fs.rmSync(path.join(root, "docs/index.md"));
      else declared(version);
      ok(run(root, ["render"], {runtime}));
      const legacy = version === "0.2" || version === null;
      assert.equal(backlinks("root-only.html").includes('href="api/origin.html">Origin concept'), legacy);
      assert.match(html("api/origin.html"), /href="root-only\.md"/);
      assert.doesNotMatch(backlinks("duplicate.html"), /href="api\/origin\.html">Origin concept/);
      for (const target of ["duplicate", "computation", "executor", "attester"]) {
        assert.match(backlinks("api/" + target + ".html"), /href="origin\.html">Origin concept/);
      }
      if (!legacy) {
        const page = html("api/origin.html");
        assert.match(page, /href="\.\.\/target%20one\.html\?x=1#heading"/);
        assert.match(page, /src="\.\.\/\.\.\/docs\/logo\.img#image"/);
        assert.match(page, /href="\.\.\/\.\.\/outside\.md"/);
        assert.match(page, /後継文書 — <a href="replacement\.html#new"/);
        assert.match(page, /data-search="[^"]*one,tag"/);
        assert.match(page, /footnote-ref/);
        assert.match(page, /<table>/);
        assert.match(html("api/replacement.html"), /後継文書 — <a href="origin\.html"/);
        assert.equal(fs.existsSync(path.join(root, "_site/outside.html")), false);
      }
    }
    declared("0.3");
    concept("docs/api/broken-replacement.md", "Broken replacement", "status: deprecated\nsuperseded_by: ./missing.md\n");
    ok(run(root, ["render"], {runtime}));
    assert.match(html("api/broken-replacement.html"), /後継文書 — \.\/missing\.md/);
  }
});

test("trust filter: navigation reuses current badges for concepts only in both CLIs", (t) => {
  const root = temp(t);
  put(root, "okf.yml", "bundle_root: docs\nlog: {layers: []}\n");
  const at = "2026-01-01T00:00:00.000000002Z";
  const old = { by: "human:prior", at: "2026-01-01T00:00:00.000000001Z" };
  const equal = { by: "human:today", at };
  const generated = { by: "process:write", at };
  const examples = [
    ["old", "unverified", { generated, verified: old }],
    ["team", "machine-confirmed", { generated, verified: [old, { by: "team:api", at }] }],
    ["equal", "human-reviewed", { generated, verified: equal, stale_after: "2000-01-01" }],
    ["no-generation", "human-reviewed", { verified: equal }],
    ["missing", "unverified", {}],
    ["bad-date", "unverified", { generated, verified: { by: "human:first", at: "2026-02-30T12:00:00Z" } }],
    ["bad-generation", "unverified", { generated: { by: "process:write", at: "unknown" }, verified: equal }],
  ];
  for (const [name, , fields] of examples)
    put(root, "docs/api/" + name + ".md", "---\n" + YAML.stringify({ type: "Note", title: name, ...fields }) + "---\n# " + name + "\n");
  for (const reserved of ["log", "api/log", "api/index"])
    put(root, "docs/" + reserved + ".md", "---\ntype: Note\n---\n# Reserved\n");
  put(root, "docs/plain.md", "# No type\n");
  for (const version of ["0.3", "0.10", "future", "0.2", null]) {
    const modern = version !== "0.2" && version !== null;
    put(root, "docs/index.md", (version ? `---\nokf_version: "${version}"\n---\n` : "") + "# Guide\n\n[Old](api/old.md)\n\n## Trust Filter\n");
    const before = snapshot(root, "docs", null);
    const navs = [];
    for (const runtime of ["python", "node"]) {
      assert.match(ok(run(root, ["render"], { runtime })), /warn 0 件/);
      assert.deepEqual(snapshot(root, "docs", null), before);
      const read = (name) => fs.readFileSync(path.join(root, "_site", name + ".html"), "utf8");
      const nav = read("index").split('<nav class="site-nav"')[1].split("</nav>")[0];
      navs.push(nav);
      assert.equal(read("index").match(/id="trust-filter"/g)?.length, 1);
      assert.match(read("index"), /<h2 id="trust-filter">/);
      assert.ok(nav.includes('href="api/index.html"') && nav.includes('href="log.html"'));
      assert.match(read("index"), /<a href="api\/old.html">Old<\/a>/);
      assert.equal(nav.match(/data-trust=/g)?.length ?? 0, modern ? examples.length : 0);
      if (!modern) {
        assert.doesNotMatch(nav, /nav-trust/);
        assert.match(read("api/team"), /badge human-reviewed/);
        continue;
      }
      assert.doesNotMatch(nav, /human:|team:api|process:write|2026-01|plain\.html/);
      for (const [name, tier] of examples) {
        const page = read("api/" + name);
        const badge = page.match(/<span class="badge (human-reviewed|machine-confirmed|unverified)">([^<]+)<\/span>/);
        assert.equal(badge[1], tier, name);
        const item = nav.split("</li>").find(item => item.includes(`href="api/${name}.html"`));
        assert.ok(item.includes(`data-trust="${tier}"`), name);
        assert.ok(item.includes(`<span class="nav-trust">${badge[2]}</span>`), name);
      }
    }
    assert.equal(navs[0], navs[1]);
  }
});

test("OKF 0.3 evaluates current trust and RFC 3339 freshness in both CLIs and HTML", (t) => {
  const now = Date.now();
  const future = new Date(now + 10 * 60 * 1000).toISOString();
  const past = new Date(now - 10 * 60 * 1000).toISOString();
  const observed = [];
  for (const runtime of ["python", "node"]) {
    const root = temp(t);
    init(root, runtime);
    put(root, "docs/index.md", '---\nokf_version: "0.3"\n---\n# OKF\n');
    const concept = (name, meta) => put(root, "docs/api/" + name + ".md",
      "---\ntype: Example\n" + meta + "\n---\n\n# " + name + "\n");
    const gen = 'generated: {by: process:write, at: "2026-06-20T12:00:00.000000002Z"}\n';
    concept("team", gen + 'verified:\n  - {by: human:prior, at: "2026-06-20T12:00:00.000000001Z"}\n' +
      '  - {by: team:science, at: "2026-06-20T21:00:00.000000002+09:00"}\n' +
      'sources: {resource: all study records, author: group:science, last_modified: "2026-01-01"}\n' +
      'stale_after: "' + future + '"');
    concept("equal", gen + 'verified: {by: human:equal, at: "2026-06-20T12:00:00.000000002Z"}\n' +
      'stale_after: "' + past + '"');
    concept("no-generated", 'generated: []\nverified: {by: human:other, at: !!timestamp 2026-06-20T12:00:00Z}\n' +
      'stale_after: 2000-06-01');
    concept("only-old", gen + 'verified: {by: human:prior, at: "2026-06-20T12:00:00.000000001Z"}\n' +
      'stale_after: []\nsources: ""');
    concept("bad", 'verified: {by: human:missing}\nstale_after: "2026-12-01T10:00:00"');
    concept("bad-date", 'stale_after: "2026-02-30"');
    const lint = run(root, ["lint"], {runtime});
    assert.equal(lint.status, 0, lint.stderr);
    assert.match(lint.stdout, /bad\.md:3 warn L6/);
    assert.match(lint.stdout, /bad-date\.md:3 warn L14/);
    assert.doesNotMatch(lint.stdout, /(?:team|equal|only-old|no-generated)\.md:/);
    const stale = JSON.parse(ok(run(root, ["stale", "--format", "json"], {runtime})));
    const kinds = (name) => stale.filter((item) => item.path === "docs/api/" + name + ".md").map((item) => item.kind);
    assert.deepEqual(kinds("team"), []);
    assert.deepEqual(kinds("equal"), ["expired"]);
    assert.deepEqual(kinds("no-generated"), ["expired"]);
    assert.deepEqual(kinds("only-old"), ["unverified"]);
    assert.deepEqual(kinds("bad"), ["malformed-stale-after", "unverified"]);
    observed.push([lint.stdout, stale]);
    ok(run(root, ["render"], {runtime}));
    const html = (name) => fs.readFileSync(path.join(root, "_site/api/" + name + ".html"), "utf8");
    assert.match(html("team"), /badge machine-confirmed/);
    assert.match(html("equal"), /badge human-reviewed.*badge stale/);
    assert.match(html("no-generated"), /badge human-reviewed.*badge stale/);
    assert.match(html("only-old"), /badge unverified/);
    assert.match(html("bad"), /badge unverified.*badge malformed/);
  }
  assert.deepEqual(observed[0], observed[1]);
});

test("warning baselines detect replacements, extra occurrences and lint errors", (t) => {
  const root = temp(t);
  init(root);
  const writeDocument = (pattern) => put(root, "docs/api/example.md", document().replace("src/**", pattern));
  writeDocument("old/**");
  put(root, "docs/api/log.md", "# Log\n\n## 2026-01-02\n\n## 2026-01-02\n");
  ok(run(root, ["index", "--write"]));
  for (const [command, runtime] of [["lint", "node"], ["stale", "python"]]) {
    ok(run(root, [command, "--write-baseline", `${command}.json`], { runtime }));
  }
  const lint = ["lint", "--baseline", "lint.json"];
  const stale = ["stale", "--baseline", "stale.json", "--format", "json"];
  const originalLint = fs.readFileSync(path.join(root, "lint.json"), "utf8");

  // Moving a repeated heading doesn't change its warning identity.
  put(root, "docs/api/log.md", "# Log\n\nCommentary.\n\n## 2026-01-02\n\n## 2026-01-02\n");
  for (const runtime of ["node", "python"]) {
    assert.match(ok(run(root, lint, { runtime })), /warn 0 件/);
    const report = JSON.parse(ok(run(root, stale, { runtime })));
    assert.ok(report.some((item) => item.kind === "unverified"));
    assert.ok(report.every((item) => item.level === "info"));
    for (const invalid of ["missing.json", "stale.json"]) {
      const result = run(root, ["lint", "--baseline", invalid], { runtime });
      assert.equal(result.status, 1);
      assert.match(result.stderr, /警告ベースライン/);
    }
    put(root, "invalid.json", '{"version":1,"scope":"lint-0.2","warnings":[["bad"]]}');
    const malformed = run(root, ["lint", "--baseline", "invalid.json"], { runtime });
    assert.equal(malformed.status, 1);
    assert.match(malformed.stderr, /警告 ID/);
  }

  writeDocument("new/**");
  for (const runtime of ["node", "python"]) {
    const lintResult = run(root, lint, { runtime });
    assert.equal(lintResult.status, 1);
    assert.match(lintResult.stdout, /new\/\*\*/);
    assert.doesNotMatch(lintResult.stdout, /old\/\*\*|重複しています/);
    const staleResult = run(root, stale, { runtime });
    assert.equal(staleResult.status, 1);
    const warnings = JSON.parse(staleResult.stdout).filter((item) => item.level === "warn");
    assert.equal(warnings.length, 1);
    assert.match(warnings[0].message, /new\/\*\*/);
  }

  writeDocument("old/**");
  put(root, "docs/api/log.md", "# Log\n\n## 2026-01-02\n\n## 2026-01-02\n\n## 2026-01-02\n");
  for (const runtime of ["node", "python"]) {
    const result = run(root, lint, { runtime });
    assert.equal(result.status, 1);
    assert.equal(result.stdout.match(/重複しています/g)?.length, 1);
    assert.match(ok(run(root, ["lint"], { runtime })), /warn 3 件/);
  }

  put(root, "docs/api/broken.md", "# No frontmatter\n");
  for (const runtime of ["node", "python"]) {
    for (const flag of ["--baseline", "--write-baseline"]) {
      const result = run(root, ["lint", flag, "lint.json"], { runtime });
      assert.equal(result.status, 1);
      assert.match(result.stdout, /broken\.md:1 error L1/);
      assert.equal(fs.readFileSync(path.join(root, "lint.json"), "utf8"), originalLint);
    }
    const invalid = run(root, ["lint", "--baseline", "missing.json"], { runtime });
    assert.equal(invalid.status, 1);
    assert.match(invalid.stdout, /broken\.md:1 error L1/);
    assert.match(invalid.stderr, /警告ベースライン/);
  }
});

test("scaffold suppression follows original guide content across runtimes", (t) => {
  for (const initializer of ["node", "python"]) {
    const root = temp(t);
    git(root, "init", "-q");
    ok(run(root, ["init", "--bundle-root", "knowledge", "--runner", "npm run okf --"], { runtime: initializer }));
    const guides = ["knowledge/AGENTS.md", "knowledge/CONVENTIONS.md"];
    const stale = (runtime) => JSON.parse(ok(run(root, ["stale", "--format", "json"], { runtime })))
      .filter((item) => item.kind === "unverified").map((item) => item.path);
    const config = path.join(root, "okf.yml");
    const ag = fs.readFileSync(path.join(root, guides[0]), "utf8");
    const conventions = fs.readFileSync(path.join(root, guides[1]), "utf8");
    for (const runtime of ["node", "python"]) assert.deepEqual(stale(runtime), guides);

    fs.writeFileSync(config, fs.readFileSync(config, "utf8")
      .replace("suppress_scaffold_unverified: false", "suppress_scaffold_unverified: true"));
    put(root, guides[1], "\uFEFF" + conventions.replaceAll("\n", "\r\n"));
    for (const runtime of ["node", "python"]) assert.deepEqual(stale(runtime), []);

    put(root, "knowledge/project/AGENTS.md", ag);
    put(root, guides[0], ag + "\nUser edit.\n");
    for (const runtime of ["node", "python"]) {
      assert.deepEqual(stale(runtime), [guides[0], "knowledge/project/AGENTS.md"]);
      const result = run(root, ["sync"], { runtime });
      assert.match(result.stdout, /knowledge\/AGENTS\.md info unverified/);
      assert.doesNotMatch(result.stdout, /knowledge\/CONVENTIONS\.md info unverified/);
    }
    assert.equal(fs.readFileSync(path.join(root, guides[0]), "utf8"), ag + "\nUser edit.\n");
  }
});

test("backlog set records the local completion date and preserves a recorded date", (t) => {
  for (const runtime of ["node", "python"]) {
    const root = temp(t);
    const options = { runtime };
    put(root, "okf.yml", "bundle_root: docs\nbacklog:\n  dir: work\n  prefix: T\n");
    const item = "docs/work/T-0001-follow-up.md";
    const original = "\uFEFF---\r\ntype: Backlog Item\r\nstate: todo # progress\r\n" +
      "title: Follow-up\r\nnotes: |\r\n  ---\r\n  state: nested\r\n\r\n---\r\n# 本文\r\n";
    put(root, item, original);
    const itemPath = path.join(root, item);
    if (process.platform !== "win32") fs.chmodSync(itemPath, 0o664);
    const readItem = () => fs.readFileSync(itemPath, "utf8");
    const args = ["backlog", "set", "T-0001", "--state", "done"];
    const localDate = () => new Date().toLocaleDateString("sv-SE");
    const before = localDate();
    ok(run(root, args, options));
    const updated = readItem();
    if (process.platform !== "win32") assert.equal(fs.statSync(itemPath).mode & 0o777, 0o664);
    const date = updated.match(/^done_at: ["']?(\d{4}-\d{2}-\d{2})/m)?.[1];
    assert.ok([before, localDate()].includes(date), updated);
    assert.equal(updated.replace(/^done_at: [^\r\n]+\r\n/m, "").replace("state: done", "state: todo"), original);

    const recorded = updated.replace(date, "2024-02-29");
    put(root, item, recorded);
    ok(run(root, ["backlog", "set", "--", ...args.slice(2)], options));
    assert.equal(readItem(), recorded);
  }
});

test("backlog set repairs an invalid completion date and removes it when reopening", (t) => {
  for (const runtime of ["node", "python"]) {
    const root = temp(t);
    const options = { runtime };
    put(root, "okf.yml", "bundle_root: docs\nbacklog:\n  states: [todo, review, done]\n");
    const filename = "docs/backlog/B-0010.md";
    put(root, filename, "---\ntype: Backlog Item\nstate: done\ndone_at: 2024-02-30\n# keep\n---\n");
    const readItem = () => fs.readFileSync(path.join(root, filename), "utf8");
    ok(run(root, ["backlog", "set", "B-0010", "--state", "done"], options));
    assert.match(readItem(), /^done_at: \d{4}-\d{2}-\d{2}$/m);
    assert.doesNotMatch(readItem(), /2024-02-30/);
    ok(run(root, ["backlog", "set", "B-0010", "--state", "review"], options));
    assert.equal(readItem(), "---\ntype: Backlog Item\nstate: review\n# keep\n---\n");
  }
});

test("backlog set refuses ambiguous IDs and invalid targets without writing", (t) => {
  for (const runtime of ["node", "python"]) {
    const root = temp(t);
    put(root, "okf.yml", "bundle_root: docs\n");
    const initial = "---\ntype: Backlog Item\nstate: todo\n---\n";
    put(root, "docs/backlog/B-0001.md", initial);
    put(root, "docs/backlog/B-0001-duplicate.md", initial);
    put(root, "docs/backlog/B-0002.md", initial.replace("Backlog Item", "Reference"));
    put(root, "docs/backlog/B-0003.md", "---\ntype: Backlog Item\ntags: [\n---\n");
    put(root, "docs/backlog/B-0004.md", initial);
    put(root, "docs/backlog/B-0006.md", initial.replace("state: todo", "state: doing\nstate: todo"));
    put(root, "docs/backlog/B-0007.md", initial.replace("state: todo", "state: todo\nfoo: one\nfoo: two"));
    const original = snapshot(root, "docs");
    const invalid = [
      ["B-0001", "done", /重複/],
      ["B-0002", "done", /Backlog Item/],
      ["B-0003", "done", /frontmatter|YAML/],
      ["B-0004", "unknown", /状態語彙/],
      ["B-0005", "done", /見つかりません/],
      ["../B-0004", "done", /不正/],
      ["B-0006", "todo", /重複|unique|YAML/],
      ["B-0007", "todo", /重複|unique|YAML/],
    ];
    for (const [id, state, message] of invalid) {
      const result = run(root, ["backlog", "set", id, "--state", state, "--index"], { runtime });
      assert.equal(result.status, 1, result.stderr);
      assert.match(result.stderr, message);
      assert.deepEqual(snapshot(root, "docs"), original);
    }
  }
});

test("backlog set runs optional indexing even on retry and reports partial failure", (t) => {
  const finalIndexes = [];
  for (const runtime of ["node", "python"]) {
    const root = temp(t);
    const options = { runtime };
    put(root, "okf.yml", "bundle_root: docs\n");
    const item = "docs/backlog/B-0001-example.md";
    put(root, item, "---\ntype: Backlog Item\ntitle: Example\nstate: todo\n---\n");
    const index = "docs/backlog/index.md";
    const malformed = "# Work\n\n<!-- okf:auto:start -->\n";
    put(root, index, malformed);
    const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
    const args = ["backlog", "set", "B-0001", "--state"];
    ok(run(root, [...args, "doing"], options));
    assert.equal(read(index), malformed);

    const failed = run(root, [...args, "done", "--index"], options);
    assert.equal(failed.status, 1, failed.stderr);
    assert.match(failed.stderr, /保存済み.*okf index --write/);
    const done = read(item);
    assert.match(done, /^state: done$/m);
    assert.equal(read(index), malformed);

    put(root, index, "# Work\n");
    ok(run(root, [...args, "done", "--index"], options));
    assert.equal(read(item), done);
    assert.match(read(index), /Example/);
    ok(run(root, ["index", "--check"], options));
    finalIndexes.push(read(index));
  }
  assert.equal(finalIndexes[0], finalIndexes[1]);
});

test("backlog set preserves flow frontmatter in an OKF 0.3 bundle", (t) => {
  for (const runtime of ["node", "python"]) {
    const root = temp(t);
    const options = { runtime };
    put(root, "okf.yml", "bundle_root: docs\nindex:\n  okf_version: '0.3'\nbacklog:\n  states: [todo, done, 'qa,review']\n");
    put(root, "docs/index.md", "---\nokf_version: '0.3'\n---\n# Docs\n");
    const item = "docs/backlog/B-0001.md";
    const original = '---\n{type: Backlog Item, state: "done", done_at: "2024-02-29", nested: {state: done}}\n---\n# Example\n';
    put(root, item, original);
    const readItem = () => fs.readFileSync(path.join(root, item), "utf8");
    ok(run(root, ["backlog", "set", "B-0001", "--state", "todo"], options));
    assert.match(readItem(), /state: todo, +nested: \{state: done\}/);
    assert.doesNotMatch(readItem(), /done_at/);
    ok(run(root, ["backlog", "set", "B-0001", "--state", "qa,review"], options));
    assert.match(readItem(), /state: "qa,review"/);
    ok(run(root, ["backlog", "set", "B-0001", "--state", "done"], options));
    assert.match(readItem(), /nested: \{state: done\}, done_at: \d{4}-\d{2}-\d{2}\}/);
  }
});

test("backlog set preserves CR-only Markdown and repairs legacy progress values", (t) => {
  for (const runtime of ["node", "python"]) {
    const root = temp(t);
    const options = { runtime };
    put(root, "okf.yml", "bundle_root: docs\n");
    const item = "docs/backlog/B-0001.md";
    const before = '---\rtype: " Backlog Item "\rstate: " done "\r';
    const body = "---\r# Example\r";
    const read = () => fs.readFileSync(path.join(root, item), "utf8");
    const args = ["backlog", "set", "B-0001", "--state", "done"];

    put(root, item, before + "done_at: 2024-02-29\r" + body);
    ok(run(root, args, options));
    assert.equal(read(), before.replace('" done "', "done") + "done_at: 2024-02-29\r" + body);

    for (const badDate of ["!!int 20250501", "0000-01-01"]) {
      put(root, item, before + `done_at: ${badDate}\r` + body);
      ok(run(root, args, options));
      assert.match(read(), /\rdone_at: [1-9]\d{3}-\d{2}-\d{2}\r---\r/);
    }

    for (const invalidState of ["  old: todo", "- todo"]) {
      put(root, item, `---\rtype: Backlog Item\rstate:\r${invalidState}\r# keep\rtitle: Example\r` + body);
      ok(run(root, [...args.slice(0, -1), "todo"], options));
      assert.match(read(), /\r# keep\rtitle: Example\r---\r/);
    }
  }
});

test("status --ready lists only actionable Backlog Items and preserves the existing status schema", (t) => {
  for (const runtime of ["node", "python"]) {
    const root = temp(t);
    const options = { runtime };
    put(root, "okf.yml", "bundle_root: docs\nbacklog:\n  dir: work\n  prefix: T\n");
    const add = (id, fields, type = "Backlog Item") =>
      put(root, `docs/work/${id}.md`, `---\ntype: ${type}\ntitle: ${id}\n${fields}\n---\n`);
    add("T-0001", "state: todo\nblocked_by: [T-0002]\nparent: T-0003\nlabels: [team]");
    add("T-0002-done", "state: done\ndone_at: 2024-02-29");
    add("T-0003", "state: doing");
    add("T-0004", "state: todo\nblocked_by: [T-0003]");
    add("T-0005", "state: todo\nblocked_by: [T-9999]");
    add("T-0006", "state: todo", "Reference");
    add("T-0007", "state: todo");
    add("T-0008", "state: dropped");
    add("T-0009", "state: todo\nblocked_by: [T-0008]");
    add("T-0010", "state: todo\nblocked_by: [T-0011]");
    add("T-0011", "state: done\ndone_at: '2024-02-30'");
    const before = snapshot(root);
    const ready = run(root, ["status", "--ready", "--format", "json"], options);
    assert.deepEqual(JSON.parse(ok(ready)), { total: 2, ready: [
      { id: "T-0001", path: "docs/work/T-0001.md", title: "T-0001" },
      { id: "T-0007", path: "docs/work/T-0007.md", title: "T-0007" },
    ]});
    assert.match(ready.stderr, /T-9999/);
    assert.match(ok(run(root, ["status", "--ready"], options)), /T-0001/);
    const normal = JSON.parse(ok(run(root, ["status", "--format", "json"], options)));
    assert.deepEqual(Object.keys(normal), ["total", "states", "priorities", "doing"]);
    assert.equal(normal.total, 11);
    assert.deepEqual(snapshot(root), before);
  }
});

test("backlog set edits metadata together and refuses invalid changes before writing", (t) => {
  for (const runtime of ["node", "python"]) {
    const root = temp(t);
    const options = { runtime };
    put(root, "okf.yml", "bundle_root: docs\nbacklog:\n  labels: [agent, 'needs review']\n");
    const item = "docs/backlog/B-0001.md";
    put(root, item, Buffer.from("\uFEFF---\r\ntype: Backlog Item\r\ntitle: Item\r\nstate: todo\r\ntags: [docs]\r\n---\r\n# Original\r\n"));
    const second = "docs/backlog/B-0002.md";
    put(root, second, "---\ntype: Backlog Item\ntitle: Second\nstate: todo\n---\n");
    const third = "docs/backlog/B-0003.md";
    put(root, third, "---\ntype: Backlog Item\ntitle: Third\nstate: doing\nblocked_by: [B-0001]\n---\n");
    const runSet = (...args) => run(root, ["backlog", "set", "B-0001", ...args], options);
    ok(runSet("--state", "doing", "--blocked-by", "B-0002", "--parent", "B-0002",
      "--label", "agent", "--label", "needs review"));
    const read = () => fs.readFileSync(path.join(root, item), "utf8");
    const patched = read();
    const fm = YAML.parse(patched.split("\r\n---\r\n")[0].slice(6));
    assert.deepEqual(fm, { type: "Backlog Item", title: "Item", state: "doing", tags: ["docs"],
      blocked_by: ["B-0002"], parent: "B-0002", labels: ["agent", "needs review"] });
    assert.ok(patched.startsWith("\uFEFF---\r\n"));
    assert.ok(patched.endsWith("---\r\n# Original\r\n"));
    const afterSet = snapshot(root);

    for (const [args, message] of [
      [["--state", "done", "--label", "unknown"], /backlog.labels/],
      [["--blocked-by", "B-0003"], /循環/],
      [["--parent", "B-0001"], /自分/],
      [["--blocked-by", "B-0002", "--clear-blocked-by"], /同時/],
    ]) {
      const failed = runSet(...args);
      assert.notEqual(failed.status, 0);
      assert.match(failed.stderr, message);
      assert.deepEqual(snapshot(root), afterSet);
    }
    ok(runSet("--clear-blocked-by", "--clear-parent", "--clear-labels"));
    assert.match(read(), /blocked_by: \[\]\r\nparent: null\r\nlabels: \[\]/);
    assert.match(read(), /state: doing/);
  }
});

test("backlog migrate previews one item and preserves existing metadata, tags, and body", (t) => {
  for (const runtime of ["node", "python"]) {
    const root = temp(t);
    const options = { runtime };
    put(root, "okf.yml", "bundle_root: docs\nbacklog:\n  labels: [agent, 'team,ops']\n");
    const item = "docs/backlog/B-0001.md";
    const head = "---\ntype: Backlog Item\nstate: todo\ntags: [agent, topic, 'team,ops']\n";
    const body = "---\n# Original\n\n```text\nBlocked by: B-9998\n```\n\nBlocked by: B-0002\n";
    put(root, item, head + body);
    put(root, "docs/backlog/B-0002.md", "---\ntype: Backlog Item\nstate: todo\n---\n");
    put(root, "docs/backlog/B-0003.md", head + body + "Blocked by: B-0001\n");
    put(root, "docs/backlog/B-0004.md", head + body.replace("Blocked by: B-0002", "Blocked by: B-9999"));
    put(root, "docs/backlog/B-0005.md", head + body + "B-0003\n");
    const migrate = (id, ...flags) => run(root, ["backlog", "migrate", id, ...flags], options);
    const before = snapshot(root);
    const preview = ok(migrate("B-0001"));
    assert.match(preview, /blocked_by: \[B-0002\]/);
    assert.match(preview, /labels: \[agent, "team,ops"\]/);
    assert.deepEqual(snapshot(root), before);
    ok(migrate("B-0001", "--write"));
    const applied = snapshot(root);
    assert.deepEqual(applied, { ...before, [item]: head + "blocked_by: [B-0002]\nlabels: [agent, \"team,ops\"]\n" + body });
    assert.match(ok(migrate("B-0001", "--write")), /移行候補なし/);
    assert.deepEqual(snapshot(root), applied);

    const rejected = migrate("B-0004", "--write");
    assert.equal(rejected.status, 1);
    assert.match(rejected.stderr, /B-9999/);
    assert.deepEqual(snapshot(root), applied);

    for (const id of ["B-0003", "B-0005"]) {
      const ambiguous = migrate(id, "--write");
      assert.doesNotMatch(ok(ambiguous), /blocked_by:/);
      assert.match(ambiguous.stderr, /曖昧/);
      const migrated = snapshot(root)[`docs/backlog/${id}.md`];
      assert.match(migrated, /labels: \[agent, "team,ops"\]/);
      assert.doesNotMatch(migrated, /^blocked_by:/m);
    }
    ok(run(root, ["backlog", "set", "B-0001", "--clear-blocked-by", "--clear-labels"], options));
    const cleared = snapshot(root);
    assert.match(ok(migrate("B-0001", "--write")), /移行候補なし/);
    assert.deepEqual(snapshot(root), cleared);
  }
});

test("project lint diagnoses independent Backlog dependency and parent cycles", (t) => {
  for (const runtime of ["node", "python"]) {
    const root = temp(t);
    const options = { runtime };
    put(root, "okf.yml", "bundle_root: docs\nbacklog:\n  labels: [agent]\n");
    const make = (id, fields, state = "todo") =>
      put(root, `docs/backlog/${id}.md`, `---\ntype: Backlog Item\nlayer: shared\nstate: ${state}\ntitle: ${id}\n${fields}\n---\n`);
    make("B-0001", "blocked_by: [B-0002]");
    make("B-0002", "blocked_by: [B-0001]\ndone_at: 2024-02-29", "done");
    make("B-0003", "blocked_by: [B-0002]");
    make("B-0004", "parent: B-0005\nlabels: [unknown]");
    make("B-0005", "parent: B-0004");
    make("B-0006", "blocked_by: [B-9999]");
    make("B-0007", "blocked_by: []");
    make("B-0008", "");
    make("B-0008-duplicate", "");
    const verifyLint = (args) => {
      const result = run(root, args, options);
      assert.equal(result.status, 1, result.stderr);
      const output = result.stdout + result.stderr;
      for (const [id, message] of [
        ["B-0001", /blocked_by.*循環/], ["B-0002", /blocked_by.*循環/],
        ["B-0004", /parent.*循環/], ["B-0005", /parent.*循環/],
        ["B-0004", /labels.*unknown/], ["B-0006", /B-9999/], ["B-0008", /重複/],
      ]) {
        assert.ok(output.split("\n").some((line) => line.includes(id) && line.includes("L16") && message.test(line)), output);
      }
    };
    ok(run(root, ["index", "--write"], options));
    verifyLint(["lint"]);
    const ready = run(root, ["status", "--ready", "--format", "json"], options);
    assert.deepEqual(JSON.parse(ok(ready)).ready.map(({ id }) => id), ["B-0004", "B-0005", "B-0007"]);
    assert.match(ready.stderr, /B-0003.*B-0002/);
    assert.doesNotMatch(ready.stderr, /parent|unknown/);
    const invalidParent = run(root, ["backlog", "set", "B-0007", "--parent", "B-0008"], options);
    assert.equal(invalidParent.status, 1);
    assert.match(invalidParent.stderr, /B-0008/);

    put(root, "docs/index.md", "---\nokf_version: '0.3'\n---\n# Docs\n");
    const core = run(root, ["lint"], options);
    assert.doesNotMatch(core.stdout + core.stderr, /L16/);
    verifyLint(["lint", "--project"]);
  }
});

test("Backlog metadata resolves the same eligible files for edits and readiness", (t) => {
  for (const runtime of ["node", "python"]) {
    const root = temp(t);
    const options = { runtime };
    put(root, "okf.yml", "bundle_root: docs\nexclude: ['backlog/*-ignored.md']\n");
    const item = "---\ntype: Backlog Item\nstate: todo\n";
    put(root, "docs/backlog/B-0001.md", item + "title: Review\n---\n");
    put(root, "docs/backlog/B-0001-ignored.md", item + "---\n");
    put(root, "docs/backlog/B-0002.md", item + "description: |\n  ---\nblocked_by: [B-0001]\n---\n");
    put(root, "docs/backlog/B-0003.md", item + "blocked_by: [B-0001]\nblocked_by: []\n---\n");
    const ready = run(root, ["status", "--ready", "--format", "json"], options);
    assert.deepEqual(JSON.parse(ok(ready)), { total: 1, ready: [
      { id: "B-0001", path: "docs/backlog/B-0001.md", title: "Review" },
    ]});
    assert.match(ready.stderr, /B-0003.*frontmatter/);
    ok(run(root, ["backlog", "set", "B-0001", "--label", "team,ops", "--label", "line\nbreak"], options));
    assert.match(snapshot(root)["docs/backlog/B-0001.md"], /^labels: \["team,ops", "line\\nbreak"\]$/m);
    assert.doesNotMatch(snapshot(root)["docs/backlog/B-0001-ignored.md"], /^labels:/m);
    const existing = run(root, ["backlog", "set", "B-0001", "--state", "doing"], options);
    assert.equal(existing.status, 1);
    assert.match(existing.stderr, /重複/);
  }
});

test("concurrent Backlog edits cannot introduce a cross-runtime dependency cycle", async (t) => {
  const root = temp(t);
  put(root, "okf.yml", "bundle_root: docs\n");
  const item = "---\ntype: Backlog Item\nstate: todo\n---\n";
  const first = "docs/backlog/B-0001.md";
  const second = "docs/backlog/B-0002.md";
  put(root, first, item);
  put(root, second, item);
  const execute = (command, prefix, id, blocker) => new Promise((resolve, reject) => {
    const child = spawn(command, [...prefix, "--root", root, "backlog", "set", id, "--blocked-by", blocker], {
      cwd: root,
      env: { ...process.env, PYTHONIOENCODING: "utf-8" },
      stdio: ["ignore", "ignore", "pipe"],
    });
    let stderr = "";
    child.stderr.setEncoding("utf8").on("data", (chunk) => { stderr += chunk; });
    child.on("error", reject);
    child.on("close", (status) => resolve({ status, stderr }));
  });
  const results = await Promise.all([
    execute(process.execPath, [cli], "B-0001", "B-0002"),
    execute(python, ["-m", "okf_devkit.cli"], "B-0002", "B-0001"),
  ]);
  assert.deepEqual(results.map(({ status }) => status).sort(), [0, 1], JSON.stringify(results));
  assert.match(results.find(({ status }) => status !== 0).stderr, /競合|循環/);
  const files = snapshot(root);
  assert.equal([files[first], files[second]].filter((content) => /^blocked_by:/m.test(content)).length, 1);
  assert.ok(!fs.existsSync(path.join(root, "docs/backlog/.okf-backlog.lock")));
});

test("local checks report git status failure instead of accepting an incomplete diff", (t) => {
  const root = temp(t);
  init(root);
  ok(run(root, ["index", "--write"]));
  git(root, "add", ".");
  git(root, "commit", "-qm", "base");
  const env = { GIT_INDEX_FILE: put(root, ".git/invalid-index", "invalid") };
  const args = ["check", "--base", "HEAD"];
  for (const runtime of ["node", "python"]) ok(run(root, args, { runtime }));
  put(root, "src/untracked.js", "change");
  for (const runtime of ["node", "python"]) {
    const detected = run(root, args, { runtime });
    assert.equal(detected.status, 1, detected.stderr);
    assert.match(detected.stdout, /未カバー:\n  src\/untracked\.js/);
    for (const command of ["check", "affected"]) {
      const failed = run(root, [command, "--base", "HEAD"], { runtime, env });
      assert.equal(failed.status, 1, failed.stdout);
      assert.match(failed.stderr, /git status に失敗しました/);
      assert.doesNotMatch(failed.stdout, /変更パスがありません|自動検査に合格/);
    }
  }
});

test("local diffs keep both rename paths and filter each side independently", (t) => {
  const root = temp(t);
  init(root);
  ok(run(root, ["index", "--write"]));
  const moves = [
    ["src/before.js", "src/after.js"],
    ["src/leaving.js", "docs/hidden.js"],
    ["docs/entering.js", "src/visible.js"],
  ];
  for (const [file] of moves) put(root, file, file);
  put(root, "src/deleted.js", "deleted");
  git(root, "add", ".");
  git(root, "commit", "-qm", "base");
  const base = git(root, "rev-parse", "HEAD");
  for (const [from, to] of moves) git(root, "mv", from, to);
  git(root, "rm", "-q", "src/deleted.js");
  for (const committed of [false, true]) {
    if (committed) git(root, "commit", "-qm", "move and delete");
    for (const runtime of ["python", "node"]) {
      for (const command of ["affected", "check"]) {
        const result = run(root, [command, "--base", base], { runtime });
        assert.equal(result.status, command === "check" ? 1 : 0, result.stderr);
        assert.deepEqual(result.stdout.match(/^  (?:src|docs)\/.*$/gm), [
          "  src/after.js", "  src/before.js", "  src/deleted.js", "  src/leaving.js", "  src/visible.js",
        ]);
      }
    }
  }
});

test("moving the only changed source into a skipped layer cannot pass check", (t) => {
  const root = temp(t);
  init(root);
  ok(run(root, ["index", "--write"]));
  put(root, "src/only.js", "only");
  git(root, "add", ".");
  git(root, "commit", "-qm", "base");
  git(root, "mv", "src/only.js", "docs/only.js");
  git(root, "commit", "-qm", "move into docs");
  for (const runtime of ["python", "node"]) {
    const result = run(root, ["check", "--base", "HEAD^"], { runtime });
    assert.equal(result.status, 1, result.stdout);
    assert.match(result.stdout, /未カバー:\n  src\/only\.js/);
  }
});

test("explicit paths reject both trailing separators without dropping an entry", (t) => {
  const root = temp(t);
  init(root);
  ok(run(root, ["index", "--write"]));
  for (const runtime of ["python", "node"]) {
    for (const command of ["affected", "check"]) {
      for (const paths of [["src/"], ["docs/skip.js", "src\\"]]) {
        const result = run(root, [command, "--paths", ...paths], { runtime });
        assert.equal(result.status, 1, result.stdout);
        assert.match(result.stderr, /--paths にはディレクトリではなくファイルのパスを指定してください/);
      }
      const file = run(root, [command, "--paths", "src\\gone.js"], { runtime });
      assert.equal(file.status, command === "check" ? 1 : 0);
      assert.match(file.stdout, /未カバー:\n  src\/gone\.js/);
    }
  }
});

test("check reviews committed changes, groups warnings and keeps local Backlog intact", (t) => {
  const root = temp(t);
  init(root);
  put(root, "src/a.js", "1");
  put(root, "src/b.js", "2");
  put(root, "docs/api/price.md", [
    "---", "type: Reference", "title: Price", "description: Price inputs",
    "layer: api", "status: stable", "tags: [price]",
    'generated: {by: fixture, at: "2000-01-01T00:00:00Z"}',
    "code_globs: [src/a.js, src/b.js]", "---", "", "# Price", "",
  ].join("\n"));
  ok(run(root, ["new", "backlog", "--title", "Price review", "--index"]));
  git(root, "add", ".");
  git(root, "commit", "-qm", "base");
  put(root, "src/a.js", "3");
  git(root, "commit", "-qam", "change price");
  const before = snapshot(root);
  for (const runtime of ["node", "python"]) {
    const result = run(root, ["check", "--base", "HEAD^"], { runtime });
    assert.equal(result.status, 1);
    assert.match(result.stdout, /price\.md  <- src\/a\.js/);
    assert.match(result.stdout, /price\.md 更新時期を確認（2 件）/);
    assert.equal(run(root, ["check", "--base", "missing-ref"], { runtime }).status, 1);
    assert.deepEqual(snapshot(root), before);
    assert.equal(fs.existsSync(path.join(root, "_site")), false);
  }
});

test("minimal init uses bundled docs, honors local edits and never masks a missing override", (t) => {
  for (const runtime of ["node", "python"]) {
    const root = temp(t);
    const invoke = (...args) => run(root, args, { runtime });
    ok(invoke("init", "--runner", "npm run okf --"));
    const local = path.join(root, "docs/_templates");
    assert.deepEqual(fs.readdirSync(local), ["backlog-item.md"]);
    assert.match(fs.readFileSync(path.join(local, "backlog-item.md"), "utf8"), /npm run okf --/);
    assert.doesNotMatch(ok(invoke("upgrade", "--check")), /追加候補: docs\/_templates/);
    for (const type of ["Project Overview", "Reference", "Architecture", "How-To", "Decision Record", "Glossary"]) {
      const file = ok(invoke("new", "doc", "--layer", "shared", "--type", type, "--title", type,
        "--code-globs", "src/app.js")).trim();
      assert.doesNotMatch(fs.readFileSync(path.join(root, file), "utf8"), /\{\{[A-Z_]+\}\}/);
    }
    assert.deepEqual(fs.readdirSync(local), ["backlog-item.md"]);
    ok(invoke("init", "--templates"));
    assert.equal(fs.readdirSync(local).length, 8);
    fs.appendFileSync(path.join(local, "reference.md"), "\nCustom footer\n");
    const create = (title) => invoke("new", "doc", "--layer", "shared", "--type", "Reference",
      "--title", title, "--code-globs", "src/app.js");
    const file = ok(create("Edited")).trim();
    assert.match(fs.readFileSync(path.join(root, file), "utf8"), /Custom footer/);
    fs.appendFileSync(path.join(root, "okf.yml"), "\ntemplates:\n  Reference: custom/missing.md\n");
    const before = snapshot(root);
    assert.equal(create("Missing").status, 1);
    assert.deepEqual(snapshot(root), before);
  }
});

test("a local Git binding keeps Backlog commands and their indexes outside the code repository", (t) => {
  const root = temp(t), workspace = path.join(temp(t), "個人 作業");
  fs.mkdirSync(workspace);
  init(root);
  put(root, "src/example.ts", "initial");
  ok(run(root, ["new", "backlog", "--title", "Shared", "--index"]));
  git(root, "add", ".");
  git(root, "commit", "-qm", "initial");
  const original = snapshot(root);
  ok(run(workspace, ["init", "--site-name", "Private"]));
  fs.appendFileSync(path.join(workspace, "okf.yml"),
    "\nbacklog: {dir: tasks, prefix: T}\ncode_sources:\n  - name: app\n    path: missing\n    path_env: TEST_APP_ROOT\n");
  const item = "docs/tasks/T-0042-keep.md";
  const source = "---\ntype: Backlog Item\nstate: todo # keep\ntitle: Private task\n---\n\n本文は保持\n";
  put(workspace, item, source);
  put(workspace, "docs/api.md", document().replace("[src/**]", '["app:src/**"]'));
  git(root, "config", "--local", "okf.backlogWorkspace", path.relative(root, workspace));
  const before = snapshot(workspace);
  const options = { cwd: path.join(root, "src") };
  for (const runtime of ["node", "python"]) {
    const opts = { ...options, runtime };
    const status = ok(run(root, ["status", "--ready", "--format", "json"], opts));
    assert.deepEqual(JSON.parse(status).ready, [{ id: "T-0042", title: "Private task", path: item }]);
    assert.match(ok(run(root, ["backlog", "migrate", "T-0042"], opts)), /移行候補なし/);
    assert.deepEqual(snapshot(workspace), before);
    assert.match(ok(run(root, ["--config", path.join(root, "okf.yml"), "status", "--ready"], opts)), /Shared/);
  }
  const newItem = ok(run(root, ["new", "backlog", "--title", "Local follow-up", "--index"], options));
  assert.match(newItem, /^docs\/tasks\/T-0043-local-follow-up\.md/m);
  const update = ["backlog", "set", "T-0042", "--state", "doing", "--index"];
  ok(run(root, update, { ...options, runtime: "python" }));
  assert.equal(snapshot(workspace)[item], source.replace("state: todo", "state: doing"));
  assert.match(snapshot(workspace)["docs/tasks/index.md"], /Local follow-up/);
  git(root, "config", "--local", "okf.backlogWorkspace", workspace);
  for (const runtime of ["node", "python"]) {
    const summary = JSON.parse(ok(run(root, ["status", "--format", "json"], { runtime })));
    assert.equal(summary.total, 2);
    assert.equal(summary.doing[0].path, item);
    ok(run(root, ["index", "--check"], { runtime }));
    ok(run(root, ["render"], { runtime }));
    const site = JSON.stringify(snapshot(root, "_site"));
    assert.doesNotMatch(site, /Private task|Local follow-up|個人 作業/);
    assert.deepEqual(snapshot(root), original);
    assert.equal(git(root, "status", "--porcelain", "--untracked-files=all"), "");
  }

  // External Git history is still selected by code_sources on the documentation side.
  put(root, "src/example.ts", "updated");
  for (const runtime of ["node", "python"]) {
    const affected = ok(run(workspace, ["affected", "--source", "app", "--base", "HEAD"],
      { runtime, env: { TEST_APP_ROOT: root } }));
    assert.match(affected, /docs\/api\.md\s+<- .*src\/example\.ts/);
  }
  git(root, "config", "--local", "--unset", "okf.backlogWorkspace");
  assert.match(ok(run(root, ["status", "--ready"])), /Shared/);
  assert.match(ok(run(workspace, ["status", "--ready"])), /Local follow-up/);
});

test("an invalid private workspace never falls back to shared files or initializes a folder", (t) => {
  const root = temp(t), external = temp(t);
  init(root);
  const missing = path.join(external, "missing");
  const bind = value => git(root, "config", "--local", "--replace-all", "okf.backlogWorkspace", value);
  const before = snapshot(root);
  const rejected = () => {
    for (const runtime of ["node", "python"]) {
      const result = run(root, ["new", "backlog", "--title", "Never write", "--index"], { runtime });
      assert.equal(result.status, 1, result.stderr);
      assert.match(result.stderr, /okf\.backlogWorkspace/);
      assert.ok(!result.stderr.includes(external));
    }
    assert.deepEqual(snapshot(root), before);
  };
  for (const target of ["", missing, root, external]) {
    bind(target);
    rejected();
    assert.deepEqual(fs.readdirSync(external), []);
  }
  ok(run(external, ["init"]));
  rejected(); // init alone has not created the task directory
  assert.equal(fs.existsSync(path.join(external, "docs/backlog")), false);
  fs.mkdirSync(path.join(external, "docs/backlog"));
  git(root, "config", "--local", "--add", "okf.backlogWorkspace", external);
  rejected();
  bind(external);
  put(external, "okf.yml", "bundle_root: docs\nbacklog: {dir: ../outside}\n");
  put(external, "outside/item.md", "unrelated\n");
  rejected();
  put(external, "okf.yml", "bundle_root: docs\n");
  fs.symlinkSync(path.join(root, "docs"), path.join(external, "docs/linked"), "junction");
  rejected();
});

test("a code-only clone reads its own binding from a subfolder without following other bindings", (t) => {
  const root = temp(t), privateRoot = temp(t);
  git(root, "init", "-q");
  const nested = path.join(root, "src");
  fs.mkdirSync(nested);
  init(privateRoot);
  git(privateRoot, "config", "--local", "okf.backlogWorkspace", "missing");
  const task = put(privateRoot, "docs/backlog/B-0001.md", "---\ntype: Backlog Item\ntitle: Local only\nstate: todo\n---\n");
  git(root, "config", "--local", "okf.backlogWorkspace", privateRoot);
  for (const runtime of ["node", "python"]) {
    const result = run(nested, ["status", "--ready"], {
      runtime,
      env: { GIT_DIR: path.join(privateRoot, ".git"), GIT_WORK_TREE: privateRoot },
    });
    assert.match(ok(result), /B-0001 Local only/);
    assert.match(result.stderr, /okf\.backlogWorkspace/);
    assert.ok(!result.stderr.includes(privateRoot));
    assert.equal(fs.existsSync(path.join(root, "okf.yml")), false);
    assert.equal(git(root, "status", "--porcelain", "--untracked-files=all"), "");
  }
  assert.equal(fs.readFileSync(task, "utf8").includes("state: todo"), true);
});

for (const runtime of ["node", "python"]) {
  test(`${runtime}: a binding in a code-only clone takes precedence over an ancestor okf.yml`, t => {
    const parent = temp(t), code = path.join(parent, "app"), cwd = path.join(code, "src");
    const workspace = temp(t);
    init(parent);
    init(workspace);
    fs.mkdirSync(cwd, {recursive: true});
    git(code, "init", "-q");
    ok(run(parent, ["new", "backlog", "--title", "Shared", "--index"]));
    ok(run(workspace, ["new", "backlog", "--title", "Private", "--index"]));
    const before = snapshot(parent);
    const invoke = (...args) => spawnSync(runtime === "python" ? python : process.execPath,
      [...(runtime === "python" ? ["-m", "okf_devkit.cli"] : [cli]), ...args],
      {cwd, encoding: "utf8", timeout: 20000});
    assert.match(ok(invoke("status", "--ready")), /Shared/);
    git(code, "config", "--local", "okf.backlogWorkspace", workspace);
    assert.match(ok(invoke("status", "--ready")), /Private/);
    assert.match(ok(invoke("--root", parent, "status", "--ready")), /Shared/);
    ok(invoke("new", "backlog", "--title", "Only here", "--index"));
    assert.match(snapshot(workspace)["docs/backlog/index.md"], /Only here/);
    ok(invoke("index", "--check"));
    ok(invoke("render"));
    assert.doesNotMatch(JSON.stringify(snapshot(parent, "_site")), /Private|Only here/);
    const saved = snapshot(workspace);
    git(code, "config", "--local", "okf.backlogWorkspace", "../missing");
    const result = invoke("backlog", "set", "B-0001", "--state", "done", "--index");
    assert.equal(result.status, 1);
    assert.match(result.stderr, /okf\.backlogWorkspace/);
    assert.deepEqual(snapshot(workspace), saved);
    assert.deepEqual(snapshot(parent), before);
    assert.equal(git(code, "status", "--porcelain"), "");
  });

  test(`${runtime}: reject a parent step after a directory in a Backlog binding`, t => {
    const root = temp(t), base = temp(t), other = temp(t);
    const first = path.join(base, "tasks"), second = path.join(other, "tasks");
    init(root);
    for (const dir of [first, second]) {
      fs.mkdirSync(dir);
      init(dir);
      ok(run(dir, ["new", "backlog", "--title", "Existing"]));
    }
    fs.mkdirSync(path.join(other, "sub"));
    fs.symlinkSync(path.join(other, "sub"), path.join(base, "jump"), "junction");
    const before = [snapshot(first), snapshot(second)];
    git(root, "config", "--local", "okf.backlogWorkspace", base + "/jump/../tasks");
    const result = run(root, ["backlog", "set", "B-0001", "--state", "done"], {runtime});
    assert.equal(result.status, 1);
    assert.match(result.stderr, /okf\.backlogWorkspace/);
    assert.deepEqual([snapshot(first), snapshot(second)], before);
  });
}

for (const runtime of ["node", "python"]) {
  test(`${runtime}: a shared ancestor must not publish a bound workspace`, t => {
    const parent = temp(t), code = path.join(parent, "app"), cwd = path.join(code, "src");
    fs.mkdirSync(cwd, {recursive: true});
    git(code, "init", "-q");
    ok(run(parent, ["init", "--bundle-root", "handbook"]));
    const invoke = (...args) => spawnSync(runtime === "python" ? python : process.execPath,
      [...(runtime === "python" ? ["-m", "okf_devkit.cli"] : [cli]), ...args],
      {cwd, encoding: "utf8", timeout: 20000});
    for (const dir of ["handbook", "_site"]) {
      const workspace = path.join(parent, dir, "personal");
      fs.mkdirSync(workspace, {recursive: true});
      ok(run(workspace, ["init"]));
      fs.mkdirSync(path.join(workspace, "docs/backlog"));
      git(code, "config", "--local", "okf.backlogWorkspace", workspace);
      const before = snapshot(parent, dir);
      for (const args of [["status"], ["new", "backlog", "--title", "Private only", "--index"],
                          ["--root", code, "new", "backlog", "--title", "Private only"]]) {
        const result = invoke(...args);
        assert.equal(result.status, 1, result.stdout);
        assert.match(result.stderr, /okf\.backlogWorkspace/);
        assert.ok(!result.stderr.includes(workspace));
      }
      assert.deepEqual(snapshot(parent, dir), before);
    }
    const alias = path.join(parent, "handbook", "alias");
    const outside = temp(t);
    init(outside);
    fs.mkdirSync(path.join(outside, "docs/backlog"));
    fs.symlinkSync(outside, alias, "junction");
    git(code, "config", "--local", "okf.backlogWorkspace", alias);
    const rejected = invoke("new", "backlog", "--title", "Private only");
    assert.equal(rejected.status, 1);
    assert.match(rejected.stderr, /okf\.backlogWorkspace/);
    assert.deepEqual(fs.readdirSync(path.join(outside, "docs/backlog")), []);
    // The parent may also be reached via an alias (e.g. a short Windows TEMP path).
    const alternateParent = path.join(temp(t), "team");
    fs.symlinkSync(parent, alternateParent, "junction");
    git(code, "config", "--local", "okf.backlogWorkspace", path.join(alternateParent, "handbook", "alias"));
    const indirect = invoke("new", "backlog", "--title", "Private only", "--index");
    assert.equal(indirect.status, 1, indirect.stdout);
    assert.match(indirect.stderr, /okf\.backlogWorkspace/);
    assert.deepEqual(fs.readdirSync(path.join(outside, "docs/backlog")), []);
    fs.unlinkSync(alias);
    ok(invoke("index", "--write"));
    ok(invoke("render"));
    for (const dir of ["handbook", "_site"])
      assert.doesNotMatch(JSON.stringify(snapshot(parent, dir)), /Private only/);
  });

  test(`${runtime}: explicit root traversal cannot redirect Backlog writes`, t => {
    const base = temp(t), other = temp(t);
    const a = path.join(base, "tasks"), b = path.join(other, "tasks");
    for (const dir of [a, b]) {
      fs.mkdirSync(dir);
      init(dir);
      ok(run(dir, ["new", "backlog", "--title", "Original"]));
    }
    fs.mkdirSync(path.join(other, "sub"));
    fs.symlinkSync(path.join(other, "sub"), path.join(base, "jump"), "junction");
    const before = [snapshot(a), snapshot(b)];
    const change = ["backlog", "set", "B-0001", "--state", "done", "--index"];
    const result = run(base + "/jump/../tasks", change, {runtime, cwd: base});
    assert.equal(result.status, 1, result.stdout);
    assert.match(result.stderr, /--root/);
    assert.deepEqual([snapshot(a), snapshot(b)], before);
    assert.match(ok(run("sub/../tasks", ["status", "--ready"], {runtime, cwd: other})), /Original/);
    ok(run("../tasks", change, {runtime, cwd: path.join(other, "sub")}));
    assert.deepEqual(snapshot(a), before[0]);
    assert.match(snapshot(b)["docs/backlog/B-0001-original.md"], /state: done/);
  });
}

for (const runtime of ["node", "python"]) {
  test(`project Git paths in a nested worktree (${runtime})`, (t) => {
    const repo = temp(t), other = temp(t), prefix = " 日本語 app";
    const root = path.join(repo, prefix);
    fs.mkdirSync(root);
    git(repo, "init", "-qb", "main");
    const call = (...args) => run(root, args, { runtime });
    ok(call("init", "--layer", "api=src/**"));
    init(other);
    fs.appendFileSync(path.join(root, "okf.yml"),
      '\ncode_sources:\n  - name: ext\n    path_env: TEST_OTHER\n    path: missing\n');
    put(root, "docs/api/local.md", document());
    put(root, "docs/api/ext.md", document().replace("[src/**]", '["ext:src/**"]'));
    put(root, "src/main.js", "main");
    put(root, "src/to move.js", "out");
    put(root, "src/old.js", "in project");
    put(repo, prefix + "2/src/main.js", "in");
    git(repo, "add", ".");
    git(repo, "commit", "-qm", "initial");
    put(root, "src/main.js", "new");
    git(repo, "commit", "-qam", "change app");
    put(repo, prefix + "2/src/sibling.js", "other");
    git(repo, "add", ".");
    git(repo, "commit", "-qm", "sibling only");
    const expected = /docs\/api\/local\.md\s+<- src\/main\.js/;
    const changed = ok(call("affected", "--base", "HEAD~2"));
    assert.match(changed, expected);
    assert.doesNotMatch(changed, /sibling|未カバー/);
    assert.match(call("check", "--base", "HEAD~2").stdout, expected);
    assert.match(ok(call("affected", "--paths", "src/main.js")), expected);
    assert.doesNotMatch(ok(call("affected", "--paths", prefix + "/src/main.js")), expected);
    assert.match(ok(call("stale")), /outdated/);
    assert.match(ok(call("log", "--layer", "api", "--dry-run")), /change app/);
    assert.doesNotMatch(ok(call("log", "--layer", "shared", "--dry-run")), /sibling only|change app/);
    assert.notEqual(call("affected", "--base", "missing").status, 0);

    git(other, "add", ".");
    git(other, "commit", "-qm", "initial");
    put(other, "src/external.js", "external");
    const external = ok(run(root, ["affected", "--source", "ext", "--base", "HEAD"],
      { runtime, env: { TEST_OTHER: other } }));
    assert.match(external, /docs\/api\/ext\.md\s+<- src\/external.js/);
    assert.doesNotMatch(external, /local.md/);

    const linked = path.join(temp(t), "linked");
    git(repo, "worktree", "add", "-q", "--detach", linked);
    assert.match(ok(run(path.join(linked, prefix), ["affected", "--base", "HEAD~2"], { runtime })), expected);
    put(repo, prefix + "2/src/dirty.js", "new");
    put(repo, prefix + "2/src/sibling.js", "edited");
    assert.match(ok(call("affected", "--base", "HEAD~1")), /変更パスがありません/);
    const before = snapshot(root);
    assert.equal(ok(call("sync", "--gate", "--session-id", "test")), "");
    assert.deepEqual(snapshot(root), before);

    git(repo, "mv", prefix + "/src/to move.js", prefix + "2/out.js");
    git(repo, "mv", prefix + "2/src/main.js", prefix + "/src/流入.js");
    git(root, "mv", "src/old.js", "src/new.js");
    put(root, "src/追加 ファイル.js", "untracked");
    put(root, "src/main.js", "unstaged");
    const checkMoves = (output) => {
      for (const name of ["to move", "流入", "old", "new"])
        assert.ok(output.includes(`src/${name}.js`), output);
      assert.doesNotMatch(output, /日本語 app|sibling|dirty|out\.js|未カバー/);
    };
    for (const renames of ["true", "false"]) {
      git(repo, "config", "status.renames", renames);
      const staged = ok(call("affected", "--base", "HEAD"));
      checkMoves(staged);
      assert.match(staged, /src\/追加 ファイル.js/);
      assert.match(staged, /src\/main.js/);
    }
    git(repo, "commit", "-qm", "move both ways");
    checkMoves(ok(call("affected", "--base", "HEAD~1")));
    assert.match(ok(call("log", "--layer", "api", "--dry-run")), /move both ways/);
    assert.doesNotMatch(ok(call("log", "--layer", "shared", "--dry-run")), /move both ways/);
    assert.match(call("sync", "--gate", "--session-id", "test").stdout, /index/);
  });

  test(`sync gate isolates identical errors in sibling projects (${runtime})`, (t) => {
    const repo = temp(t);
    git(repo, "init", "-qb", "main");
    for (const name of ["one", "two"]) {
      const root = path.join(repo, name);
      fs.mkdirSync(root);
      ok(run(root, ["init", "--layer", "api=src/**"], { runtime }));
      put(root, "docs/api/error.md", document().replace("Reference", "BadType"));
      const gate = () => run(root, ["sync", "--gate", "--session-id", "same"], { runtime });
      assert.equal(gate().status, 2);
      ok(gate());
    }
  });
}

function hookShell(repo) {
  return process.platform === "win32"
    ? path.resolve(git(repo, "--exec-path"), "../../../bin/sh.exe") : "sh";
}

function completionCommands(root) {
  const settings = (file) => JSON.parse(fs.readFileSync(path.join(root, file), "utf8")).hooks;
  const claude = settings(".claude/settings.json").Stop[0].hooks[0];
  const codex = settings(".codex/hooks.json").Stop[0].hooks[0];
  const copilot = settings(".github/hooks/okf-render.json").agentStop[0];
  const ps = (command) => ["powershell.exe", ["-NoProfile", "-Command", command]];
  if (process.platform === "win32")
    return [ps(claude.command), [codex.commandWindows, [], true], ps(copilot.powershell)];
  return [claude.command, codex.command, copilot.bash].map((command) => ["sh", ["-c", command]]);
}

for (const runtime of ["node", "python"]) {
  test(`generated completion commands render only their own project and worktree (${runtime})`, (t) => {
    const repo = temp(t), prefix = "apps/日本語 a'b & $(echo OOPS) %PATH%";
    const root = path.join(repo, prefix), linked = path.join(temp(t), "wt");
    fs.mkdirSync(root, { recursive: true });
    git(repo, "init", "-qb", "main");
    const agents = ["--agent", "all"];
    for (const [project, name] of [[repo, "Outer"], [root, "Inner"]]) {
      ok(run(project, ["init", ...agents, "--site-name", name], { runtime }));
      ok(run(project, ["index", "--write"], { runtime }));
    }
    assert.match(ok(run(root, ["upgrade", "--check", ...agents], { runtime })),
      /一致: \.codex\/hooks.json/);
    git(repo, "add", ".");
    git(repo, "commit", "-qm", "projects");
    git(repo, "worktree", "add", "-q", "--detach", linked);
    // Only the primary checkout has dependencies. The linked checkout owns its output.
    if (runtime === "node") {
      put(root, "node_modules/okf-devkit/node/cli.mjs",
        `import { main } from ${JSON.stringify(new URL("../../node/cli.mjs", import.meta.url).href)};\n` +
        'process.exitCode = await main();\n');
    } else {
      const name = process.platform === "win32" ? "okf.exe" : "okf";
      const exe = [path.dirname(python), path.join(path.dirname(python), "Scripts")]
        .map((p) => path.join(p, name)).find((p) => fs.existsSync(p));
      const local = put(root, process.platform === "win32" ? ".venv/Scripts/okf.exe" : ".venv/bin/okf", "");
      fs.copyFileSync(exe, local);
      if (process.platform !== "win32") fs.chmodSync(local, 0o755);
    }
    const page = (dir) => path.join(dir, "_site/index.html");
    function launch([exe, args, shell = false], cwd) {
      const result = spawnSync(exe, args, {
        shell, cwd, input: "{}", encoding: "utf8", timeout: 30000, windowsHide: true,
        env: {
          ...process.env, PSExecutionPolicyPreference: "Bypass", PYTHONIOENCODING: "utf-8",
          ...(exe === "pwsh" ? { PATH: path.dirname(python) + path.delimiter + process.env.PATH } : {}),
        },
      });
      assert.equal(ok(result).trim(), "{}");
      return result.stderr;
    }
    const commands = completionCommands(root);
    if (linuxPowerShell) commands.push(["pwsh", ["-NoProfile", "-Command", copilotPowerShell(root)]]);
    for (const cwd of [root, repo]) {
      for (const command of commands) {
        assert.equal(launch(command, cwd), "");
        assert.match(fs.readFileSync(page(root), "utf8"), /Inner/);
        assert.equal(fs.existsSync(page(repo)), false);
        fs.unlinkSync(page(root));
      }
    }
    const target = path.join(linked, prefix);
    // Exercise the installed sh wrapper as a native caller would, without shell interpolation.
    const sh = hookShell(repo);
    for (const [cwd, project] of [[repo, root], [linked, target]]) {
      const script = path.join(project, ".okf/hooks/render_hook.sh");
      function checkManual(command, from) {
        assert.equal(launch(command, from), "");
        assert.match(fs.readFileSync(page(project), "utf8"), /Inner/);
        for (const other of [repo, root, linked, target].filter((dir) => dir !== project))
          assert.equal(fs.existsSync(page(other)), false);
        fs.unlinkSync(page(project));
      }
      for (const argument of [script, path.relative(cwd, script)])
        checkManual([sh, [argument]], cwd);
      if (process.platform === "win32") {
        // Set PATH inside Git Bash: its launcher may add /usr/bin on startup.
        const minimal = [
          'node=$(command -v node) || exit 1',
          'git=$(command -v git) || exit 1',
          'export PATH=${node%/*}:${git%/*}',
          'command -v git >/dev/null && command -v node >/dev/null || exit 1',
          'if command -v tr || command -v cygpath; then exit 1; fi',
          'exec /usr/bin/sh "$1"',
        ].join("\n");
        for (const [argument, from] of [[script, cwd], [path.relative(cwd, script), cwd],
          [".okf/hooks/render_hook.sh", project]])
          checkManual([sh, ["-c", minimal, "sh", argument]], from);
      }
      for (const argument of ["./render_hook.sh", "render_hook.sh"])
        checkManual([sh, [argument]], path.dirname(script));
    }
    // A bare name outside .okf/hooks must not select the project two levels above it.
    const misplaced = path.join(root, "other/hooks");
    fs.mkdirSync(misplaced, { recursive: true });
    fs.copyFileSync(path.join(root, ".okf/hooks/render_hook.sh"), path.join(misplaced, "render_hook.sh"));
    const rejected = spawnSync(sh, ["render_hook.sh"], { cwd: misplaced, encoding: "utf8", timeout: 30000 });
    assert.equal(rejected.status, 1, rejected.stderr);
    assert.equal(fs.existsSync(page(root)), false);
    if (linuxPowerShell) {
      assert.equal(launch(commands.at(-1), linked), "");
      assert.match(fs.readFileSync(page(target), "utf8"), /Inner/);
      fs.unlinkSync(page(target));
    }
    assert.equal(launch(commands[0], linked), "");
    assert.match(fs.readFileSync(page(target), "utf8"), /Inner/);
    assert.equal(fs.existsSync(page(root)), false);
    assert.equal(fs.existsSync(page(linked)), false);
    if (process.platform !== "win32") {
      const hooks = path.join(target, ".okf/hooks");
      const file = path.join(hooks, "render_hook.sh");
      fs.unlinkSync(page(target));
      fs.unlinkSync(file);
      fs.symlinkSync(path.join(root, ".okf/hooks/render_hook.sh"), file);
      const result = spawnSync(sh, ["render_hook.sh"], { cwd: hooks, encoding: "utf8", timeout: 30000 });
      assert.equal(result.status, 1, result.stderr);
      for (const dir of [repo, root, linked, target]) assert.equal(fs.existsSync(page(dir)), false);
      assert.match(result.stderr, /render_hook\.sh must be a regular file .*symlink/);
    }
    fs.renameSync(path.join(root, "okf.yml"), path.join(root, "saved.yml"));
    assert.match(launch(commands[0], repo), /failed|unavailable/);
    assert.equal(fs.existsSync(page(root)), false);
    assert.equal(fs.existsSync(page(repo)), false);
  });

  test(`init warns and skips unsafe agent registration outside Git (${runtime})`, (t) => {
    const root = temp(t);
    const result = run(root, ["init", "--agent", "claude"], { runtime });
    assert.match(ok(result) + result.stderr, /警告.*Git/);
    assert.equal(fs.existsSync(path.join(root, ".claude/settings.json")), false);
  });
}

test("nested init does not wire new settings to a retained legacy wrapper", (t) => {
  for (const runtime of ["node", "python"]) {
    const repo = temp(t), root = path.join(repo, "inner");
    git(repo, "init", "-q");
    const legacy = put(root, ".okf/hooks/render_hook.sh", "cd \"$(git rev-parse --show-toplevel)\"\n");
    const before = fs.readFileSync(legacy, "utf8");
    const result = run(root, ["init", "--agent", "all"], { runtime });
    assert.match(ok(result) + result.stderr, /警告.*render_hook/);
    assert.equal(fs.readFileSync(legacy, "utf8"), before);
    assert.equal(fs.existsSync(path.join(root, ".claude/settings.json")), false);
    assert.equal(fs.existsSync(path.join(root, ".codex/hooks.json")), false);
    assert.equal(fs.existsSync(path.join(root, ".github/hooks/okf-render.json")), false);
  }
});

for (const runtime of ["node", "python"]) {
  test(`check keeps a fullwidth whitespace filename before and after commit (${runtime})`, (t) => {
    const repo = temp(t), root = path.join(repo, "app");
    git(repo, "init", "-q");
    fs.mkdirSync(root);
    ok(run(root, ["init"], { runtime }));
    ok(run(root, ["index", "--write"], { runtime }));
    git(root, "add", ".");
    git(root, "commit", "-qm", "initial");
    put(root, "\u3000", "content");
    for (const base of ["HEAD", "HEAD~1"]) {
      if (base === "HEAD~1") {
        git(root, "add", ".");
        git(root, "commit", "-qm", "add whitespace");
      }
      const result = run(root, ["check", "--base", base], { runtime });
      assert.equal(result.status, 1, result.stdout + result.stderr);
      assert.match(result.stdout + result.stderr, /未カバー:\n +\u3000\n/);
    }
  });
}

function hookFixture(root, runtime) {
  fs.mkdirSync(root, { recursive: true });
  const result = run(root, ["init", "--agent", "all", "--site-name", "Fixture"], { runtime });
  ok(result);
  ok(run(root, ["index", "--write"], { runtime }));
  put(root, "node_modules/okf-devkit/node/cli.mjs",
    `import { main } from ${JSON.stringify(new URL("../../node/cli.mjs", import.meta.url).href)};\n` +
    'process.exitCode = await main();\n');
  return result.stdout + result.stderr;
}

function assertNoHookWrites(...roots) {
  for (const root of roots) {
    assert.equal(fs.existsSync(path.join(root, "_site")), false, JSON.stringify(root));
  }
}

for (const runtime of ["node", "python"]) {
  test(`newline project skips registration and refuses manual rendering (${runtime})`,
    { skip: process.platform === "win32" }, (t) => {
      const repo = temp(t), neighbor = path.join(repo, "app"), root = neighbor + "\n";
      git(repo, "init", "-q");
      hookFixture(neighbor, runtime);
      const output = hookFixture(root, runtime);
      const strict = runHook(root);
      assertNoHookWrites(neighbor, root);
      assert.equal(strict.status, 1);
      assert.match(strict.stderr, /newline/);
      assert.match(output, /警告.*改行/);
      assert.match(ok(run(root, ["doctor"], { runtime })), /警告.*改行/);
      for (const file of [".claude/settings.json", ".codex/hooks.json", ".github/hooks/okf-render.json"])
        assert.equal(fs.existsSync(path.join(root, file)), false);
    });

  test(`generated sh refuses a renamed newline worktree (${runtime})`,
    { skip: process.platform === "win32" }, (t) => {
      const neighbor = path.join(temp(t), "checkout"), root = neighbor + "\n";
      fs.mkdirSync(neighbor);
      git(neighbor, "init", "-q");
      hookFixture(neighbor, runtime);
      const commands = completionCommands(neighbor);
      fs.renameSync(neighbor, root);
      fs.mkdirSync(neighbor);
      git(neighbor, "init", "-q");
      hookFixture(neighbor, runtime);
      for (const [exe, args] of commands) {
        const result = spawnSync(exe, args, { cwd: root, encoding: "utf8", timeout: 20000 });
        assertNoHookWrites(neighbor, root);
        assert.equal(ok(result).trim(), "{}");
        assert.match(result.stderr, /hook unavailable/);
      }
      assert.match(ok(run(root, ["doctor"], { runtime })), /警告.*改行/);
    });

  for (const dir of [".okf", ".okf/hooks"]) {
    test(`linked ${dir} blocks init and manual rendering (${runtime})`, (t) => {
      const repo = temp(t), root = path.join(repo, "app"), other = path.join(root, "other");
      git(repo, "init", "-q");
      hookFixture(other, runtime);
      ok(run(root, ["init", "--site-name", "Existing"], { runtime }));
      const config = put(root, ".claude/settings.json", '{"custom":true}');
      const link = path.join(root, dir);
      fs.renameSync(link, path.join(repo, "original"));
      fs.symlinkSync(path.join(other, dir), link, "junction");
      const readState = () => ({
        entries: fs.readdirSync(root).sort(), hooks: snapshot(other, ""),
        config: fs.readFileSync(config, "utf8"), yaml: fs.readFileSync(path.join(root, "okf.yml"), "utf8"),
        docs: snapshot(root),
      });
      const before = readState();
      const strict = runHook(root);
      if (process.platform === "win32") {
        const manual = spawnSync(hookShell(repo), [path.join(root, ".okf/hooks/render_hook.sh")],
          { cwd: repo, encoding: "utf8", timeout: 30000 });
        assert.equal(manual.status, 1, manual.stderr);
        assert.match(manual.stderr, /linked hook/i);
      }
      const attempts = [[], ["--force"]].map((flags) =>
        run(root, ["init", "--agent", "all", ...flags], { runtime }));
      assertNoHookWrites(other, root);
      assert.equal(strict.status, 1);
      assert.match(strict.stderr, /linked hook/i);
      for (const result of attempts) {
        assert.notEqual(result.status, 0);
        assert.match(result.stdout + result.stderr, /警告.*リンク/);
      }
      assert.match(ok(run(root, ["doctor"], { runtime })), /警告.*リンク/);
      assert.deepEqual(readState(), before);
      assert.ok(fs.lstatSync(link).isSymbolicLink());
    });
  }
}

for (const runtime of ["node", "python"]) {
  test(`implicit init preserves a trailing newline in the Git root (${runtime})`,
    { skip: process.platform === "win32" }, (t) => {
      const neighbor = path.join(temp(t), "repo"), root = neighbor + "\n";
      for (const dir of [neighbor, root]) {
        fs.mkdirSync(dir);
        git(dir, "init", "-q");
      }
      const [exe, ...args] = runtime === "node"
        ? [process.execPath, cli] : [python, "-m", "okf_devkit.cli"];
      const result = spawnSync(exe, [...args, "init", "--agent", "all"],
        { cwd: root, encoding: "utf8", timeout: 20000 });
      assert.equal(fs.existsSync(path.join(neighbor, "okf.yml")), false);
      assert.match(ok(result) + result.stderr, /警告.*改行/);
      assert.ok(fs.existsSync(path.join(root, "okf.yml")));
      assert.equal(fs.existsSync(path.join(root, ".codex/hooks.json")), false);
    });
}

// Ubuntu CI must execute the PowerShell path. Local Linux installs may lack pwsh.
const linuxPowerShell = process.platform === "linux" && (process.env.GITHUB_ACTIONS === "true" ||
  spawnSync("pwsh", ["-Version"]).status === 0);

function copilotPowerShell(root) {
  const file = path.join(root, ".github/hooks/okf-render.json");
  return JSON.parse(fs.readFileSync(file, "utf8")).hooks.agentStop[0].powershell;
}

function pwsh(cwd, ...args) {
  return spawnSync("pwsh", ["-NoProfile", ...args], {
    cwd, encoding: "utf8", input: "{}", timeout: 30000,
  });
}

function assertPowerShellRefuses(repo, project, neighbor) {
  const command = copilotPowerShell(project);
  for (const cwd of [repo, project]) {
    const script = (name) => path.join(cwd === project ? "." : project, ".okf/hooks", name);
    const result = pwsh(cwd, "-Command", command);
    assertNoHookWrites(neighbor, project);
    assert.equal(ok(result).trim(), "{}");
    assert.match(result.stderr, /hook unavailable/);
    const manual = pwsh(cwd, "-File", script("render_hook.ps1"));
    assertNoHookWrites(neighbor, project);
    assert.equal(manual.status, 1, manual.stderr);
    assert.match(manual.stderr, /okf-devkit:/);
    const adapter = pwsh(cwd, "-File", script("agent_stop.ps1"));
    assertNoHookWrites(neighbor, project);
    assert.equal(ok(adapter).trim(), "{}");
    assert.match(adapter.stderr, /okf-devkit:/);
  }
}

for (const runtime of ["node", "python"]) {
  test(`Linux PowerShell refuses a Git root renamed with trailing CR (${runtime})`,
    { skip: !linuxPowerShell }, (t) => {
      const parent = temp(t), original = path.join(parent, "initial");
      const neighbor = path.join(parent, "repo"), renamed = neighbor + "\r";
      for (const root of [original, neighbor]) {
        fs.mkdirSync(root);
        git(root, "init", "-q");
        hookFixture(path.join(root, "app"), runtime);
      }
      fs.renameSync(original, renamed);
      assertPowerShellRefuses(renamed, path.join(renamed, "app"), path.join(neighbor, "app"));
    });

  test(`Linux PowerShell refuses literal backslashes without disabling sh (${runtime})`,
    { skip: !linuxPowerShell }, (t) => {
      const repo = temp(t), project = path.join(repo, "outer\\inner");
      const neighbor = path.join(repo, "outer/inner");
      git(repo, "init", "-q");
      hookFixture(neighbor, runtime);
      const output = hookFixture(project, runtime);
      assertPowerShellRefuses(repo, project, neighbor);
      assert.match(output, /警告.*バックスラッシュ.*PowerShell/);
      assert.match(ok(run(project, ["doctor"], { runtime })), /警告.*バックスラッシュ.*PowerShell/);
      // Node's ESM loader rejects a physical module path containing %5C.
      // Keep the CLI outside that path, as with a linked npm installation.
      const modules = path.join(project, "node_modules");
      fs.renameSync(modules, path.join(repo, "node_modules"));
      fs.symlinkSync(path.join(repo, "node_modules"), modules);
      const [exe, args] = completionCommands(project)[2];
      const result = spawnSync(exe, args, { cwd: repo, encoding: "utf8", timeout: 30000 });
      assert.equal(ok(result).trim(), "{}");
      assert.equal(result.stderr, "");
      assert.ok(fs.existsSync(path.join(project, "_site/index.html")));
      assertNoHookWrites(neighbor);
    });
}

test("backlog cards mark precisely status --ready paths in both indexes", t => {
  let expected;
  for (const runtime of ["node", "python"]) {
    const root = temp(t);
    put(root, "okf.yml", "bundle_root: docs\n");
    put(root, "docs/index.md", "# Docs\n");
    put(root, "docs/backlog/index.md", "# Tasks\n");
    const item = (id, state, fields = "") => put(root, `docs/backlog/B-000${id}.md`,
      `---\ntype: Backlog Item\ntitle: Task ${id}\nstate: ${state}\n${fields}\n---\n`);
    item(1, "doing");
    item(2, "done", "done_at: 2024-02-29");
    item(3, "dropped");
    item(4, "done", "done_at: 2025-02-29");
    item(5, "todo", 'blocked_by: [B-0002]\nparent: B-0001\nlabels: ["<img>", ui]');
    for (const id of [6, 7, 8, 9]) item(id, "todo", `blocked_by: [B-000${[1, 3, 4, 0][id - 6]}]`);
    const ready = JSON.parse(ok(run(root, ["status", "--ready", "--format", "json"], {runtime})));
    assert.deepEqual(ready.ready.map(e => e.id), ["B-0005"]);
    ok(run(root, ["render"], {runtime}));
    for (const file of ["index.html", "backlog/index.html"]) {
      const html = fs.readFileSync(path.join(root, "_site", file), "utf8").split('<section class="backlog-progress"')[1].split("</section>")[0];
      const cards = [...html.matchAll(/<li class="backlog-card".*?<\/li>/gs)].map(m => m[0]);
      assert.deepEqual(cards.filter(c => c.includes('data-progress="着手可能"')).map(c => c.match(/<code>(.*?)<\/code>/)[1]),
        ready.ready.map(e => e.path.slice("docs/".length)));
      assert.equal(cards.filter(c => c.includes('data-progress="対応待ち"')).length, 4);
      for (const text of ["進行中", "親: B-0001", "依存: B-0003", "&lt;img&gt;", "依存先未完了", "要確認"]) assert.ok(html.includes(text), text);
      assert.ok(!html.includes("<img>"));
      if (file === "index.html") {
        expected ??= html;
        assert.equal(html, expected);
      }
    }
  }
});

test("resource impact precedes layer skip and preserves code coverage", t => {
  const repo = temp(t), root = path.join(repo, "nested");
  git(repo, "init", "-qb", "main");
  put(root, "okf.yml", "bundle_root: docs\n");
  put(root, "docs/index.md", '---\nokf_version: "0.3"\n---\n# Docs\n');
  put(root, "docs/api/a.md", "---\ntype: Reference\ncode_globs: [src/**]\nsources:\n  - {id: p, resource: '../料金%20表.csv?x#row'}\n  - {resource: '/料金%20表.csv'}\n---\n# A\n");
  put(root, "docs/b.md", "---\ntype: Reference\nsources: {resource: '/料金%20表.csv'}\n---\n# B\n");
  put(root, "docs/料金 表.csv", "old");
  git(repo, "add", "."); git(repo, "commit", "-qm", "old");
  put(root, "docs/料金 表.csv", "new");
  put(root, "src/x", "code"); put(root, "other", "missing");
  put(repo, "docs/料金 表.csv", "outside");
  for (const runtime of ["node", "python"]) {
    const result = ok(run(root, ["affected", "--base", "HEAD"], {runtime}));
    assert.match(result, /docs\/api\/a.md  <- src\/x.*出典.*料金 表.csv.*出典/);
    assert.match(result, /docs\/b.md  <- 出典/);
    assert.match(result, /未カバー:\s+other\s*$/);
    assert.equal(result.match(/docs\/api\/a.md/g).length, 1);
    assert.doesNotMatch(ok(run(root, ["affected", "--paths", "docs/料金 表.csv"], {runtime})), /出典/);
    assert.match(run(root, ["check", "--base", "HEAD"], {runtime}).stdout, /docs\/b.md  <- 出典/);
  }
});

test("resource impact follows only selected Git and its direct saved SHA", t => {
  const root = temp(t), product = temp(t), linked = temp(t);
  put(root, "okf.yml", YAML.stringify({bundle_root:"docs", code_sources:[
    {name:"app",path:product,path_env:"TEST_SELECTED_TREE"}, {name:"other",path:product}]}));
  put(root, "docs/index.md", '---\nokf_version: "0.3"\n---\n# Docs\n');
  for (const name of ["app","other"])
    put(root, `docs/${name}.md`, `---\ntype: Reference\nsources: {resource: "okf-git://${name}/a%20b.csv"}\n---\n# Test\n`);
  git(product,"init","-qb","main");
  put(product,"a b.csv","old");
  git(product,"add","."); git(product,"commit","-qm","common");
  git(product,"worktree","add","-qb","review",linked);
  put(linked,"a b.csv","review");
  git(linked,"commit","-qam","review");
  const sha = git(linked,"rev-parse","HEAD");
  put(root,".okf/source-sync.json",JSON.stringify({version:1,sources:{app:sha}}));
  put(product,"unrelated","main"); git(product,"add",".");git(product,"commit","-qm","main");
  put(linked,"a b.csv","work");
  const before = snapshot(root, ".");
  for (const runtime of ["node","python"]) {
    const args = ["affected","--source","app"];
    const opts = {runtime,env:{TEST_SELECTED_TREE:linked}};
    const result = ok(run(root,args,{runtime}));
    assert.match(result,/docs\/app.md  <- 出典.*modified/);
    assert.doesNotMatch(result,/other.md  <-/);
    assert.match(result,/未カバー:[\s\S]*a b.csv/);
    assert.doesNotMatch(ok(run(root,[...args,"--base",sha],{runtime})),/app.md  <-/);
    assert.doesNotMatch(ok(run(root,args,opts)),/app.md  <-/);
    assert.match(ok(run(root,[...args,"--include-working-tree"],opts)),/app.md  <- 出典.*unstaged/);
    const check = run(root,["check"],{runtime}).stdout;
    assert.match(check,/今回の実行では未調査.*affected --source app\n/);
    assert.match(check,/affected --source other --base/);
  }
  assert.deepEqual(snapshot(root, "."),before);
});

function impactJson(root, args, status = 0, env = {}) {
  const results = ["python", "node"].map(runtime => {
    const result = run(root, ["affected", "--json", ...args], {runtime, env});
    assert.equal(result.status, status, result.stderr);
    return JSON.parse(result.stdout);
  });
  assert.deepEqual(results[0], results[1]);
  return results[0];
}

function resources(root, values) {
  put(root, "docs/ref.md", "---\ntype: Reference\nsources: " +
    JSON.stringify(values.map(resource => ({resource}))) + "\n---\n# Review\n");
}

test("resource impact JSON retains every Git stage and distinguishes absence from exclusion", t => {
  const root = temp(t);
  git(root, "init", "-qb", "main");
  put(root, "okf.yml", "bundle_root: docs\n");
  put(root, "docs/index.md", '---\nokf_version: "0.3"\n---\n# Docs\n');
  resources(root, ["old.pdf", "new.pdf", "a.csv", "image.png", "unchanged", "A.csv", "第 2 章",
    "https://example.invalid/x?private=1", "file:///tmp/x", "../outside", "%gg", "%2fhi",
    "report*.csv", "missing.md", "%252f.txt", "link/secret.txt", "sub/path"]);
  for (const name of ["old.pdf", "a.csv", "unchanged", "%2f.txt", "report1.csv"])
    put(root, "docs/" + name, "base");
  const args = ["--base", "HEAD"];
  assert.equal(impactJson(root, args).comparison.reason, "no-head");
  git(root, "add", "."); git(root, "commit", "-qm", "base");
  const base = git(root, "rev-parse", "HEAD");
  git(root, "mv", "docs/old.pdf", "docs/new.pdf");
  put(root, "docs/a.csv", "committed");
  git(root, "commit", "-qam", "move");
  put(root, "docs/a.csv", "staged");
  git(root, "add", ".");
  git(root, "update-index", "--add", "--cacheinfo", "160000," + base + ",docs/sub");
  put(root, "docs/a.csv", "working");
  put(root, "docs/image.png", "new");
  const outside = temp(t);
  put(outside, "secret.txt", "never read this text");
  fs.symlinkSync(outside, path.join(root, "docs/link"), process.platform === "win32" ? "junction" : "dir");
  const report = impactJson(root, ["--base", base]);
  assert.equal(report.comparison.base, base);
  assert.equal(report.comparison.head, git(root, "rev-parse", "HEAD"));
  assert.deepEqual(report.uncovered, []);
  const evidence = report.documents[0].evidence;
  assert.deepEqual(evidence.slice(0, 6).map(e => e.status),
    ["deleted", "added", "modified", "untracked", "unchanged", "unresolved"]);
  assert.deepEqual(evidence[2].stages, ["committed", "staged", "unstaged"]);
  assert.deepEqual(evidence.slice(6,12).map(e => e.reason),
    ["ambiguous", "external-url", "unsupported-scheme", "outside-bundle", "invalid-encoding", "invalid-encoding"]);
  assert.deepEqual(evidence.slice(12,15).map(e => e.status), ["unresolved","unresolved","unchanged"]);
  assert.deepEqual(evidence.slice(15).map(e => e.status), ["excluded","excluded"]);
  assert.doesNotMatch(JSON.stringify(report), /never read|private=1/);
  assert.equal(impactJson(root, ["--base","bad-ref"], 1).comparison.reason, "unknown-ref");
  const shallow = temp(t);
  git(shallow, "clone", "-q", "--depth", "1", "--no-local", root, ".");
  assert.equal(impactJson(shallow, args).comparison.reason, "shallow");
  for (const index of ["# Docs", '---\nokf_version: "0.2"\n---\n# Docs']) {
    put(root, "docs/index.md", index);
    assert.deepEqual(impactJson(root, args).documents, []);
  }
});

test("resource impact JSON rejects ambiguous sources and malformed external URLs without executing them", t => {
  const root = temp(t), app = temp(t);
  git(app, "init", "-qb", "main");
  put(app, "x.csv", "base");
  git(app, "add", "."); git(app, "commit", "-qm", "base");
  put(app, "x.csv", "change");
  const config = names => put(root, "okf.yml", YAML.stringify({bundle_root:"docs",
    code_sources:names.map(name => ({name,path:app}))}));
  config(["app", "other"]);
  put(root, "docs/index.md", '---\nokf_version: "0.3"\n---\n# Docs\n');
  resources(root, ["app/x.csv","other/x.csv","unregistered/x.csv","APP/x.csv","app-/x","app:1/x",
    "a@app/x","app//x","app/./x","app/%2e%2E/x","app/x%2fy","app/%5C","app/%00",
    "app/x?f","app/x#f","app/%ff","app/x\\y"].map(x => "okf-git://" + x));
  const args = ["--source","app","--base","HEAD"];
  const report = impactJson(root, args);
  assert.deepEqual(report.uncovered, ["x.csv"]);
  const evidence = report.documents[0].evidence;
  assert.deepEqual(evidence.slice(0,3).map(e => e.status), ["modified","unverified","unresolved"]);
  assert.ok(evidence.slice(3).every(e => e.status === "excluded"));
  assert.equal(impactJson(root, ["--source","app"], 1).comparison.reason, "no-baseline");
  assert.equal(impactJson(root, ["--source","none","--base","HEAD"]).comparison.comparable, false);
  config(["app","App"]);
  assert.equal(impactJson(root, args).documents[0].evidence[0].reason, "ambiguous-source");
  for (const runtime of ["node", "python"])
    assert.doesNotMatch(run(root, ["check"], {runtime}).stdout, /affected --source (app|unregistered)/);
});

test("resource impact never sends document input to Git and never assumes a missing merge base", t => {
  const root = temp(t), app = temp(t), logs = temp(t);
  git(app,"init","-qb","main");
  put(app,"x.txt","first");
  git(app,"add","."); git(app,"commit","-qm","first");
  const base = git(app,"rev-parse","HEAD");
  git(app,"checkout","-q","--orphan","next");
  put(app,"x.txt","second");
  git(app,"commit","-qam","other");
  put(root,"okf.yml", YAML.stringify({bundle_root:"docs",code_sources:[{name:"app", path:app}]}));
  put(root,"docs/index.md",'---\nokf_version: "0.3"\n---\n# Docs\n');
  resources(root, ["okf-git://app/x.txt"]);
  assert.equal(impactJson(root,["--source","app","--base",base]).comparison.reason,"no-common-ancestor");
  for (const runtime of ["node","python"]) {
    function trace(url) {
      resources(root, [url]);
      const file = path.join(logs, runtime + ".json");
      fs.writeFileSync(file, "");
      const output = run(root,["affected","--source","app","--base","HEAD","--json"],
        {runtime, env:{GIT_TRACE2_EVENT:file.replaceAll("\\","/")}});
      assert.equal(JSON.parse(ok(output)).comparison.comparable,true);
      const calls = fs.readFileSync(file,"utf8").trim().split("\n").map(line => JSON.parse(line))
        .filter(event => event.event === "start").map(event => event.argv);
      assert.ok(calls.some(args => args.includes("ls-tree")));
      return calls;
    }
    assert.deepEqual(trace("okf-git://app/x.txt"),trace("okf-git://app/--not-an-argument"));
  }
  git(root,"init","-qb","main");
  resources(root, ["/ref.md"]);
  git(root,"add","."); git(root,"commit","-qm","first");
  const first = git(root,"rev-parse","HEAD");
  git(root,"checkout","-q","--orphan","next");
  git(root,"commit","-qm","other");
  const local = impactJson(root,["--base",first]);
  assert.equal(local.comparison.reason,"no-common-ancestor");
  assert.equal(local.documents[0].evidence[0].status,"unverified");
});

function externalResources(t) {
  const root = temp(t), app = temp(t);
  put(root, "okf.yml", YAML.stringify({bundle_root:"docs", code_sources:[{name:"app", path:app}]}));
  put(root, "docs/index.md", '---\nokf_version: "0.3"\n---\n# Docs\n');
  resources(root, ["okf-git://app/lib/x.csv", "okf-git://app/lib/new.csv"]);
  git(app, "init", "-qb", "main");
  put(app, "lib/x.csv", "base");
  put(app, "keep/y", "unchanged");
  git(app, "add", ".");
  git(app, "commit", "-qm", "base");
  const base = git(app, "rev-parse", "HEAD");
  const inspect = ref => impactJson(root, ["--source", "app", "--base", ref]).documents[0].evidence;
  return {app, base, inspect};
}

test("resource impact never probes former paths below a staged or committed gitlink", t => {
  const {app, base, inspect} = externalResources(t);
  git(app, "rm", "-q", "lib/x.csv");
  git(app, "update-index", "--add", "--cacheinfo", "160000," + base + ",lib");
  for (const committed of [false, true]) {
    if (committed) git(app, "commit", "-qm", "gitlink");
    fs.mkdirSync(path.join(app, "lib"), {recursive:true});
    const absent = inspect(base);
    const file = put(app, "lib/x.csv", "hidden");
    const present = inspect(base);
    assert.deepEqual(present, absent);
    assert.equal(present[0].current, "blocked");
    assert.ok(present.every(e => e.status === "excluded" && e.reason === "link-or-submodule"));
    fs.unlinkSync(file);
  }
});

test("resource impact uses sparse checkout index for unpopulated regular files", t => {
  const {app, base, inspect} = externalResources(t);
  put(app, "lib/x.csv", "changed");
  put(app, "lib/new.csv", "new");
  git(app, "add", ".");
  git(app, "commit", "-qm", "update");
  git(app, "sparse-checkout", "set", "--cone", "keep");
  assert.equal(git(app, "status", "--porcelain"), "");
  assert.equal(fs.existsSync(path.join(app, "lib/x.csv")), false);
  const changes = inspect(base);
  assert.deepEqual(changes.map(e => e.status), ["modified", "added"]);
  assert.ok(changes.every(e => e.current === "file" && e.stages.join() === "committed"));
  assert.ok(inspect("HEAD").every(e => e.current === "file" && e.status === "unchanged"));
  assert.equal(fs.existsSync(path.join(app, "lib")), false);
});

function affectedV1(root, args, status = 0) {
  const pair = ["node", "python"].map(runtime => {
    const r = run(root, ["affected", "--format", "json", ...args], {runtime});
    assert.equal(r.status, status, r.stderr + r.stdout);
    assert.equal(r.stderr, "");
    assert.doesNotMatch(r.stdout, /PRIVATE|https?:|git@|fatal:|diff --git/);
    const data = JSON.parse(r.stdout);
    assert.equal(data.schema_version, 1);
    for (const diagnostic of data.diagnostics) {
      assert.ok(diagnostic.message);
      delete diagnostic.message;
    }
    return data;
  });
  assert.deepEqual(...pair);
  return pair[0];
}

test("affected v1 paths, every pattern, exclusions and private inputs without Git", t => {
  const root = temp(t);
  put(root, "okf.yml", 'bundle_root: docs\nlayer_map:\n  - {glob: "dist/**", layer: skip}\n  - {glob: "**", layer: api}\n');
  for (const name of ["b", "a"])
    put(root, "docs/"+name+".md", document('verified: []\n', "PRIVATE")
      .replace("[src/**]", '["src/**", "src/*.js", "src/**"]'));
  const before = snapshot(root, ".");
  const file = "src/第 1,2.js";
  const args = ["--paths", file, "dist/x", "lib/q", file, "lib/q", "dist/x"];
  const data = affectedV1(root, args);
  assert.deepEqual(data.documents, ["docs/a.md", "docs/b.md"].map(path =>
    ({path, matches:[{path:file, patterns:["src/**","src/*.js"]}]})));
  assert.deepEqual(data.uncovered_paths, ["lib/q"]);
  assert.deepEqual(data.excluded_paths, ["dist/x"]);
  assert.equal(data.comparison.head_sha, null);
  assert.equal(data.comparison.status, "resolved");
  const hidden = affectedV1(root, ["--paths", "/PRIVATE", "C:\\PRIVATE", "git@host:PRIVATE", "host:PRIVATE", "https://host/PRIVATE"]);
  assert.equal(hidden.comparison.status, "partial");
  assert.deepEqual(hidden.uncovered_paths, []);
  for (const runtime of ["node","python"]) {
    const text = ok(run(root, ["affected", ...args], {runtime}));
    assert.equal(ok(run(root, ["affected", ...args, "--format", "text"], {runtime})), text);
  }
  assert.deepEqual(snapshot(root, "."), before);
});

test("affected v1 pins local comparisons and retains source-only and combined evidence", t => {
  const root = temp(t);
  git(root, "init", "-qb", "main");
  put(root, "okf.yml", "bundle_root: docs\n");
  put(root, "docs/index.md", '---\nokf_version: "0.3"\n---\n# Docs\n');
  resources(root, ["ref.csv", "https://host/PRIVATE"]);
  put(root, "docs/both.md", document("sources: [{resource: ref.csv}, {resource: ref.csv}]\n"));
  put(root, "docs/ref.csv", "a");
  put(root, "src/old", "PRIVATE");
  assert.equal(affectedV1(root, []).comparison.status, "partial");
  git(root, "add", "."); git(root, "commit", "-qm", "base");
  const base = git(root,"rev-parse","HEAD");
  const zero = affectedV1(root, []);
  assert.deepEqual(zero.comparison, {mode:"base",base_ref:"main",base_sha:base,head_sha:base,
    merge_base_sha:base,include_working_tree:true,status:"resolved"});
  assert.deepEqual(zero.documents, []);
  git(root, "mv", "src/old", "src/new");
  put(root, "docs/ref.csv", "PRIVATE");
  git(root, "commit", "-qam", "move");
  const next = git(root,"rev-parse","HEAD");
  put(root, "src/staged", "staged"); git(root, "add", "src");
  put(root, "src/new", "unstaged"); put(root, "src/untracked", "untracked");
  const args = ["--base", base];
  const before = git(root,"status","--porcelain");
  const result = affectedV1(root, args);
  const legacy = impactJson(root, args);
  assert.deepEqual(result.documents.map(d => d.path), ["docs/both.md","docs/ref.md"]);
  assert.deepEqual(result.documents[0].matches.map(m => m.path), ["src/new","src/old","src/staged","src/untracked"]);
  assert.deepEqual(result.documents[1].matches, []);
  for (const [i, doc] of result.documents.entries())
    assert.deepEqual(doc.sources, legacy.documents[i].evidence.filter(e => e.kind === "source"));
  assert.equal(git(root,"status","--porcelain"), before);
  git(root, "checkout", "-qb", "other", base, "-f");
  const ahead = affectedV1(root, ["--base","main"]);
  assert.equal(ahead.comparison.status,"partial");
  assert.deepEqual(ahead.diagnostics, [{code:"BASE_AHEAD_OF_HEAD",severity:"warning"}]);
  git(root,"commit","--allow-empty","-qm","branch");
  const head = git(root,"rev-parse","HEAD");
  assert.deepEqual(affectedV1(root, []).comparison, {mode:"base",base_ref:"main",base_sha:next,
    merge_base_sha:base,head_sha:head,include_working_tree:true,status:"resolved"});
  const unrelated = git(root,"commit-tree","HEAD^{tree}","-m","disjoint");
  assert.equal(affectedV1(root, ["--base",unrelated]).comparison.status,"partial");
  assert.equal(affectedV1(root, ["--base","https://host/PRIVATE"],1).comparison.status,"unresolved");
});

test("affected v1 external saved SHA compares directly and explicit failures still exit zero", t => {
  const root = temp(t), app = temp(t);
  put(root,"okf.yml",YAML.stringify({bundle_root:"docs",code_sources:[
    {name:"app",path:app},{name:"missing",path:"PRIVATE"}]}));
  put(root,"docs/app.md",document().replace("[src/**]", '["app:docs/**"]'));
  git(app,"init","-qb","main");
  put(app,"docs/code","a"); git(app,"add","."); git(app,"commit","-qm","base");
  const first = git(app,"rev-parse","HEAD");
  put(app,"docs/code","PRIVATE"); git(app,"commit","-qam","second");
  const saved = git(app,"rev-parse","HEAD");
  git(app,"checkout","-q",first);
  const args = ["--source","app"];
  assert.equal(affectedV1(root,args,1).comparison.status,"unresolved");
  const state = sha => put(root,".okf/source-sync.json",JSON.stringify({version:1,sources:{app:sha}}));
  state("1".repeat(40));
  assert.equal(affectedV1(root,args,1).diagnostics[0].code,"BASELINE_UNAVAILABLE");
  state(saved); put(app,"docs/untracked","PRIVATE");
  const before = snapshot(root,".");
  const direct = affectedV1(root,args);
  assert.deepEqual(direct.comparison,{mode:"synced",base_ref:null,base_sha:saved,head_sha:first,
    merge_base_sha:null,include_working_tree:false,status:"resolved"});
  assert.equal(direct.source,"app");
  assert.deepEqual(direct.documents[0].matches,[{path:"docs/code",patterns:["app:docs/**"]}]);
  const working = affectedV1(root,[...args,"--include-working-tree"]);
  assert.equal(working.comparison.include_working_tree,true);
  assert.equal(working.documents[0].matches.length,2);
  const explicit = affectedV1(root,[...args,"--base","main"]);
  assert.equal(explicit.comparison.status,"partial");
  assert.equal(explicit.comparison.merge_base_sha,first);
  assert.deepEqual(explicit.documents[0].matches,[{path:"docs/untracked",patterns:["app:docs/**"]}]);
  const unrelated = git(app,"commit-tree","HEAD^{tree}","-m","disjoint");
  for (const [name,ref,code] of [["unknown","main","SOURCE_NOT_REGISTERED"],["missing","main","SOURCE_UNAVAILABLE"],
    ["app","bad","BASE_NOT_FOUND"],["app",unrelated,"MERGE_BASE_UNAVAILABLE"]]) {
    const failed = affectedV1(root,["--source",name,"--base",ref]);
    assert.equal(failed.comparison.status,"unresolved");
    assert.deepEqual(failed.diagnostics,[{code,severity:"warning"}]);
  }
  assert.deepEqual(snapshot(root,"."),before);
});

test("affected glob parity for literal brackets and a non-BMP character", t => {
  const root = temp(t);
  git(root, "init", "-qb", "main");
  put(root, "okf.yml", "bundle_root: docs\n");
  put(root, "docs/index.md", '---\nokf_version: "0.3"\n---\n# Docs\n');
  resources(root, ["ref.csv"]);
  put(root, "docs/ref.csv", "original");
  const literal = "src/[id].js", emoji = "src/😀.js", uncovered = "lib/other.js";
  function setPatterns(patterns) {
    put(root, "docs/globs.md", document().replace("[src/**]", JSON.stringify(patterns)));
  }
  setPatterns([literal, "src/?.js"]);
  git(root, "add", ".");
  git(root, "commit", "-qm", "baseline");
  put(root, literal, "literal");
  put(root, emoji, "non-BMP");
  put(root, uncovered, "uncovered");
  put(root, "docs/ref.csv", "changed");
  for (const extra of [[], ["src/**"]]) {
    setPatterns([literal, "src/?.js", ...extra]);
    for (const args of [["--paths", literal, emoji, uncovered], ["--base", "HEAD"]]) {
      const data = affectedV1(root, args);
      assert.deepEqual(data.documents[0], {path:"docs/globs.md", matches:[
        {path:literal, patterns:[...extra, literal]},
        {path:emoji, patterns:[...extra, "src/?.js"]},
      ]});
      assert.ok(data.uncovered_paths.includes(uncovered));
      const legacy = impactJson(root, args);
      assert.deepEqual(legacy.documents[0].evidence, [literal, emoji].map(path => ({kind:"code", path})));
      if (args[0] === "--base") {
        assert.equal(data.documents[1].path, "docs/ref.md");
        assert.deepEqual(data.documents[1].sources, legacy.documents[1].evidence);
      }
      for (const runtime of ["node","python"]) {
        const result = ok(run(root, ["affected", ...args], {runtime}));
        assert.ok(result.includes(literal) && result.includes(emoji) && result.includes(uncovered));
        const check = run(root, ["check", ...args], {runtime});
        assert.equal(check.status, 1);
        assert.ok(check.stdout.includes(literal) && check.stdout.includes(emoji));
      }
    }
  }
});

test("affected v1 applies layer skip to a non-BMP character", t => {
  const root = temp(t);
  git(root, "init", "-qb", "main");
  put(root, "okf.yml", 'bundle_root: docs\nlayer_map:\n  - {glob: "src/?.js", layer: skip}\n  - {glob: "**", layer: api}\n');
  put(root, "docs/api.md", document());
  git(root, "add", ".");
  git(root, "commit", "-qm", "baseline");
  const skipped = "src/😀.js", covered = "src/ab.js";
  put(root, skipped, "skipped");
  put(root, covered, "covered");
  for (const args of [["--paths", skipped, covered], ["--base", "HEAD"]]) {
    const result = affectedV1(root, args);
    assert.equal(result.comparison.status, "resolved");
    assert.deepEqual(result.excluded_paths, [skipped]);
    assert.deepEqual(result.uncovered_paths, []);
    assert.deepEqual(result.documents, [
      {path:"docs/api.md", matches:[{path:covered, patterns:["src/**"]}]},
    ]);
  }
});

test("lint JSON v1 preserves exit and baseline semantics without exposing raw diagnostics", t => {
  const root = temp(t);
  put(root, "okf.yml", "bundle_root: docs\n");
  put(root, "docs/index.md", "# Index\n");
  ok(run(root, ["index", "--write"]));
  function json(args, exit) {
    const before = snapshot(root, ".");
    const results = ["node", "python"].map(runtime => {
      const result = run(root, ["lint", "--format", "json", ...args], {runtime});
      assert.equal(result.status, exit, result.stdout + result.stderr);
      assert.equal(result.stderr, "");
      assert.doesNotMatch(result.stdout, /SECRET|https?:|fatal:/);
      return JSON.parse(result.stdout);
    });
    assert.deepEqual(results[0], results[1]);
    assert.deepEqual(snapshot(root, "."), before);
    return results[0];
  }
  const clean = {schema_version:1, status:"passed", scope:"lint-0.2",
    counts:{error:0, warning:0}, diagnostics:[]};
  assert.deepEqual(json([], 0), clean);
  put(root, "docs/log.md", "# Log\n\n## SECRET\n\n## SECRET\n");
  const warnings = json([], 0);
  assert.equal(warnings.status, "needs_review");
  assert.deepEqual(warnings.counts, {error:0, warning:2});
  assert.deepEqual(warnings.diagnostics.map(({code,severity,path,line}) => ({code,severity,path,line})),
    [3,5].map(line => ({code:"L8", severity:"warning", path:"docs/log.md", line})));
  assert.deepEqual(json(["--strict"], 1), warnings);
  ok(run(root, ["lint", "--write-baseline", "warnings.json"]));
  assert.deepEqual(json(["--baseline", "warnings.json"], 0), clean);
  put(root, "docs/log.md", "# Log\n\n## SECRET\n\n## SECRET\n\n## SECRET\n");
  assert.deepEqual(json(["--baseline", "warnings.json"], 1).counts, {error:0, warning:1});
  put(root, "docs/fault.md", "# SECRET\n");
  assert.ok(json(["--baseline", "warnings.json"], 1).diagnostics.some(d => d.code === "L1"));
  for (const baseline of ["SECRET.json", "okf.yml"]) {
    const failed = json(["--baseline", baseline], 1);
    assert.equal(failed.status, "unavailable");
    assert.equal(failed.counts, null);
    assert.equal(failed.diagnostics[0].code, "BASELINE_UNAVAILABLE");
  }
  for (const runtime of ["node", "python"]) {
    const args = ["lint", "--baseline", "warnings.json"];
    const original = run(root, args, {runtime});
    const explicit = run(root, [...args, "--format", "text"], {runtime});
    assert.deepEqual([explicit.status, explicit.stdout, explicit.stderr],
      [original.status, original.stdout, original.stderr]);
    assert.match(original.stdout, /SECRET/);
    const before = snapshot(root, ".");
    const rejected = run(root, ["lint", "--format", "json", "--write-baseline", "new.json"], {runtime});
    assert.equal(rejected.status, 2);
    assert.match(rejected.stderr, /--write-baseline/);
    assert.deepEqual(snapshot(root, "."), before);
  }

  put(root, "docs/index.md", '---\nokf_version: "0.3"\n---\n# Index\n');
  const project = json(["--project"], 1);
  assert.equal(project.scope, "lint-0.3-project");
  assert.ok(project.diagnostics.some(d => d.code === "L13" && d.line === null));
  put(root, "okf.yml", "bundle_root: [https://host/SECRET\n");
  const failed = json([], 1);
  assert.equal(failed.status, "unavailable");
  assert.equal(failed.scope, null);
  assert.equal(failed.diagnostics[0].code, "LINT_UNAVAILABLE");
});

test("lint JSON rejects malformed UTF-8 without changing text decoding", t => {
  const root = temp(t);
  put(root, "okf.yml", "bundle_root: docs\n");
  put(root, "docs/index.md", "# Index\n");
  ok(run(root, ["index", "--write"]));
  put(root, "docs/log.md", Buffer.concat([Buffer.from("# Log\n\n"), Buffer.from([0xff, 10])]));
  for (const runtime of ["node", "python"]) {
    const result = run(root, ["lint", "--format", "json"], {runtime});
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.equal(result.stderr, "");
    const report = JSON.parse(result.stdout);
    assert.equal(report.status, "unavailable");
    assert.equal(report.counts, null);
    assert.equal(report.diagnostics[0].code, "LINT_UNAVAILABLE");
  }
  assert.equal(run(root, ["lint"], {runtime:"node"}).status, 0);
});

test("lint JSON omits a literal backslash filename without attributing it to a nested file",
  {skip:process.platform === "win32"}, t => {
    const root = temp(t);
    put(root, "okf.yml", "bundle_root: docs\n");
    put(root, "docs/index.md", "# Index\n");
    put(root, "docs/foo/bar.md", document());
    put(root, "src/covered.js", "");
    put(root, "docs/foo\\bar.md", "# Missing frontmatter\n");
    ok(run(root, ["index", "--write"]));
    for (const runtime of ["node", "python"]) {
      const result = run(root, ["lint", "--format", "json"], {runtime});
      assert.equal(result.status, 1);
      assert.equal(result.stderr, "");
      const errors = JSON.parse(result.stdout).diagnostics.filter(d => d.code === "L1");
      assert.deepEqual(errors.map(d => [d.path, d.line]), [[null, 1]]);
    }
  });

function checkV1(root, args, exit) {
  const before = snapshot(root);
  const state = git(root, "status", "--porcelain");
  const reports = ["node", "python"].map(runtime => {
    const result = run(root, ["check", "--format", "json", ...args], {runtime});
    assert.equal(result.status, exit, result.stdout + result.stderr);
    assert.equal(result.stderr, "");
    assert.doesNotMatch(result.stdout, /SECRET|https?:|fatal:/);
    const report = JSON.parse(result.stdout);
    assert.equal(report.schema_version, 1);
    assert.deepEqual(Object.keys(report.checks), ["affected", "lint", "render", "stale"]);
    for (const item of [...report.diagnostics, ...(report.checks.affected.result?.diagnostics ?? [])])
      delete item.message;
    const text = run(root, ["check", ...args], {runtime});
    assert.equal(text.status, exit);
    const explicit = run(root, ["check", "--format", "text", ...args], {runtime});
    assert.deepEqual([explicit.status, explicit.stdout, explicit.stderr], [text.status, text.stdout, text.stderr]);
    return report;
  });
  assert.deepEqual(reports[0], reports[1]);
  assert.deepEqual(snapshot(root), before);
  assert.equal(git(root, "status", "--porcelain"), state);
  return reports[0];
}

test("check JSON v1 distinguishes skipped, empty, candidate, uncovered, partial and unresolved comparisons", t => {
  const root = temp(t);
  git(root, "init", "-qb", "main");
  put(root, "okf.yml", 'bundle_root: docs\nlayer_map:\n  - {glob: "docs/**", layer: skip}\n  - {glob: "okf.yml", layer: skip}\n  - {glob: "**", layer: shared}\n');
  put(root, "docs/index.md", "# Docs\n");
  put(root, "docs/guide.md", document().replace("layer: api", "layer: shared"));
  put(root, "src/a.js", "test");
  ok(run(root, ["index", "--write"]));
  const noBase = checkV1(root, [], 0);
  assert.equal(noBase.status, "passed");
  assert.deepEqual(noBase.checks.affected, {status:"skipped", reason:"NO_COMPARISON_REQUESTED", result:null});
  assert.ok(noBase.checks.stale.result.notices > 0);
  assert.equal(checkV1(root, ["--base", "main"], 0).checks.affected.reason, "PARTIAL_COMPARISON");
  git(root, "add", ".");
  git(root, "commit", "-qm", "initial");
  const empty = checkV1(root, ["--base","HEAD"], 1);
  assert.equal(empty.checks.affected.status, "passed");
  assert.deepEqual(empty.checks.affected.result.documents, []);
  assert.ok(empty.checks.stale.result.pending > 0);
  const paths = ["--paths", "src/a.js", "lib/missing"];
  const affected = affectedV1(root, paths);
  const uncovered = checkV1(root, paths, 1).checks.affected;
  assert.equal(uncovered.reason, "UNCOVERED_PATHS");
  assert.deepEqual(uncovered.result, affected);
  assert.equal(checkV1(root, ["--paths", "src/a.js"], 1).checks.affected.status, "passed");
  const missing = checkV1(root, ["--base","https://example.invalid/SECRET"], 1);
  assert.equal(missing.status, "unavailable");
  assert.equal(missing.checks.affected.reason, "AFFECTED_UNAVAILABLE");
  for (const name of ["lint","render","stale"])
    assert.deepEqual(missing.checks[name], {status:"skipped", reason:"PREVIOUS_STAGE_UNAVAILABLE", result:null});
  assert.equal(fs.existsSync(path.join(root, "_site")), false);
});

test("check JSON v1 reuses lint and reports rendering warnings without exposing their URLs", t => {
  const root = temp(t);
  git(root, "init", "-qb", "main");
  put(root, "okf.yml", "bundle_root: docs\n");
  put(root, "docs/index.md", "# Docs\n");
  put(root, "docs/guide.md", document("", "# Example\n\n[broken](missing.md?SECRET=test)\n"));
  put(root, "src/a.js", "test");
  ok(run(root, ["index", "--write"]));
  const report = checkV1(root, [], 1);
  assert.equal(report.checks.lint.status, "needs_review");
  const lint = JSON.parse(run(root, ["lint", "--strict", "--project", "--format", "json"]).stdout);
  assert.deepEqual(report.checks.lint.result, lint);
  assert.equal(report.checks.render.reason, "RENDER_WARNINGS");
  assert.ok(report.checks.render.result.warnings > 0);
  assert.equal(report.checks.stale.status, "passed");
  assert.equal(fs.existsSync(path.join(root, "_site")), false);
});

test("check JSON v1 skips freshness after rendering cannot start", {skip:process.platform === "win32"}, t => {
  const root = temp(t), outside = temp(t);
  git(root, "init", "-qb", "main");
  put(root, "okf.yml", "bundle_root: docs\n");
  put(root, "docs/index.md", "# Docs\n");
  ok(run(root, ["index", "--write"]));
  fs.symlinkSync(outside, path.join(root, "_site"), "dir");
  const report = checkV1(root, [], 1);
  assert.equal(report.checks.lint.status, "passed");
  assert.equal(report.checks.render.reason, "RENDER_UNAVAILABLE");
  assert.equal(report.checks.stale.reason, "PREVIOUS_STAGE_UNAVAILABLE");
  assert.deepEqual(fs.readdirSync(outside), []);
});

test("check JSON v1 stops at lint when a document is malformed UTF-8", t => {
  const root = temp(t);
  put(root, "okf.yml", "bundle_root: docs\n");
  put(root, "docs/index.md", "# Docs\n");
  ok(run(root, ["index", "--write"]));
  put(root, "docs/log.md", Buffer.from([0xff, 10]));
  for (const runtime of ["node", "python"]) {
    const result = run(root, ["check", "--format", "json"], {runtime});
    assert.equal(result.status, 1);
    assert.equal(result.stderr, "");
    const report = JSON.parse(result.stdout);
    assert.equal(report.status, "unavailable");
    assert.equal(report.checks.lint.reason, "LINT_UNAVAILABLE");
    assert.equal(report.checks.render.reason, "PREVIOUS_STAGE_UNAVAILABLE");
    assert.equal(report.checks.stale.reason, "PREVIOUS_STAGE_UNAVAILABLE");
  }
});

test("check JSON v1 reports malformed setting types at the owning stage", t => {
  const root = temp(t);
  put(root, "okf.yml", "bundle_root: docs\n");
  put(root, "docs/index.md", "# Docs\n");
  ok(run(root, ["index", "--write"]));
  for (const [setting, code] of [
    ["stale: 1", "STALE_UNAVAILABLE"],
    ['stale: ["SECRET"]', "STALE_UNAVAILABLE"],
    ['stale: {draft_days: "SECRET"}', "STALE_UNAVAILABLE"],
    ["stale: {draft_days: false}", "STALE_UNAVAILABLE"],
    ["stale: {scaffold_hashes: []}", "STALE_UNAVAILABLE"],
    ["exclude: 1", "CHECK_UNAVAILABLE"],
    ['exclude: ["docs/**", 1]', "CHECK_UNAVAILABLE"],
    ["reserved: 1", "CHECK_UNAVAILABLE"],
    ["backlog: 1", "CHECK_UNAVAILABLE"],
  ]) {
    put(root, "okf.yml", "bundle_root: docs\n" + setting + "\n");
    const before = snapshot(root, ".");
    const results = ["node", "python"].map(runtime => {
      const result = run(root, ["check", "--format", "json"], {runtime});
      assert.equal(result.status, 1, result.stdout + result.stderr);
      assert.equal(result.stderr, "");
      assert.doesNotMatch(result.stdout, /SECRET|AttributeError|TypeError/);
      return JSON.parse(result.stdout);
    });
    assert.deepEqual(results[0], results[1]);
    const report = results[0];
    assert.equal(report.status, "unavailable");
    assert.equal(report.diagnostics[0].code, code);
    if (code === "STALE_UNAVAILABLE") {
      assert.equal(report.checks.lint.status, "passed");
      assert.equal(report.checks.render.status, "passed");
      assert.deepEqual(report.checks.stale, {status:"unavailable", reason:code, result:null});
    } else {
      assert.ok(Object.values(report.checks).every(stage =>
        stage.status === "skipped" && stage.reason === "PREVIOUS_STAGE_UNAVAILABLE"));
    }
    assert.deepEqual(snapshot(root, "."), before);
  }
  put(root, "okf.yml", "bundle_root: docs\nstale: 1\n");
  assert.equal(run(root, ["check"], {runtime:"node"}).status, 0);
  assert.equal(run(root, ["check"], {runtime:"python"}).status, 1);
});

test("check JSON v1 stops at the owning stage for invalid settings across the pipeline", t => {
  const root = temp(t);
  git(root, "init", "-qb", "main");
  put(root, "okf.yml", "bundle_root: docs\n");
  put(root, "docs/index.md", "# Docs\n");
  ok(run(root, ["index", "--write"]));

  for (const [setting, stage, args] of [
    ["layer_map: 1", "affected", ["--paths", "src/test.js"]],
    ['layer_map: [{glob: "src/[z-a]", layer: shared}]', "affected", ["--paths", "src/test.js"]],
    ['layer_map: [{glob: ["SECRET"], layer: shared}]', "affected", ["--paths", "src/test.js"]],
    ["reserved: null", null, []],
    ["statuses: null", null, []],
    ["layers: null", null, []],
    ["backlog: null", null, []],
    ['backlog: {state_order: "SECRET"}', "lint", []],
    ['layer_dirs: ["SECRET"]', "render", []],
    ["stale: false", "stale", []],
  ]) {
    put(root, "okf.yml", "bundle_root: docs\n" + setting + "\n");
    const before = snapshot(root);
    const results = ["node", "python"].map(runtime => {
      const result = run(root, ["check", "--format", "json", ...args], {runtime});
      assert.equal(result.status, 1, result.stderr + result.stdout);
      assert.equal(result.stderr, "");
      assert.doesNotMatch(result.stdout, /SECRET|Traceback|TypeError/);
      return JSON.parse(result.stdout);
    });
    assert.deepEqual(results[0], results[1]);
    const report = results[0], code = (stage ?? "check").toUpperCase() + "_UNAVAILABLE";
    assert.equal(report.status, "unavailable");
    assert.equal(report.diagnostics[0].code, code);
    const stages = ["affected", "lint", "render", "stale"];
    if (stage) {
      assert.deepEqual(report.checks[stage], {status:"unavailable", reason:code, result:null});
      for (const name of stages.slice(0, stages.indexOf(stage)))
        assert.equal(report.checks[name].status, name === "affected" ? "skipped" : "passed");
    }
    for (const name of stages.slice(stages.indexOf(stage) + 1))
      assert.deepEqual(report.checks[name], {status:"skipped", reason:"PREVIOUS_STAGE_UNAVAILABLE", result:null});
    assert.deepEqual(snapshot(root), before);
    assert.equal(fs.existsSync(path.join(root,"_site")), false);
  }
});
