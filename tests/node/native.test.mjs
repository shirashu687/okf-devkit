import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import YAML from "yaml";
import vm from "node:vm";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import {
  Bundle,
  parseYaml,
  scalar,
  matches,
  timestamp,
  write,
} from "../../src/node/core.mjs";
import {
  cli,
  document,
  git,
  init,
  ok,
  put,
  repo,
  run,
  snapshot,
  temp,
} from "./helpers.mjs";

test("stable CLI imports silently and shares main with the relocated implementation", async () => {
  const legacy = await import("../../node/cli.mjs");
  const implementation = await import("../../src/node/cli.mjs");
  assert.equal(legacy.main, implementation.main);
  const imported = spawnSync(process.execPath, ["--input-type=module", "-e",
    "await import('./node/cli.mjs');"], { cwd: repo, encoding: "utf8" });
  assert.equal(imported.status, 0, imported.stderr);
  assert.equal(imported.stdout, "");
  assert.equal(imported.stderr, "");
  const args = ["--help"];
  const oldHelp = spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });
  const newHelp = spawnSync(process.execPath, [path.join(repo, "src/node/cli.mjs"), ...args], { encoding: "utf8" });
  assert.equal(oldHelp.status, 0, oldHelp.stderr);
  assert.equal(newHelp.status, 0, newHelp.stderr);
  assert.equal(oldHelp.stdout, newHelp.stdout);
});

test("Node alone initializes, indexes, lints, creates docs, reports and renders", (t) => {
  const root = temp(t),
    noPython = { env: { PATH: "" } };
  ok(run(root, ["init", "--layer", "api=src/**"], noPython));
  put(root, "src/main.js", "export const n = 1;");
  const backlog = ok(
    run(
      root,
      ["new", "backlog", "--title", "Node support", "--slug", "node-support"],
      noPython,
    ),
  ).trim();
  put(root, backlog, fs.readFileSync(path.join(root, backlog), "utf8").replace(/<[^<>\n]+>/g, "Fixture content"));
  ok(
    run(
      root,
      [
        "new",
        "doc",
        "--title",
        "Example",
        "--layer",
        "api",
        "--type",
        "Reference",
        "--code-globs",
        "src/**",
        "--slug",
        "example",
      ],
      noPython,
    ),
  );
  put(root, "docs/api/example.md", document());
  ok(run(root, ["index", "--write"], noPython));
  ok(run(root, ["index", "--check"], noPython));
  ok(run(root, ["lint", "--strict"], noPython));
  assert.equal(
    JSON.parse(ok(run(root, ["status", "--format", "json"], noPython))).total,
    1,
  );
  assert.match(
    ok(run(root, ["affected", "--paths", "src/main.js"], noPython)),
    /docs\/api\/example.md/,
  );
  assert.equal(
    JSON.parse(ok(run(root, ["stale", "--format", "json"], noPython))).some(
      (r) => r.kind === "unverified",
    ),
    true,
  );
  assert.equal(ok(run(root, ["render", "--hook"], noPython)).trim(), "{}");
  const before = snapshot(root),
    mtime = fs.statSync(path.join(root, "_site/index.html")).mtimeMs;
  ok(run(root, ["render", "--hook"], noPython));
  assert.deepEqual(snapshot(root), before);
  assert.equal(fs.statSync(path.join(root, "_site/index.html")).mtimeMs, mtime);
});
test("index preflights every marker and never partially writes", (t) => {
  const root = temp(t);
  init(root);
  ok(run(root, ["index", "--write"]));
  const index = path.join(root, "docs/api/index.md");
  fs.appendFileSync(index, "\n<!-- okf:auto:start -->\n");
  put(root, "docs/example.md", document());
  const before = snapshot(root);
  assert.equal(run(root, ["index", "--write"]).status, 1);
  assert.deepEqual(snapshot(root), before);
  assert.equal(run(root, ["lint"]).status, 1);
});
test("log baseline, commit routing, Unicode rename and idempotence", (t) => {
  const root = temp(t);
  init(root);
  put(root, "src/旧.js", "old");
  git(root, "add", ".");
  git(root, "commit", "-qm", "feat: first");
  git(root, "mv", "src/旧.js", "src/新.js");
  git(root, "commit", "-qam", "feat: rename (#12)");
  ok(run(root, ["log", "--write"]));
  const log = fs.readFileSync(path.join(root, "docs/api/log.md"), "utf8");
  assert.match(log, /rename/);
  assert.match(log, /first/);
  ok(run(root, ["log", "--write"]));
  assert.equal(
    fs.readFileSync(path.join(root, "docs/api/log.md"), "utf8"),
    log,
  );
  fs.appendFileSync(path.join(root, "docs/api/log.md"), "- Manual entry.\n");
  const before = snapshot(root);
  assert.equal(run(root, ["log", "--write"]).status, 1);
  assert.deepEqual(snapshot(root), before);
  assert.equal(run(root, ["log", "--range", "no-such-ref"]).status, 1);
});
test("resource globs support explicit dot files without traversing unrelated trees", (t) => {
  const root = temp(t);
  init(root);
  put(root, "src/main.js", "main");
  put(root, "src/deep/other.js", "other");
  put(root, "src/.hidden.js", "hidden");
  put(root, "src/.hidden/private.js", "private");
  const bundle = new Bundle(root);
  assert.deepEqual(bundle.resources("src/*.js"), ["src/main.js"]);
  assert.deepEqual(bundle.resources("src/**/*.js"), [
    "src/deep/other.js",
    "src/main.js",
  ]);
  assert.deepEqual(bundle.resources("src/.*.js"), ["src/.hidden.js"]);
  assert.deepEqual(bundle.resources("src/.hidden/*.js"), [
    "src/.hidden/private.js",
  ]);
});

