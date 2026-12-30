import { externalGuidance } from "./resource-impact.mjs";
import { OkfError } from "./core.mjs";
import { cmdAffected } from "./history.mjs";
import { cmdLint, runStale } from "./checks.mjs";
import { cmdRender } from "./renderer.mjs";

export async function cmdCheck(b, args) {
  if (args.base !== undefined && args.paths)
    throw new OkfError("--base と --paths は同時に指定できません");
  if (args.base === "" || args.paths?.includes(""))
    throw new OkfError("空の比較元やパスは指定できません");

  let uncovered = 0;
  if (args.base || args.paths) {
    console.log("== 本文の確認候補 ==");
    uncovered = cmdAffected(b, args, { failUncovered: true });
  } else {
    console.log("変更パスは未指定です。差分の確認には --base または --paths を指定してください。");
  }
  externalGuidance(b);
  // Project lint already checks index freshness (L13).
  console.log("== 規約・目次 ==");
  const lint = cmdLint(b, { project: true, strict: true });
  const render = await cmdRender(b, { check: true, failWarnings: true });
  const findings = runStale(b);
  const outdated = new Map();
  let pending = 0;
  for (const { path, level, kind, message } of findings) {
    if (level !== "warn" && kind !== "external-unverified") continue;
    pending++;
    if (kind === "outdated") outdated.set(path, (outdated.get(path) ?? 0) + 1);
    else console.log(`${path} ${kind} ${message}`);
  }
  for (const [path, count] of outdated)
    console.log(`${path} 更新時期を確認（${count} 件）`);
  console.log(`stale: 要確認 ${pending} 件 / 通知 ${findings.length - pending} 件（詳細は stale）`);
  if (lint || render || pending || uncovered) {
    console.log("要確認。上記の指摘を確認してください。");
    return 1;
  }
  console.log("自動検査に合格しました。本文の正しさは別途確認してください。");
  return 0;
}
