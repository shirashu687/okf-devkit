import { externalGuidance } from "./resource-impact.mjs";
import { isMap, matches, OkfError, splitCodeGlob } from "./core.mjs";
import { cmdAffected } from "./history.mjs";
import { cmdLint, runStale } from "./checks.mjs";
import { cmdRender } from "./renderer.mjs";

const needsFreshnessReview = ({level, kind}) => level === "warn" || kind === "external-unverified";

function validateComparison(args) {
  if (args.base !== undefined && args.paths)
    throw new OkfError("--base と --paths は同時に指定できません");
  if (args.base === "" || args.paths?.includes(""))
    throw new OkfError("空の比較元やパスは指定できません");

}

export async function cmdCheck(b, args) {
  if (args.format === "json") return checkJson(b, args);
  validateComparison(args);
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
    if (!needsFreshnessReview({level, kind})) continue;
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

const stages = ["affected", "lint", "render", "stale"];
const stage = (status, reason = null, result = null) => ({status, reason, result});
const skippedStages = () => Object.fromEntries(stages.map(name =>
  [name, stage("skipped", "PREVIOUS_STAGE_UNAVAILABLE")]));
const unavailable = code => ({code, severity: "error", message: "点検を完了できませんでした。"});
export const checkUnavailable = () => ({schema_version: 1, status: "unavailable",
  checks: skippedStages(), diagnostics: [unavailable("CHECK_UNAVAILABLE")]});

// Check shapes only when their owning stage runs.
function validateStageConfig(b, name) {
  if (name === "affected") {
    const rules = b.cfg.layer_map ?? [];
    if (!Array.isArray(rules) || rules.some(rule => !isMap(rule) ||
        typeof rule.glob !== "string" || typeof rule.layer !== "string"))
      throw new OkfError("layer_map は glob と layer のリストで指定してください。");
    for (const rule of rules) {
      const [, pattern] = splitCodeGlob(rule.glob);
      if (pattern !== null) matches("", pattern, {unicode: true});
    }
  } else if (name === "lint") {
    for (const key of ["states", "state_order", "priorities", "efforts"]) {
      const list = b.backlog[key];
      if (!Array.isArray(list) || list.some(item => typeof item !== "string"))
        throw new OkfError("Backlog の語彙は文字列のリストで指定してください。");
    }
  } else if (name === "render") {
    const dirs = b.cfg.layer_dirs ?? {};
    if (!isMap(dirs) || Object.values(dirs).some(value => typeof value !== "string"))
      throw new OkfError("layer_dirs は文字列のマップで指定してください。");
  } else if (name === "stale") {
    const config = b.cfg.stale ?? {};
    if (!isMap(config) || !Number.isSafeInteger(Object.hasOwn(config, "draft_days") ? config.draft_days : 30))
      throw new OkfError("鮮度設定はマップ、draft_days は整数で指定してください。");
  }
}

async function checkJson(b, args) {
  const checks = skippedStages(), diagnostics = [];
  let exit = 0, current = "affected";
  try {
    validateComparison(args);
    if (args.base || args.paths) {
      validateStageConfig(b, current);
      let result;
      exit |= cmdAffected(b, args, {failUncovered: true, collect: value => { result = value; }});
      const status = result.comparison.status;
      checks.affected = status === "unresolved" ? stage("unavailable", "AFFECTED_UNAVAILABLE", result)
        : status === "partial" ? stage("needs_review", "PARTIAL_COMPARISON", result)
        : exit ? stage("needs_review", "UNCOVERED_PATHS", result) : stage("passed", null, result);
      if (status === "unresolved") {
        throw new OkfError("比較を完了できませんでした。");
      }
    } else checks.affected = stage("skipped", "NO_COMPARISON_REQUESTED");

    current = "lint";
    validateStageConfig(b, current);
    let lint;
    exit |= cmdLint(b, {project: true, strict: true, format: "json"}, value => { lint = value; });
    checks.lint = lint.status === "passed" ? stage("passed", null, lint)
      : stage("needs_review", "LINT_FINDINGS", lint);

    current = "render";
    validateStageConfig(b, current);
    let render;
    exit |= await cmdRender(b, {check: true, failWarnings: true}, undefined, value => { render = value; });
    checks.render = render.warnings ? stage("needs_review", "RENDER_WARNINGS", render)
      : stage("passed", null, render);

    current = "stale";
    validateStageConfig(b, current);
    const findings = runStale(b);
    const pending = findings.filter(needsFreshnessReview).length;
    const stale = {pending, notices: findings.length - pending};
    checks.stale = pending ? stage("needs_review", "STALE_FINDINGS", stale) : stage("passed", null, stale);
    exit |= Number(pending > 0);
  } catch {
    const code = `${current.toUpperCase()}_UNAVAILABLE`;
    checks[current] = stage("unavailable", code, checks[current].result);
    diagnostics.push(unavailable(code));
    exit = 1;
  }
  const status = diagnostics.length ? "unavailable"
    : Object.values(checks).some(item => item.status === "needs_review") ? "needs_review" : "passed";
  console.log(JSON.stringify({schema_version: 1, status, checks, diagnostics}));
  return exit;
}