test("YAML 1.1 booleans, dates, nested metadata and safe scalar quoting", () => {
  assert.deepEqual(
    parseYaml("yes: no\nd: 2026-01-01\nt: 2026-01-01T00:00:00Z\ntags: [a, b]"),
    {
      true: false,
      d: "2026-01-01",
      t: "2026-01-01T00:00:00Z",
      tags: ["a", "b"],
    },
  );
  for (const value of [
    "true",
    "2026-01-01",
    "12",
    "a: b",
    'say "hi"',
    "abc",
    "C:\\x",
    "quoted # text",
  ])
    assert.equal(parseYaml(`title: ${scalar(value)}`).title, value);
  assert.throws(() => parseYaml("x: [unclosed"));
  assert.throws(() => parseYaml("x: &loop [*loop]"));
  assert.throws(() => parseYaml("at: 2026-02-30T00:00:00Z"));
  assert.throws(() => parseYaml("at: 2026-01-01T24:00:00Z"));
  assert.equal(timestamp("2026-01-01T24:00:00Z"), null);
  assert.equal(matches("src/a/b.js", "src/**/*.js"), true);
  assert.equal(matches("src/a.js", "src/**/*.js"), true);
  assert.equal(matches("src/a.js", "src/[!b].js"), true);
});
test("new and init reject traversal and do not overwrite files", (t) => {
  const root = temp(t);
  init(root);
  const before = snapshot(root);
  for (const args of [
    [
      "new",
      "doc",
      "--title",
      "X",
      "--layer",
      "api",
      "--type",
      "Reference",
      "--code-globs",
      "src/**",
      "--dir",
      "../escape",
    ],
    ["new", "backlog", "--title", "X", "--slug", "../escape"],
    ["init", "--bundle-root", "../outside"],
    ["init", "--layer", "x=src/**:..\\escape"],
  ])
    assert.notEqual(run(root, args).status, 0);
  assert.deepEqual(snapshot(root), before);
  ok(
    run(root, [
      "new",
      "doc",
      "--title",
      "X",
      "--layer",
      "api",
      "--type",
      "Reference",
      "--code-globs",
      "src/**",
    ]),
  );
  assert.equal(
    run(root, [
      "new",
      "doc",
      "--title",
      "X",
      "--layer",
      "api",
      "--type",
      "Reference",
      "--code-globs",
      "src/**",
    ]).status,
    1,
  );
  assert.equal(run(root, ["render", "--output", "../outside"]).status, 1);
});
test("render links, escaped HTML, Mermaid, owned cleanup and check mode", (t) => {
  const root = temp(t);
  init(root);
  put(root, "src/main.js", "ok");
  put(
    root,
    "docs/api/example.md",
    document(
      "related: [/api/other.md]\n",
      "# Example\n\n[Other](other.md#heading)\n\n<script>alert(1)</script>\n\n```mermaid\ngraph TD; A-->B\n```\n\n## Heading\n## Heading\n## Three\n",
    ),
  );
  put(root, "docs/api/other.md", document("", "# Other\n"));
  ok(run(root, ["index", "--write"]));
  const before = snapshot(root);
  ok(run(root, ["render", "--check"]));
  assert.deepEqual(snapshot(root), before);
  ok(run(root, ["render", "--output", "_site"]));
  const html = fs.readFileSync(
    path.join(root, "_site/api/example.html"),
    "utf8",
  );
  assert.match(html, /other.html#heading/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /class="mermaid"/);
  assert.match(html, /id="heading-2"/);
  put(root, "_site/user.html", "user owned");
  fs.unlinkSync(path.join(root, "docs/api/other.md"));
  ok(run(root, ["render", "--output", "_site"]));
  assert.equal(fs.existsSync(path.join(root, "_site/api/other.html")), false);
  assert.equal(
    fs.readFileSync(path.join(root, "_site/user.html"), "utf8"),
    "user owned",
  );
  assert.equal(
    run(root, ["render", "--hook", "--output", "../outside"]).status,
    1,
  );
});
test("gate returns 2 once per fingerprint and fails closed for operational errors", (t) => {
  const root = temp(t);
  init(root);
  put(root, "docs/bad.md", "# Missing metadata");
  const args = ["sync", "--gate", "--session-id", "native-test"];
  assert.equal(run(root, args).status, 2);
  assert.equal(run(root, args).status, 0);
  put(root, "docs/another.md", "# Also missing metadata");
  assert.equal(run(root, args).status, 2);
  assert.equal(
    run(root, ["sync", "--gate", "--config", "missing.yml"]).status,
    2,
  );
});
test("gate stdin without EOF is bounded", async (t) => {
  const root = temp(t);
  init(root);
  put(root, "docs/bad.md", "# Missing metadata");
  const start = Date.now();
  const result = await new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [cli, "--root", root, "sync", "--gate"],
      {
        stdio: ["pipe", "ignore", "pipe"],
        windowsHide: true,
        env: { ...process.env, CLAUDE_SESSION_ID: "", OKF_SESSION_ID: "" },
      },
    );
    const timeout = setTimeout(() => {
      child.kill();
      reject(new Error("stdin timeout"));
    }, 10000);
    child.on("error", reject);
    child.on("exit", (code) => {
      clearTimeout(timeout);
      resolve(code);
    });
    child.stdin.write("{");
  });
  assert.equal(result, 2);
  assert.ok(Date.now() - start < 9000);
});
test("atomic write leaves original content after replacement failure", (t) => {
  const root = temp(t),
    dir = put(root, "target/file", "original");
  assert.throws(() => write(path.dirname(dir), "replacement"));
  assert.equal(fs.readFileSync(dir, "utf8"), "original");
  assert.equal(
    fs.readdirSync(root).some((p) => p.endsWith(".okftmp")),
    false,
  );
});
test("local npm hook resolves Node with Python removed from PATH", (t) => {
  const root = temp(t);
  init(root);
  ok(run(root, ["index", "--write"]));
  // A junction/symlink emulates a locally installed npm package without copying dependencies.
  fs.mkdirSync(path.join(root, "node_modules"));
  fs.symlinkSync(
    repo,
    path.join(root, "node_modules/okf-devkit"),
    process.platform === "win32" ? "junction" : "dir",
  );
  const gitPath = spawnSync(
    process.platform === "win32" ? "where.exe" : "which",
    ["git"],
    { encoding: "utf8" },
  )
    .stdout.trim()
    .split(/\r?\n/)[0];
  const env = {
    ...process.env,
    PATH: [path.dirname(process.execPath), path.dirname(gitPath)].join(
      path.delimiter,
    ),
  };
  let hook;
  if (process.platform === "win32")
    hook = spawnSync(
      path.join(
        process.env.SystemRoot,
        "System32/WindowsPowerShell/v1.0/powershell.exe",
      ),
      [
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        path.join(root, ".okf/hooks/render_hook.ps1"),
      ],
      { cwd: root, env, encoding: "utf8", windowsHide: true, timeout: 20000 },
    );
  else
    hook = spawnSync(
      "/bin/sh",
      [path.join(root, ".okf/hooks/render_hook.sh")],
      { cwd: root, env, encoding: "utf8", timeout: 20000 },
    );
  assert.equal(hook.status, 0, hook.stderr);
  assert.equal(hook.stdout.trim(), "{}");
});

