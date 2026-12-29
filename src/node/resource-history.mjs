// Git-only inventory. No document reference enters this module.
import fs from "node:fs";
import path from "node:path";
import { sourceSnapshotGit, resolveCommit } from "./core.mjs";

export class Unavailable extends Error {}

function working(root, name) {
  let file = root, info;
  for (const part of name.split("/")) {
    if (!part || part === "." || part === ".." || (process.platform === "win32" && /[\\:]/.test(part)))
      return "unsafe";
    file = path.join(file, part);
    try {
      info = fs.lstatSync(file);
    } catch (error) {
      return ["ENOENT", "ENOTDIR"].includes(error.code) ? "missing" : "unavailable";
    }
    if (info.isSymbolicLink()) return "link";
  }
  return info.isFile() ? "file" : "other";
}

const boundaryKey = name => process.platform === "win32" ? name.toLowerCase() : name;

function isBlocked(blocked, name) {
  const parts = name.split("/");
  return blocked.size && parts.some((_, i) => blocked.has(boundaryKey(parts.slice(0, i + 1).join("/"))));
}

export function inventory(root, comparison) {
  const blocked = new Set(), sparse = new Set();
  function run(args, reason = "git-failed") {
    const [rc, out] = sourceSnapshotGit(root, ...args);
    if (rc || out.includes("\ufffd")) throw new Unavailable(reason);
    return out;
  }
  const records = (...args) => run([...args, "-z", "--", "."]).split("\0").filter(Boolean);
  function files(...args) {
    const result = new Map();
    for (const record of records(...args)) {
      const tab = record.indexOf("\t");
      const indexed = args[0] === "ls-files";
      const name = record.slice(tab + 1);
      if (indexed && record[0] === "S") sparse.add(name);
      const [mode, , stage] = record.slice(indexed ? 2 : 0, tab).split(" ");
      if (indexed && stage !== "0") throw new Unavailable("index-conflict");
      if (mode === "120000" || mode === "160000") blocked.add(boundaryKey(name));
      result.set(name, ({"100644":"file", "100755":"file", "120000":"link",
        "160000":"submodule"})[mode] ?? "other");
    }
    return result;
  }
  const head = run(["rev-parse", "--verify", "HEAD^{commit}"], "no-head").trim();
  if (comparison.head && comparison.head !== head) throw new Unavailable("head-changed");
  comparison.head = head;
  if (run(["rev-parse", "--is-shallow-repository"]).trim() !== "false") throw new Unavailable("shallow");
  if (!comparison.base) {
    const ref = resolveCommit(root, comparison.ref, sourceSnapshotGit)
      || resolveCommit(root, "origin/" + comparison.ref, sourceSnapshotGit);
    if (!ref) throw new Unavailable("unknown-ref");
    comparison.base = run(["merge-base", ref, head], "no-common-ancestor").trim();
  }
  const before = files("ls-tree", "-r", comparison.base);
  let current = files("ls-tree", "-r", head);
  const diff = ["diff", "--name-only", "--relative", "--no-renames", "--no-ext-diff",
    "--no-textconv", "--ignore-submodules=all"];
  const stages = { committed: new Set(records(...diff, comparison.base, head)) };
  if (comparison.working_tree) {
    const index = files("ls-files", "--stage", "-t");
    stages.staged = new Set(records(...diff, "--cached", head));
    stages.unstaged = new Set(records(...diff));
    stages.untracked = new Set(records("ls-files", "--others", "--exclude-standard"));
    const names = new Set([...before.keys(), ...current.keys(), ...index.keys(), ...stages.untracked]);
    current = new Map();
    for (const name of names) {
      // A former regular file may now be inside a gitlink. Never probe it.
      const kind = isBlocked(blocked, name) ? "blocked" : working(root, name);
      // A missing skip-worktree entry is not a worktree deletion.
      current.set(name, kind === "missing" && sparse.has(name) ? index.get(name) : kind);
    }
    for (const [name, kind] of current)
      if (kind === "link" || kind === "unsafe") blocked.add(boundaryKey(name));
  }
  return { before, current, stages, blocked };
}

export function lookup(snapshot, name, explicit) {
  const before = snapshot.before.get(name) ?? "missing", current = snapshot.current.get(name) ?? "missing";
  const stages = Object.keys(snapshot.stages).filter(k => snapshot.stages[k].has(name));
  const result = { before, current, stages };
  if (isBlocked(snapshot.blocked, name))
    return { ...result, status:"excluded", reason:"link-or-submodule" };
  if (current === "unavailable") return { ...result, status:"unavailable", reason:"stat-failed" };
  if ([before, current].includes("other")) return { ...result, status:"excluded", reason:"not-regular" };
  if (before === "missing" && current === "missing")
    return { ...result, status:explicit ? "unresolved" : "excluded", reason:explicit ? "missing" : "ambiguous" };
  if (!stages.length) return { ...result, status:"unchanged" };
  const status = current === "missing" ? "deleted" : before === "file" ? "modified" :
    stages.includes("untracked") ? "untracked" : "added";
  return { ...result, status };
}
