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

export function inventory(root, comparison) {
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
      const [mode, , stage] = record.slice(0, tab).split(" ");
      if (args[0] === "ls-files" && stage !== "0") throw new Unavailable("index-conflict");
      result.set(record.slice(tab + 1), ({"100644":"file", "100755":"file", "120000":"link",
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
  const snapshots = [before, current];
  const diff = ["diff", "--name-only", "--relative", "--no-renames", "--no-ext-diff",
    "--no-textconv", "--ignore-submodules=all"];
  const stages = { committed: new Set(records(...diff, comparison.base, head)) };
  if (comparison.working_tree) {
    const index = files("ls-files", "--stage");
    stages.staged = new Set(records(...diff, "--cached", head));
    stages.unstaged = new Set(records(...diff));
    stages.untracked = new Set(records("ls-files", "--others", "--exclude-standard"));
    const names = new Set([...before.keys(), ...current.keys(), ...index.keys(), ...stages.untracked]);
    current = new Map([...names].map(name => [name, working(root, name)]));
    snapshots.push(index, current);
  }
  const blocked = new Set();
  for (const tree of snapshots)
    for (const [name, kind] of tree)
      if (["link", "submodule", "unsafe"].includes(kind)) blocked.add(name);
  return { before, current, stages, blocked };
}

export function lookup(snapshot, name, explicit) {
  const before = snapshot.before.get(name) ?? "missing", current = snapshot.current.get(name) ?? "missing";
  const stages = Object.keys(snapshot.stages).filter(k => snapshot.stages[k].has(name));
  const result = { before, current, stages };
  const parts = name.split("/");
  if (snapshot.blocked.size && parts.some((_, i) => snapshot.blocked.has(parts.slice(0, i + 1).join("/"))))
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