function progressFixture(root) {
  const config = fs.readFileSync(path.join(root, "okf.yml"), "utf8");
  put(root, "okf.yml", config + "\nbacklog:\n  dir: work/tasks\n  states: [queued, doing, done, dropped]\n  state_order: [done, queued, doing, dropped]\n");
  put(root, "docs/work/tasks/index.md", "# Tasks\n");
  for (const [index, state] of ["queued", "doing", "done", "dropped", "unexpected", null].entries()) {
    put(root, `docs/work/tasks/B-000${index + 1}-x #%.md`, document(state ? `state: ${state}\n` : "").replace("type: Reference", "type: Backlog Item").replace("title: Example", 'title: "Task <safe>"'));
  }
  put(root, "docs/work/tasks/reference.md", document());
  put(root, "docs/work/tasks/nested/B-9999.md", document("state: queued\n").replace("type: Reference", "type: Backlog Item"));
}
const summary = html => html.split('<section class="backlog-progress"')[1].split('</section>')[0];

test("backlog progress honors configuration, source links, empty and regeneration", t => {
  const root = temp(t); init(root);
  put(root, "docs/index.md", "# Docs\n");
  ok(run(root, ["render", "--output", "_site"]));
  assert.match(fs.readFileSync(path.join(root, "_site/index.html"), "utf8"), /Backlog Item はありません。/);
  progressFixture(root);
  const before = snapshot(root);
  ok(run(root, ["render", "--output", "_site"]));
  assert.deepEqual(snapshot(root), before);
  const read = file => fs.readFileSync(path.join(root, file), "utf8");
  let view = summary(read("_site/index.html"));
  assert.match(view, /全 6 件/);
  for (const state of ["queued", "doing", "done", "dropped", "unexpected", "未設定"]) assert.ok(view.includes(`>${state}</span> 1 件`));
  assert.ok(view.indexOf(">done</span>") < view.indexOf(">queued</span>"));
  assert.ok(view.includes('href="work/tasks/B-0001-x%20%23%25.html"'));
  assert.ok(view.includes("Task &lt;safe&gt;"));
  assert.ok(summary(read("_site/work/tasks/index.html")).includes('href="B-0001-x%20%23%25.html"'));
  put(root, "docs/work/tasks/B-0001-x #%.md", read("docs/work/tasks/B-0001-x #%.md").replace("state: queued", "state: done"));
  ok(run(root, ["render", "--output", "_site"]));
  view = summary(read("_site/index.html"));
  assert.ok(view.includes('>queued</span> 0 件'));
  assert.ok(view.includes('>done</span> 2 件'));
});


