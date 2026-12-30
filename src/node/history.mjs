import { asV1 } from "./affected-v1.mjs";
import { report, display } from "./resource-impact.mjs";
import fs from "node:fs";
import {
  ComparisonError, OkfError,
  compare,
  git,
  matches,
  projectPrefix,
  read,
  rel,
  resolveCommit,
  slash,
  sourceGit,
  sourceSnapshotGit,
  splitCodeGlob,
  write,
} from "./core.mjs";
import { compareSource } from "./source-sync.mjs";

export const hasCommits = (root, run = git) =>
  run(root, "rev-parse", "--verify", "--quiet", "HEAD")[0] === 0;
export const isShallow = (root) =>
  git(root, "rev-parse", "--is-shallow-repository")[1].trim() === "true";
export const requireGit = (root, run = git) => {
  if (run(root, "rev-parse", "--git-dir")[0])
    throw new OkfError(
      "git リポジトリが見つかりません。リポジトリ内で実行してください。",
    );
};
export function layerOf(b, file, source = null) {
  for (const rule of b.cfg.layer_map || []) {
    if (!rule || typeof rule !== "object") continue;
    const [ruleSource, pattern] = splitCodeGlob(String(rule.glob || ""));
    if (ruleSource === source && pattern !== null && matches(file, pattern, { unicode: true }))
      return rule.layer === "skip" ? null : rule.layer;
  }
  return null;
}
export function parseLog(out, count, literalPaths = false) {
  const tokens = out.split("\0"),
    records = [];
  let current;
  for (let i = 0; i < tokens.length; ) {
    let token = tokens[i];
    if (!token) {
      i++;
      continue;
    }
    if (token.startsWith("@@@")) {
      const nl = token.indexOf("\n"),
        head = nl < 0 ? token : token.slice(0, nl),
        fields = head.slice(3).split("\t");
      if (fields.length > count)
        fields.splice(
          count - 1,
          fields.length - count + 1,
          fields.slice(count - 1).join("\t"),
        );
      current = { fields, paths: [] };
      records.push(current);
      if (nl >= 0 && token.slice(nl + 1)) {
        tokens[i] = token.slice(nl + 1);
        continue;
      }
      i++;
      continue;
    }
    if (!current) {
      i++;
      continue;
    }
    token = token.replace(/^\n/, "");
    const n = /^[RC]/.test(token) ? 2 : 1;
    for (let j = 1; j <= n; j++)
      if (tokens[i + j]) current.paths.push(literalPaths ? tokens[i + j] : slash(tokens[i + j]));
    i += n + 1;
  }
  return records;
}
export function statusPaths(out, prefix = "") {
  const tokens = out.split("\0"),
    paths = [];
  for (let i = 0; i < tokens.length; i++) {
    if (!tokens[i]) continue;
    paths.push(tokens[i].slice(3));
    if (/[RC]/.test(tokens[i].slice(0, 2)) && tokens[i + 1])
      paths.push(tokens[++i]);
  }
  // Porcelain paths are worktree-relative. Scope both sides of every move.
  return paths.filter((p) => p.startsWith(prefix)).map((p) => slash(p.slice(prefix.length)));
}
export function changedPaths(root, base, { requireHistory = false, facts = null } = {}) {
  const run = requireHistory ? sourceGit : git;
  requireGit(root, run);
  const paths = [];
  const head = facts ? resolveCommit(root, "HEAD", run) : "HEAD";
  if (facts) facts.head_sha = head;
  if (facts ? head : hasCommits(root, run)) {
    const ref =
      resolveCommit(root, base, run) || resolveCommit(root, `origin/${base}`, run);
    if (facts) facts.base_sha = ref;
    if (!ref) {
      const hint = requireHistory ? "" : "。実在するコミット SHA を --base で指定するか、--paths src/main.js のように変更パスを指定してください。";
      throw new ComparisonError("unknown-ref", `base ref を解決できませんでした: ${base}${hint}`);
    }
    const [rc, mb] = run(root, "merge-base", ref, head);
    if (facts) facts.merge_base_sha = rc ? null : mb.trim() || null;
    if (requireHistory && (rc || !mb.trim()))
      throw new ComparisonError("no-common-ancestor", `共通祖先を特定できませんでした（base: ${base}）`);
    // Classify the old and new paths independently, even across skipped layers.
    const relative = requireHistory ? [] : ["--relative"];
    const [diffRc, out] =
      rc === 0 && mb.trim()
        ? run(root, "diff", "--name-only", "-z", "--no-renames", ...relative, mb.trim(), head)
        : run(root, "diff", "--name-only", "-z", "--no-renames", ...relative, ref);
    if (diffRc) throw new OkfError(`git diff に失敗しました（base: ${base}）`);
    paths.push(...out.split("\0").filter(Boolean).map(slash));
  } else if (requireHistory) {
    throw new ComparisonError("no-head", "外部ソースにコミットがありません");
  } else if (!facts) {
    console.error(
      "[okf affected] コミットがまだないため、作業ツリーの変更のみを対象にします。",
    );
  }
  const prefix = requireHistory ? "" : projectPrefix(root);
  const [rc, out] = run(
    root,
    "status",
    "--porcelain",
    "-z",
    "--untracked-files=all",
    "--", ".",
  );
  if (rc) throw new OkfError("git status に失敗しました");
  return [...new Set([...paths, ...statusPaths(out, prefix)])].sort(compare);
}
export function cmdAffected(b, args, { failUncovered = false, collect = null } = {}) {
  const facts = args.format === "json" ? {} : null;
  try {
    return affected(b, args, failUncovered, facts, collect);
  } catch (error) {
    if (facts && error instanceof OkfError) {
      failure(b, args, error, facts, false, collect);
      return 1;
    }
    if (!args.json || !(error instanceof OkfError)) throw error;
    console.error(`エラー: ${error.message}`);
    failure(b, args, error);
    return 1;
  }
}

