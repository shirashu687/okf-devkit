import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { OkfError, isMap, write } from "./core.mjs";

export const scaffoldDocs = ["AGENTS.md", "CONVENTIONS.md"];

export function scaffoldHash(text) {
  return createHash("sha256").update(text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n")).digest("hex");
}

export function scaffoldHashes(staleConfig) {
  const { suppress_scaffold_unverified: enabled = false, scaffold_hashes: hashes = {} } = staleConfig;
  if (typeof enabled !== "boolean")
    throw new OkfError("stale.suppress_scaffold_unverified は true / false で指定してください");
  if (!isMap(hashes) || Object.entries(hashes).some(([name, digest]) =>
    !scaffoldDocs.includes(name) || typeof digest !== "string" || !/^[0-9a-f]{64}$/.test(digest)))
    throw new OkfError("stale.scaffold_hashes は scaffold 文書名と SHA-256（小文字16進）のマップで指定してください");
  return enabled ? new Map(Object.entries(hashes)) : new Map();
}

function readBaseline(file, scope) {
  let data;
  try {
    if (!fs.statSync(file).isFile()) throw new Error("expected a regular file");
    data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(fs.readFileSync(file)));
  } catch {
    throw new OkfError(`警告ベースラインを読めません: ${file}`);
  }
  if (!isMap(data) || data.version !== 1 || data.scope !== scope || !Array.isArray(data.warnings))
    throw new OkfError(`警告ベースラインの形式または検査モードが違います: ${file} (${scope})`);
  if (data.warnings.some((entry) => !Array.isArray(entry) || entry.length !== 3 ||
      entry.some((part) => typeof part !== "string" || !part)))
    throw new OkfError(`警告ベースラインの警告 ID が不正です: ${file}`);
  return data.warnings;
}

export function applyBaseline(root, args, scope, findings, key) {
  const { baseline, writeBaseline } = args;
  if (baseline === undefined && writeBaseline === undefined) return findings;
  if (baseline === "" || writeBaseline === "")
    throw new OkfError("警告ベースラインのファイル名を指定してください");
  if (baseline !== undefined) {
    const file = path.resolve(root, baseline);
    const remaining = new Map();
    for (const entry of readBaseline(file, scope)) {
      const identity = JSON.stringify(entry);
      remaining.set(identity, (remaining.get(identity) ?? 0) + 1);
    }
    return findings.filter((item) => {
      if (item.level !== "warn") return true;
      const identity = JSON.stringify(key(item));
      const count = remaining.get(identity) ?? 0;
      if (!count) return true;
      remaining.set(identity, count - 1);
      return false;
    });
  }

  if (!findings.some((item) => item.level === "error")) {
    const file = path.resolve(root, writeBaseline);
    try {
      const stat = fs.lstatSync(file, { throwIfNoEntry: false });
      if (stat && !stat.isFile())
        throw new OkfError(`警告ベースラインの書き込み先は通常のファイルを指定してください: ${file}`);
      if (stat) readBaseline(file, scope);
      const warnings = findings.filter((item) => item.level === "warn").map(key);
      warnings.sort((a, b) => Buffer.compare(Buffer.from(a[0]), Buffer.from(b[0])) ||
        Buffer.compare(Buffer.from(a[1]), Buffer.from(b[1])) ||
        Buffer.compare(Buffer.from(a[2]), Buffer.from(b[2])));
      write(file, JSON.stringify({ version: 1, scope, warnings }, null, 2) + "\n");
    } catch (error) {
      if (error instanceof OkfError) throw error;
      throw new OkfError(`警告ベースラインを書き込めません: ${file}`);
    }
  }
  return findings;
}