test("hierarchical navigation shows configured layers, current ancestors and source filenames", t => {
  const root = temp(t); init(root);
  const config = parseYaml(fs.readFileSync(path.join(root,"okf.yml"),"utf8"));
  config.layers = ["preferred","secondary"];
  config.layer_dirs = {preferred:"z-team",secondary:"a-team"};
  put(root,"okf.yml",YAML.stringify(config));
  put(root,"docs/index.md","# Docs\n");
  put(root,"docs/z-team/deep/a #%.md",document().replace("title: Example",'title: "Nested <title>"'));
  put(root,"docs/a-team/b.md",document());
  ok(run(root,["render","--output","_site"]));
  const page = fs.readFileSync(path.join(root,"_site/z-team/deep/a #%.html"),"utf8");
  const nav = page.split('<nav class="site-nav"')[1].split('</nav>')[0];
  assert.ok(nav.indexOf("preferred · z-team") < nav.indexOf("secondary · a-team"));
  assert.ok(nav.includes('<details data-current="true" open><summary title="z-team">'));
  assert.ok(nav.includes('<details data-current="true" open><summary title="z-team/deep">'));
  assert.ok(nav.includes('<details data-current="false"><summary title="a-team">'));
  assert.ok(nav.includes('aria-current="page" class="active"'));
  assert.ok(nav.includes('<code>a #%.md</code>'));
  assert.ok(nav.includes('href="a%20%23%25.html"'));
  assert.ok(page.includes('<code>docs/z-team/deep/a #%.md</code>'));
  assert.ok(page.includes('href="../../../docs/z-team/deep/a%20%23%25.md"'));
});


