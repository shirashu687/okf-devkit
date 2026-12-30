import fs from "node:fs";
import path from "node:path";
import YAML from "yaml";
import { ComparisonError, OkfError, inside, isCodeSourceName, isMap, resolveCommit, sourceSnapshotGit, write } from "./core.mjs";

const statePath = ".okf/source-sync.json";
const isFullSha = (sha) => typeof sha === "string" && /^(?:[0-9a-f]{40}|[0-9a-f]{64})(?![\s\S])/i.test(sha);

function stateFile(root) {
  const file = path.join(root, statePath);
  inside(root, path.dirname(file));
  if (fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink())
    throw new OkfError(`${statePath} にシンボリックリンクは使用できません`);
  return file;
}

function readState(file) {
  let state;
  try {
    const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
    const json = utf8.decode(fs.readFileSync(file));
    state = JSON.parse(json);
    // JSON.parse accepts repeated keys. Check the parsed document for ambiguity before using the state.
    if (YAML.parseDocument(json, { schema: "json" }).errors.some((error) => error.code === "DUPLICATE_KEY"))
      throw new OkfError(`${statePath} に重複するキーがあります`);
  } catch (error) {
    if (error.code === "ENOENT") return new Map();
    if (error instanceof OkfError) throw error;
    throw new OkfError(`${statePath} を読み取れません。状態ファイルを確認してください`);
  }
  if (!isMap(state) || Object.keys(state).length !== 2 || state.version !== 1 || !isMap(state.sources))
    throw new OkfError(`${statePath} の形式が不正です。version と sources を確認してください`);

  const sources = new Map();
  for (const [name, sha] of Object.entries(state.sources)) {
    if (!isCodeSourceName(name) || !isFullSha(sha))
      throw new OkfError(`${statePath} のソース名または SHA が不正です`);
    sources.set(name, sha.toLowerCase());
  }
  return sources;
}

export function savedNames(bundle) {
  return new Set(readState(stateFile(bundle.repo)).keys());
}

function isExactCommit(root, sha) {
  return isFullSha(sha) && resolveCommit(root, sha, sourceSnapshotGit) === sha;
}

function requireBaseline(root, source, sha) {
  if (!isExactCommit(root, sha))
    throw new OkfError(`ソース \`${source}\` の反映済み SHA をコミットに解決できません: ${sha}`);
}

export function compareSource(bundle, source, includeWorkingTree, facts = null) {
  const root = bundle.codeSourceRoot(source);
  const head = resolveCommit(root, "HEAD", sourceSnapshotGit);
  if (facts) facts.head_sha = head;
  const base = readState(stateFile(bundle.repo)).get(source);
  if (facts) facts.base_sha = base ?? null;
  if (!base)
    throw new ComparisonError("no-baseline",
      `ソース \`${source}\` の反映済み SHA は未登録です。` +
      `\`okf mark-synced ${source} <SHA>\` で登録するか、` +
      `\`okf affected --source ${source} --base <ref>\` で調査してください`,
    );
  if (!head) throw new ComparisonError("no-head", `ソース \`${source}\` の HEAD をコミットに解決できません`);
  try {
    requireBaseline(root, source, base);
  } catch (error) {
    if (facts) throw new ComparisonError("invalid-baseline", error.message);
    throw error;
  }

  const diff = ["diff", "--name-only", "--no-renames", "--ignore-submodules=none", "-z"];
  const [rc, out] = sourceSnapshotGit(root, ...diff, base, head, "--");
  if (rc)
    throw new OkfError(`ソース \`${source}\` の git diff に失敗しました（${base} -> ${head}）`);
  const paths = new Set(out.split("\0"));
  if (includeWorkingTree) {
    const queries = [
      [...diff, "--cached", head, "--"],
      [...diff, "--"],
      ["ls-files", "--others", "--exclude-standard", "-z", "--"],
    ];
    for (const args of queries) {
      const [rc, out] = sourceSnapshotGit(root, ...args);
      if (rc) throw new OkfError(`ソース \`${source}\` の作業ツリーの変更を取得できません`);
      for (const file of out.split("\0")) paths.add(file);
    }
  }
  paths.delete("");
  return { base, head, paths: [...paths].sort() };
}

export function cmdMarkSynced(bundle, { source, sha: suppliedSha }) {
  const root = bundle.codeSourceRoot(source);
  const sha = suppliedSha.toLowerCase();
  const file = stateFile(bundle.repo);
  const lock = `${file}.lock`;
  fs.mkdirSync(path.dirname(lock), { recursive: true });
  try {
    fs.mkdirSync(lock);
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    throw new OkfError(`${statePath} は別の更新と競合しています（${path.basename(lock)}）`);
  }

  try {
    const sources = readState(file);
    if (!isExactCommit(root, sha))
      throw new OkfError(`ソース \`${source}\` に実在するコミットの完全な SHA を指定してください: ${suppliedSha}`);
    const previous = sources.get(source);
    if (previous !== sha) {
      if (previous !== undefined) {
        requireBaseline(root, source, previous);
        const [rc] = sourceSnapshotGit(root, "merge-base", "--is-ancestor", previous, sha);
        if (rc)
          throw new OkfError(
            `ソース \`${source}\` の指定 SHA が反映済み SHA と同じか子孫かを確認できません。` +
            "基準を変更するには文書を再照合し、状態の変更を Git でレビューしてください",
          );
      }
      sources.set(source, sha);
      const orderedSources = Object.fromEntries([...sources.keys()].sort().map((name) => [name, sources.get(name)]));
      write(file, JSON.stringify({ version: 1, sources: orderedSources }, null, 2) + "\n");
    }
  } finally {
    fs.rmdirSync(lock);
  }
  console.log(`ソース \`${source}\` の反映済み SHA: ${sha}`);
  return 0;
}