function failure(b, args, error, facts = null, warning = false, collect = null) {
  const reason = error.reason ?? "comparison-failed";
  const result = report(b, args, new Map(), [], null, null, null, reason);
  const output = facts ? asV1(args, facts, {result, failure:reason, warning}) : result;
  if (collect) collect(output);
  else console.log(JSON.stringify(output));
}

function affected(b, args, failUncovered, facts, collect) {
  const source = args.source ?? null;
  if (args.includeWorkingTree && (source === null || args.base !== undefined))
    throw new OkfError("--include-working-tree は保存済み SHA を使う --source と併用してください");
  let changed, root = b.repo, saved = null;
  if (source !== null) {
    if (args.paths) throw new OkfError("--source と --paths は併用できません");
    if (args.base === undefined) {
      try {
        const { base, head, paths } = compareSource(b, source, args.includeWorkingTree, facts);
        if (!args.json && !facts) console.log(`ソース \`${source}\`: ${base} -> ${head}`);
        root = b.codeSourceRoot(source);
        saved = {base, head};
        changed = paths;
      } catch (error) {
        throw new ComparisonError(error.reason ?? "comparison-failed", `[okf affected] 差分未確認。${error.message}`);
      }
    } else {
      if (!args.base) throw new OkfError("--base に比較対象を指定してください");
      try {
        root = b.codeSourceRoot(source);
        changed = changedPaths(root, args.base, { requireHistory: true, facts });
      } catch (error) {
        if (!(error instanceof OkfError)) throw error;
        if (facts) {
          failure(b, args, error, facts, true);
          return 0;
        }
        console.error(`[okf affected] 警告: ソース \`${source}\` の差分未確認。${error.message}`);
        if (args.json) failure(b, args, error);
        return 0;
      }
    }
  } else {
    if (args.paths?.some((file) => slash(file).endsWith("/")))
      throw new OkfError("--paths にはディレクトリではなくファイルのパスを指定してください");
    changed = args.paths || changedPaths(b.repo, args.base || "main", {facts});
  }
  const excluded = [], patterns = new Map();
  const paths = source !== null && args.base === undefined
    ? changed
    : changed.map(slash).filter(p => {
        if (p.endsWith("/")) return false;
        if (source !== null || layerOf(b, p) !== null) return true;
        excluded.push(p);
        return false;
      });
  const mapping = new Map(),
    covered = new Set();
  for (const doc of paths.length ? b.docs() : []) {
    const globs = doc.globs.map(raw => [raw, ...splitCodeGlob(raw)])
      .filter(([, name, pattern]) => name === source && pattern);
    const hits = [], byPath = new Map();
    for (const p of paths) {
      for (const [raw, , pattern] of globs) {
        const normalized = pattern.replace(/^\//, "");
        if (p !== normalized && !matches(p, normalized, { unicode: true })) continue;
        hits.push(p);
        if (!facts) break;
        if (!byPath.has(p)) byPath.set(p, new Set());
        byPath.get(p).add(raw);
      }
    }
    if (byPath.size) patterns.set(doc.repoRel, byPath);
    if (hits.length) {
      mapping.set(doc.repoRel, [...new Set(hits)].sort(compare));
      hits.forEach((p) => covered.add(p));
    }
  }
  const uncovered = paths.filter((p) => !covered.has(p)).sort(compare);
  const result = report(b, args, mapping, uncovered, root, saved?.base ?? facts?.merge_base_sha, saved?.head ?? facts?.head_sha);
  if (args.json || facts) {
    const output = facts ? asV1(args, facts, {result, patterns, excluded}) : result;
    if (collect) {
      collect(output);
      return failUncovered && uncovered.length ? 1 : 0;
    }
    console.log(JSON.stringify(output));
    return 0;
  }
  display(result, paths);
  if (uncovered.length) {
    console.log("\n未カバー:");
    uncovered.forEach((p) => console.log(`  ${p}`));
  }
  return failUncovered && uncovered.length ? 1 : 0;
}
export function requireFullSourceHistory(root) {
  const [rc, out] = sourceSnapshotGit(root, "rev-parse", "--is-shallow-repository");
  const state = out.trim();
  if (rc || !["true", "false"].includes(state))
    throw new OkfError("Git 履歴の深さを確認できません");
  if (state === "true")
    throw new OkfError("shallow clone のため Git 履歴を確認できません");
}

export function sourceHeadFiles(root, head, exclusions) {
  const [rc, out] = sourceSnapshotGit(root, "ls-tree", "-rz", head, "--");
  if (rc) throw new OkfError("HEAD のファイル一覧を取得できません");
  const files = [];
  for (const entry of out.split("\0")) {
    const tab = entry.indexOf("\t");
    if (tab < 0 || !entry.slice(0, tab).includes(" blob ")) continue;
    const file = entry.slice(tab + 1), parents = [file];
    while (parents.at(-1).includes("/")) {
      const parent = parents.at(-1);
      parents.push(parent.slice(0, parent.lastIndexOf("/")));
    }
    if (!parents.some((p) => exclusions.some((rule) => matches(p, rule) || matches(p + "/", rule))))
      files.push(file);
  }
  return files;
}

export function pathTimes(root, revision = null) {
  const mapping = new Map();
  if (revision === null && !hasCommits(root)) return mapping;
  const run = revision === null ? git : sourceSnapshotGit;
  const [rc, out] = run(
    root,
    "log",
    "-z",
    "--pretty=format:@@@%cI",
    "--name-status",
    ...(revision === null ? ["--relative", "--no-renames"] : ["--first-parent", "--diff-merges=first-parent", "--root", "--no-renames", revision, "--"]),
  );
  if (rc) throw new OkfError("git log に失敗しました");
  for (const rec of parseLog(out, 1, revision !== null))
    for (const p of rec.paths)
      if (!mapping.has(p)) mapping.set(p, rec.fields[0]);
  return mapping;
}
export function insertLog(text, entries) {
  const lines = text.split("\n"),
    heading = (line) => line.match(/^##\s+(\d{4}-\d{2}-\d{2})\s*$/)?.[1];
  for (const date of [...entries.keys()].sort(compare).reverse()) {
    const block = entries.get(date),
      same = lines.findIndex((l) => heading(l) === date);
    if (same >= 0) {
      lines.splice(same + 1, 0, ...block);
      continue;
    }
    const at = lines.findIndex((l) => heading(l) && heading(l) < date);
    if (at < 0) {
      while (lines.length && !lines.at(-1).trim()) lines.pop();
      lines.push("", `## ${date}`, ...block);
    } else lines.splice(at, 0, `## ${date}`, ...block, "");
  }
  return lines.join("\n").replace(/\n+$/, "") + "\n";
}
const sourceCitation = /^[ \t]*-[ \t]+[^\n]*`([A-Za-z][A-Za-z0-9_-]*:(?:[0-9a-f]{40}|[0-9a-f]{64}))`\)[ \t\r]*$/;

export function cmdLog(b, args = {}) {
  const source = args.source ?? null;
  let root = b.repo, baseline = null, web = null;
  if (source === null) {
    requireGit(root);
    if (!hasCommits(root)) {
      console.log("コミットがまだありません（log.md には何も追記しません）。");
      return 0;
    }
    if (isShallow(root))
      console.error(
        "[okf log] 警告: shallow clone です。取得済みの履歴のみを走査します。",
      );
    if (b.log.baseline) {
      baseline = resolveCommit(root, String(b.log.baseline));
      if (!baseline) throw new OkfError(`log.baseline を解決できません: ${b.log.baseline}`);
    }
    web = git(root, "remote", "get-url", "origin")[1]
      .trim()
      .replace(/\.git$/, "")
      .replace(/^git@([^:]+):/, "https://$1/");
    if (!/^https?:\/\//.test(web)) web = null;
  } else {
    try {
      root = b.codeSourceRoot(source);
      requireFullSourceHistory(root);
    } catch (error) {
      if (!(error instanceof OkfError)) throw error;
      throw new OkfError(`ソース \`${source}\` の履歴を取得できません: ${error.message}`);
    }
  }
  if (args.layer && !b.layers.includes(args.layer))
    throw new OkfError(`--layer ${args.layer} は語彙表にありません`);
  const layers = args.layer ? [args.layer] : b.log.layers || b.layers;
  if (source === null && args.write && !baseline)
    for (const layer of layers) {
      const p = b.logPath(layer);
      if (
        fs.existsSync(p) &&
        read(p)
          .split("\n")
          .some((l) => /^\s*-\s+\S/.test(l) && !/`[0-9a-f]{7,40}`/.test(l) && !sourceCitation.test(l))
      )
        throw new OkfError(
          "log.baseline が未設定で、コミットハッシュを持たない既存エントリがあります。二重追記を避けるため書き込みを中止しました。",
        );
    }
  const range = args.range || "HEAD";
  if (range.startsWith("-")) throw new OkfError("不正なリビジョン範囲です");
  const run = source === null ? git : sourceSnapshotGit;
  const [rc, out] = run(
    root,
    "log",
    "--first-parent",
    "-z",
    "--pretty=format:@@@%H\t%h\t%cs\t%s",
    "--name-status",
    ...(source === null ? ["--relative", "--no-renames"] : ["--root", "--diff-merges=first-parent", "--no-renames"]),
    range,
    ...(baseline ? [`^${baseline}`] : []),
    "--",
  );
  if (rc) {
    const context = source === null ? "" : `ソース \`${source}\`（範囲: ${range}）: `;
    throw new OkfError(context + "git log の実行に失敗しました");
  }
  const commits = parseLog(out, 4, source !== null),
    results = [];
  let changed = 0;
  for (const layer of layers) {
    const file = b.logPath(layer);
    let existing = fs.existsSync(file) ? read(file) : "";
    const lines = existing.split("\n");
    const localHashes = source === null
        ? lines.filter((line) => !sourceCitation.test(line))
          .flatMap((line) => [...line.matchAll(/`([0-9a-f]{7,40})`/g)].map((m) => m[1])) : [],
      sourceHashes = new Set(source === null ? [] :
        lines.flatMap((line) => line.match(sourceCitation)?.[1] ?? [])),
      entries = new Map();
    let added = 0;
    for (const {
      fields: [sha, short, date, subject],
      paths,
    } of commits) {
      const recorded = source === null
        ? localHashes.some((h) => sha.startsWith(h)) : sourceHashes.has(`${source}:${sha}`);
      if (recorded || !paths.some((p) => layerOf(b, p, source) === layer))
        continue;
      const pr = subject.match(/\s*\(#(\d+)\)\s*$/);
      let title = (pr ? subject.slice(0, pr.index) : subject).trim();
      if (title && !/[。．.!?！？]$/.test(title)) title += "。";
      const kind =
        b.cfg.kind_rules.find((r) => new RegExp(r.pattern, "i").test(title))
          ?.kind || "**Update**";
      const refs = [
        ...(pr
          ? [web ? `[#${pr[1]}](${web}/pull/${pr[1]})` : `#${pr[1]}`]
          : []),
        "`" + (source === null ? short || sha.slice(0, 7) : `${source}:${sha}`) + "`",
      ];
      if (!entries.has(date)) entries.set(date, []);
      entries.get(date).push(`- ${kind} ${title} (${refs.join(", ")})`);
      added++;
    }
    if (!added) continue;
    existing ||= `# ${b.log.heading_prefix}${layer}\n`;
    results.push(`${rel(file, b.repo)}: ${added} 件`);
    if (args.dryRun) {
      console.log(`--- ${rel(file, b.repo)} (dry-run) ---`);
      for (const date of [...entries.keys()].sort(compare).reverse())
        console.log(`## ${date}\n${entries.get(date).join("\n")}`);
      console.log();
    } else if (args.write)
      changed += Number(write(file, insertLog(existing, entries)));
  }
  if (!results.length) console.log("log.md に追記すべき変更はありません。");
  else {
    if (args.write)
      console.log(`log.md を更新しました（${changed} ファイル）:`);
    else if (!args.dryRun)
      console.log("追記対象（--write で書き込み / --dry-run で内容確認）:");
    results.forEach((l) => console.log(`  ${l}`));
  }
  return 0;
}