test("sidebar search opens matching directories and restores current ancestors", () => {
  const currentItem = {dataset:{search:"deep/current.md"},hidden:false};
  const otherItem = {dataset:{search:"other/reference.md"},hidden:false};
  const directory = (item,current) => ({dataset:{current},open:current === "true",parentElement:{hidden:false},querySelectorAll:() => [item]});
  const active = directory(currentItem,"true"), other = directory(otherItem,"false");
  const section = {hidden:false,querySelectorAll:() => [currentItem,otherItem]};
  let onInput;
  const search = {value:"",addEventListener:(_event, callback) => {onInput=callback;}};
  const document = {
    documentElement:{dataset:{}},
    querySelector:selector => selector === "#doc-search" ? search : null,
    querySelectorAll:selector => ({
      '.site-nav li[data-search]':[currentItem,otherItem],
      '.site-nav details':[active,other],
      '.site-nav section':[section],
    }[selector] || []),
  };
  vm.runInNewContext(fs.readFileSync(path.join(repo,"src/okf_devkit/assets/docs.js"),"utf8"),{
    document,localStorage:{getItem:() => null},matchMedia:() => ({matches:false}),
  });
  search.value="reference.md";onInput();
  assert.equal(currentItem.hidden,true);assert.equal(active.parentElement.hidden,true);
  assert.equal(otherItem.hidden,false);assert.equal(other.open,true);
  search.value="absent";onInput();assert.equal(section.hidden,true);
  search.value="";onInput();
  assert.equal(section.hidden,false);assert.equal(active.open,true);assert.equal(other.open,false);
});

test("trust filter: concept counts, combined search, empty results and reset", () => {
  const items = [["index"], ["log"], ["api", "human-reviewed"], ["other", "machine-confirmed"],
    ["api old", "unverified"], ["api new", "unverified"]].map(([search, trust]) => ({dataset: {search, trust}}));
  const options = ["", "human-reviewed", "machine-confirmed", "unverified"].map(value => ({
    value, checked: !value,
  }));
  const counts = options.slice(1).map(({value}) => ({dataset: {count: value}}));
  let input, change, pageshow;
  const search = {value: "", addEventListener: (_, fn) => { input = fn; }};
  const filter = {
    hidden: true, addEventListener: (_, fn) => { change = fn; },
    querySelector: () => options.find(o => o.checked),
    querySelectorAll: () => counts,
  };
  const status = {};
  const group = {dataset: {current: "false"}, parentElement: {}, querySelectorAll: () => items.slice(2)};
  const document = {
    documentElement: {dataset: {}},
    querySelector: s => ({"#doc-search": search, ".trust-filter": filter, "#doc-search-status": status,
      ".site-nav li[data-trust]": items.find(i => i.dataset.trust)})[s],
    querySelectorAll: s => ({".site-nav li[data-search]": items, ".site-nav details": [group]})[s] || [],
  };
  const start = () => vm.runInNewContext(fs.readFileSync(path.join(repo, "src/okf_devkit/assets/docs.js"), "utf8"), {
    window: {addEventListener: (name, fn) => { if (name === "pageshow") pageshow = fn; }},
    document, localStorage: {getItem: () => null}, matchMedia: () => ({matches: false}),
  });
  const choose = value => { for (const o of options) o.checked = o.value === value; change(); };
  const visible = () => items.filter(i => !i.hidden).map(i => i.dataset.search);
  start();
  assert.equal(filter.hidden, false);
  assert.deepEqual(counts.map(c => c.textContent), ["1", "1", "2"]);
  choose("unverified");
  assert.deepEqual(visible(), ["api old", "api new"]);
  assert.equal(group.open, true);
  search.value = "API"; input();
  assert.deepEqual(counts.map(c => c.textContent), ["1", "0", "2"]);
  choose("machine-confirmed");
  assert.deepEqual(visible(), []);
  assert.match(status.textContent, /0 件/);
  assert.equal(group.parentElement.hidden, true);
  choose("human-reviewed");
  assert.deepEqual(visible(), ["api"]);
  choose("");
  assert.deepEqual(visible(), ["api", "api old", "api new"]);
  search.value = ""; input();
  assert.equal(visible().length, items.length);
  assert.equal(group.open, false);
  assert.equal(status.textContent, "");
  // History can restore the form without dispatching input or change.
  options[0].checked = false;
  options[1].checked = true;
  pageshow({type: "pageshow", persisted: false});
  assert.deepEqual(visible(), ["api"]);
  assert.equal(group.open, true);
  assert.equal(status.textContent, "該当する概念：1 件");
  search.value = "API";
  pageshow({type: "pageshow", persisted: false});
  assert.deepEqual(counts.map(c => c.textContent), ["1", "0", "2"]);
  assert.deepEqual(visible(), ["api"]);
  assert.equal(options[1].checked, true);
  group.open = false;
  pageshow({type: "pageshow", persisted: true});
  assert.equal(group.open, false);
  for (const item of items) delete item.dataset.trust;
  filter.hidden = true;
  options[0].checked = false;
  options[1].checked = true;
  start();
  assert.equal(filter.hidden, true);
  search.value = "index"; input();
  assert.deepEqual(visible(), ["index"]);
});

