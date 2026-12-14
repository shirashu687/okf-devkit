import fs from "node:fs";
import path from "node:path";
import { Bundle, OkfError, inside, realPath, sourceGit } from "./core.mjs";

const key = "okf.backlogWorkspace";

function validate(bundle, args) {
  const tasks = bundle.backlogDir();
  if (!fs.statSync(tasks).isDirectory()) throw new Error();
  if (args.command === "new") {
    const template = inside(bundle.root, path.resolve(bundle.root, bundle.cfg.templates["Backlog Item"]));
    if (!fs.statSync(template).isFile() || /[\\/:]/.test(bundle.backlog.prefix)) throw new Error();
  }

  // Check every index destination before saving the item, including OKF 0.2.
  const pending = args.index ? [bundle.root] : [];
  for (const entry of fs.readdirSync(tasks, { withFileTypes: true }))
    if (entry.isSymbolicLink()) throw new Error();
  while (pending.length) {
    const dir = pending.pop();
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) throw new Error();
      const file = path.join(dir, entry.name);
      if (entry.isDirectory() && bundle.includesDir(file)) pending.push(file);
    }
  }
}

function contains(parent, child) {
  const relative = path.relative(parent, child);
  return !path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(".." + path.sep);
}

// Document discovery can cross a Git boundary or start in a subdirectory.
function checkSharedRoots(project, workspace) {
  // Keep every resolved prefix: a junction can enter the shared tree and
  // another can leave it, even when neither endpoint names that tree.
  const parents = [];
  for (let dir = path.dirname(workspace); ; dir = path.dirname(dir)) {
    parents.push(fs.realpathSync.native(dir));
    if (dir === path.dirname(dir)) break;
  }
  const seen = new Set();
  for (const start of [project, path.dirname(workspace)]) {
    for (let dir = start; !seen.has(dir); dir = path.dirname(dir)) {
      seen.add(dir);
      if (!fs.lstatSync(path.join(dir, "okf.yml"), {throwIfNoEntry: false})) continue;
      const shared = new Bundle(fs.realpathSync.native(dir));
      for (const root of [shared.root, realPath(path.join(shared.repo, "_site"))]) {
        if (contains(root, workspace) || contains(workspace, root) ||
            parents.some(parent => contains(root, parent))) throw new Error();
      }
    }
  }
}

// Only read the selected clone's own configuration. Never chain bindings.
export function localBacklog(project, args) {
  if (args.config || !(["backlog", "status"].includes(args.command) ||
      (args.command === "new" && args.kind === "backlog"))) return null;
  for (let dir = project; ; dir = path.dirname(dir)) {
    const marker = path.join(dir, ".git");
    if (fs.statSync(marker, { throwIfNoEntry: false })?.isFile() || fs.existsSync(path.join(marker, "HEAD"))) break;
    if (dir === path.dirname(dir)) return null;
  }
  const [rc, raw] = sourceGit(project, "config", "--local", "--no-includes", "--null", "--get-all", key);
  if (rc === 1) return null;
  if (rc) throw new OkfError(`Git のローカル設定 ${key} を確認できません`);
  const values = raw.replace(/\0$/, "").split("\0");
  if (values.length !== 1 || !values[0].trim() || /[\r\n]/.test(raw))
    throw new OkfError(`${key} には外部の OKF ルートを一つだけ指定してください`);
  // Only leading parent steps are unambiguous across symlink resolution rules.
  const parts = values[0].split(path.sep === "/" ? /\// : /[\\/]/).filter(p => p && p !== ".");
  if (parts.some((part, i) => part === ".." && (i ? parts[i - 1] !== ".." : path.isAbsolute(values[0]))))
    throw new OkfError(`${key}: .. は相対パスの先頭でのみ使用できます`);
  try {
    const [status, top] = sourceGit(project, "rev-parse", "--show-toplevel");
    if (status || !top.trim()) throw new Error();
    const code = fs.realpathSync.native(top.replace(/[\r\n]+$/, ""));
    const registered = path.resolve(code, values[0]);
    const workspace = fs.realpathSync.native(registered);
    if (contains(code, workspace) || contains(workspace, code)) throw new Error();
    for (const location of new Set([registered, workspace])) checkSharedRoots(project, location);
    if (!fs.lstatSync(path.join(workspace, "okf.yml")).isFile()) throw new Error();
    const bundle = new Bundle(workspace);
    validate(bundle, args);
    return bundle;
  } catch {
    // Do not expose private paths or retry against the shared project.
    throw new OkfError(`${key}: モノレポ外の okf.yml、バンドル、Backlog の配置を確認してください`);
  }
}