test("decision search shows the matching text safely and clears the excerpt", () => {
  let onInput;
  const search = {value: "", addEventListener: (_, fn) => {onInput = fn;}};
  const excerpt = {replaceChildren(...items) { this.items = items; }};
  const item = {
    dataset: {search: "0006.md", decision: "背景の段落\n" + "前".repeat(45) + "スラッグ <img> ID[1]"},
    querySelector: () => excerpt,
  };
  const document = {
    documentElement: {dataset: {}},
    createElement: tag => ({tag}),
    querySelector: s => s === "#doc-search" ? search : null,
    querySelectorAll: s => s === ".site-nav li[data-search]" ? [item] : [],
  };
  vm.runInNewContext(fs.readFileSync(path.join(repo, "src/okf_devkit/assets/docs.js"), "utf8"), {
    document, localStorage: {getItem: () => null}, matchMedia: () => ({matches: false}),
  });
  search.value = " スラッグ "; onInput();
  assert.equal(item.hidden, false);
  assert.match(excerpt.items[0], /^…前+/);
  assert.equal(excerpt.items[1].tag, "mark");
  assert.equal(excerpt.items[1].textContent, "スラッグ");
  assert.match(excerpt.items[2], /<img>/);
  search.value = "id[1]"; onInput();
  assert.equal(excerpt.items[1].textContent, "ID[1]");
  search.value = "id1"; onInput();
  assert.equal(item.hidden, true);
  item.dataset.decision = "İ。変更が必要。状態はそのまま。";
  search.value = "変更"; onInput();
  assert.equal(excerpt.items[0], "");
  assert.equal(excerpt.items[1].textContent, "変更");
  assert.equal(excerpt.items[2], "が必要。");
  search.value = ""; onInput();
  assert.equal(item.hidden, false);
  assert.equal(excerpt.items.length, 0);
});

test("render opens the generated homepage only on explicit non-hook writes", async (t) => {
  const { cmdRender } = await import("../../src/node/renderer.mjs");
  const { pathToFileURL } = await import("node:url");
  const root = temp(t);
  init(root);
  ok(run(root, ["index", "--write"]));
  const bundle = new Bundle(root);
  const opened = [];
  const open = async (url) => opened.push(url);
  for (const args of [{}, { open: true, check: true }, { open: true, hook: true }, { open: true, hook: true, check: true }])
    assert.equal(await cmdRender(bundle, args, open), 0);
  assert.deepEqual(opened, []);
  for (const output of [undefined, "site 日本語 %"])
    assert.equal(await cmdRender(bundle, { open: true, output }, open), 0);
  assert.deepEqual(opened, ["_site", "site 日本語 %"].map((dir) => pathToFileURL(path.join(root, dir, "index.html")).href));
  assert.equal(await cmdRender(bundle, { open: true }, async () => { throw new Error("missing browser"); }), 0);
  ok(run(root, ["render", "--open", "--check"]));
  assert.deepEqual(JSON.parse(ok(run(root, ["render", "--open", "--hook"]))), {});
});

test("browser launch uses argument arrays on Windows, macOS and Linux", async () => {
  const { EventEmitter } = await import("node:events");
  const { openBrowser } = await import("../../src/node/browser.mjs");
  const url = "file:///tmp/%25%20日本語/index.html";
  for (const [platform, command, args] of [["win32", "rundll32.exe", ["url.dll,FileProtocolHandler", url]], ["darwin", "open", [url]], ["linux", "xdg-open", [url]]]) {
    const launch = (actualCommand, actualArgs, options) => {
      assert.equal(actualCommand, command);
      assert.deepEqual(actualArgs, args);
      assert.equal(options.shell, undefined);
      const child = new EventEmitter();
      child.unref = () => {};
      queueMicrotask(() => child.emit("spawn"));
      return child;
    };
    await openBrowser(url, platform, launch);
  }
  await assert.rejects(openBrowser(url, "linux", () => {
    const child = new EventEmitter();
    queueMicrotask(() => child.emit("error", new Error("missing")));
    return child;
  }), /missing/);
});


test("render default site is dry-run safe and supports explicit legacy output", (t) => {
  const root = temp(t);
  init(root);
  ok(run(root, ["index", "--write"]));
  ok(run(root, ["render", "--check"]));
  assert.equal(fs.existsSync(path.join(root, "_site")), false);
  ok(run(root, ["render", "--hook"]));
  assert.equal(fs.existsSync(path.join(root, "_site/index.html")), true);
  assert.equal(fs.existsSync(path.join(root, "docs/index.html")), false);
  ok(run(root, ["render", "--output", "docs"]));
  assert.equal(fs.existsSync(path.join(root, "docs/index.html")), true);
});

test("new doc requires code evidence and reports unfinished scaffold fields", (t) => {
  const root = temp(t);
  init(root);
  put(root, "src/main.js", "export const n = 1;");
  for (const type of ["Project Overview", "Architecture", "Reference", "How-To"])
    assert.match(run(root, ["new", "doc", "--title", "Missing", "--layer", "api", "--type", type, "--slug", "missing"]).stderr, /--code-globs/);
  assert.equal(fs.existsSync(path.join(root, "docs/api/missing.md")), false);
  ok(run(root, ["new", "doc", "--title", "API \\1", "--layer", "api", "--type", "Reference", "--slug", "api", "--code-globs", "src/*.js", "src/main.js"]));
  const text = fs.readFileSync(path.join(root, "docs/api/api.md"), "utf8");
  const fm = parseYaml(text.split("---")[1]);
  assert.deepEqual(fm.code_globs, ["src/*.js", "src/main.js"]);
  assert.deepEqual(fm.related, []);
  assert.match(text, /# API \\1\n\n/);
  ok(run(root, ["new", "doc", "--title", "Terms", "--layer", "shared", "--type", "Glossary"]));
  ok(run(root, ["index", "--write"]));
  const lint = run(root, ["lint", "--strict"]);
  assert.equal(lint.status, 1);
  assert.match(lint.stdout, /warn L15 雛形の記入例/);
  assert.match(lint.stdout, /lint: error 0 件/);
});

test("init shared log matches config and log write reuses it", (t) => {
  for (const bundleRoot of ["docs", "knowledge"]) {
    const root = temp(t);
    git(root, "init", "-q");
    ok(run(root, ["init", "--bundle-root", bundleRoot, "--layer", "api=src/**"]));
    const bundle = new Bundle(root);
    assert.equal(bundle.logPath("shared"), path.join(root, bundleRoot, "log.md"));
    assert.equal(fs.existsSync(bundle.logPath("shared")), true);
    assert.equal(fs.existsSync(path.join(root, bundleRoot, "project/log.md")), false);
    put(root, "README.md", "Shared source\n");
    git(root, "add", ".");
    git(root, "commit", "-qm", "Update shared source");
    const before = fs.readdirSync(path.join(root, bundleRoot), { recursive: true }).filter((p) => p === "log.md" || p.endsWith(`${path.sep}log.md`));
    ok(run(root, ["log", "--layer", "shared", "--write"]));
    assert.deepEqual(fs.readdirSync(path.join(root, bundleRoot), { recursive: true }).filter((p) => p === "log.md" || p.endsWith(`${path.sep}log.md`)), before);
    assert.match(fs.readFileSync(bundle.logPath("shared"), "utf8"), /Update shared source/);
  }
});


test("grouped backlog uses title-first cards, native disclosures and optional controls", t => {
  const root=temp(t);init(root);put(root,'docs/index.md','# Docs\n');
  put(root,'okf.yml',fs.readFileSync(path.join(root,'okf.yml'),'utf8')+'\nbacklog:\n  priorities: [high]\n  efforts: [small]\n');
  for(const state of ['doing','todo','done','dropped'])
    put(root,`docs/backlog/${state}.md`,document(`state: ${state}\npriority: high\neffort: small\n`).replace('type: Reference','type: Backlog Item'));
  ok(run(root,['render']));
  const page=fs.readFileSync(path.join(root,'_site/index.html'),'utf8');
  assert.ok(page.includes('class="backlog-tools" hidden'));
  assert.equal((page.match(/class="backlog-card"/g)||[]).length,4);
  assert.equal((page.match(/data-default-open="false"/g)||[]).length,2);
  assert.equal((page.match(/data-default-open="true" open/g)||[]).length,2);
  assert.ok(page.includes('priority: high'));assert.ok(page.includes('effort: small'));
});

test("backlog search opens matches, restores user disclosure and toggles only presentation", async () => {
  const vm=await import('node:vm');
  let click,input;
  const card={dataset:{backlogSearch:'done task b-1',progress:''},hidden:false,querySelectorAll:()=>[{textContent:'ui'}]};
  const stage={value:'',addEventListener:(_,fn)=>{stage.change=fn;}};
  const label={value:'',addEventListener:(_,fn)=>{label.change=fn;},add:option=>{label.option=option.value;}};
  const window={addEventListener:(_,fn)=>{window.show=fn;}};
  const group={dataset:{defaultOpen:'false'},open:true,hidden:false,querySelectorAll:()=>[card]};
  const button={setAttribute:(key,value)=>{button[key]=value;},addEventListener:(_,fn)=>{click=fn;}};
  const search={value:'',addEventListener:(_,fn)=>{input=fn;}};
  const status={textContent:''};
  const tools={hidden:true,querySelector:s=>({'.backlog-stage':stage,'.backlog-label':label,'.backlog-view-toggle':button,'.backlog-search':search,'.backlog-search-status':status}[s])};
  let board=false;
  const progress={classList:{toggle:()=>{board=!board;return board;}},querySelector:()=>tools,querySelectorAll:()=>[group]};
  const document={documentElement:{dataset:{}},querySelector:()=>null,querySelectorAll:s=>s==='.backlog-progress'?[progress]:[]};
  vm.runInNewContext(fs.readFileSync(path.join(repo,'src/okf_devkit/assets/docs.js'),'utf8'),{document,window,Option:class {constructor(_,value){this.value=value;}},localStorage:{getItem:()=>null},matchMedia:()=>({matches:false})});
  assert.equal(tools.hidden,false);click();assert.equal(button['aria-pressed'],'true');click();assert.equal(button['aria-pressed'],'false');
  search.value='absent';input();assert.equal(card.hidden,true);assert.equal(group.hidden,true);assert.equal(group.open,false);
  search.value='task';input();assert.equal(group.open,true);assert.equal(status.textContent,'1 件が一致 / 全 1 件');
  assert.equal(label.option,'ui');
  label.value='u';label.change();assert.equal(card.hidden,true);
  label.value='ui';label.change();assert.equal(card.hidden,false);
  stage.value='進行中';stage.change();assert.equal(status.textContent,'0 件が一致 / 全 1 件');
  stage.value='';label.value='';window.show();assert.equal(card.hidden,false);
  search.value='';input();assert.equal(group.open,true);assert.equal(group.hidden,false);assert.equal(card.hidden,false);
});

test("new help describes kinds without initializing a repository", (t) => {
  const root = temp(t);
  for (const args of [["new", "--help"], ["new", "-h"], ["new", "doc", "--help"], ["new", "backlog", "--help"]]) {
    const output = ok(run(root, args));
    assert.match(output, /usage:/i);
    assert.deepEqual(fs.readdirSync(root), []);
  }
  assert.notEqual(run(root, ["new", "unknown", "--help"]).status, 0);
});

test("affected v1 groups every matching pattern and keeps text and legacy JSON", t => {
  const root = temp(t);
  put(root, "okf.yml", 'bundle_root: docs\nlayer_map:\n  - {glob: "dist/**", layer: skip}\n  - {glob: "**", layer: app}\n');
  put(root, "docs/orders.md", document().replace("[src/**]", '["src/orders.py", "src/*.py", "src/*.py"]'));
  const args = ["affected", "--paths", "lib/tax.py", "src/orders.py", "dist/bundle.js", "src/orders.py", "lib/tax.py"];
  const text = ok(run(root,args));
  assert.equal(ok(run(root,[...args,"--format","text"])),text);
  assert.match(text,/orders.md  <- src\/orders.py/);
  const result = JSON.parse(ok(run(root,[...args,"--format","json"])));
  assert.deepEqual(result, {
    schema_version:1, source:null,
    comparison:{mode:"paths",base_ref:null,base_sha:null,merge_base_sha:null,head_sha:null,
      include_working_tree:false,status:"resolved"},
    documents:[{path:"docs/orders.md",matches:[{path:"src/orders.py",patterns:["src/*.py","src/orders.py"]}]}],
    uncovered_paths:["lib/tax.py"], excluded_paths:["dist/bundle.js"], diagnostics:[]
  });
  const legacy = JSON.parse(ok(run(root,[...args,"--json"])));
  assert.equal(legacy.comparison.kind,"paths");
  assert.deepEqual(legacy.documents[0].evidence,[{kind:"code",path:"src/orders.py"}]);
  assert.equal(run(root,["check","--format","json"]).status,2);
  assert.equal(run(root,[...args,"--json","--format","json"]).status,2);
});
