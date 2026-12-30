import fs from "node:fs";
import path from "node:path";
import MarkdownIt from "markdown-it";
import {
  Doc,
  MarkerError,
  OkfError,
  codeGlobNoMatch,
  compare,
  dataDir,
  dateOnly,
  extractDate,
  inside,
  isMap,
  localReference,
  matchesCodePath,
  parseYaml,
  read,
  rel,
  resolveCommit,
  sourceSnapshotGit,
  splitCodeGlob,
  timestamp,
  today,
} from "./core.mjs";
import { BacklogMetadata, problemFile } from "./backlog-metadata.mjs";
import { readIndex, renderIndex } from "./index.mjs";
import { isShallow, pathTimes, requireFullSourceHistory, sourceHeadFiles } from "./history.mjs";
import { applyBaseline, scaffoldHash, scaffoldHashes } from "./diagnostics.mjs";

export const findingText = (f) =>
  `${f.path}${f.line ? ":" + f.line : ""} ${f.level} ${f.rule} ${f.message}`;
export const missingLocalGlob = Symbol("missingLocalGlob");
export const syncFindingLine = Symbol("syncFindingLine");
const findingFile = Symbol("findingFile");
const baselineTarget = Symbol("baselineTarget");
const repr = (value) =>
  value === null || value === undefined
    ? "None"
    : typeof value === "boolean"
      ? value
        ? "True"
        : "False"
      : typeof value === "string"
        ? `'${value}'`
        : JSON.stringify(value);
const typeName = (value) =>
  Array.isArray(value)
    ? "list"
    : value === null
      ? "NoneType"
      : typeof value === "string"
        ? "str"
        : typeof value === "boolean"
          ? "bool"
          : typeof value === "number"
            ? Number.isInteger(value)
              ? "int"
              : "float"
            : "dict";
function actorProblem(value, label) {
  if (!isMap(value))
    return `\`${label}\` はマップ（\`by\` / \`at\`）である必要があります`;
  if (
    typeof value.by !== "string" ||
    !/^(?:human:\S+|process:\S+|[^\s/]+\/[^\s/]+)$/.test(value.by.trim())
  )
    return `\`${label}.by: ${repr(value.by)}\` は Actor 表記（producer/version, human:, process:）ではありません`;
  if (value.at != null && timestamp(value.at) === null)
    return `\`${label}.at: ${repr(value.at)}\` は ISO 8601 ではありません`;
  return null;
}
export function trust(doc) {
  if (doc.okf03) return doc.currentTrust();
  const actors = Array.isArray(doc.fm.verified)
    ? doc.fm.verified
        .filter(isMap)
        .map((v) => v.by)
        .filter((v) => typeof v === "string")
        .map((v) => v.trim())
    : [];
  return !actors.length
    ? "unverified"
    : actors.some((v) => v.startsWith("human:"))
      ? "human-reviewed"
      : "machine-confirmed";
}
const placeholderPattern = /<[^<>\r\n]+>/g;
const markdown = new MarkdownIt("commonmark", { html: false });
let templatePlaceholders;
function* yamlStrings(value) {
  if (typeof value === "string") yield value;
  else if (Array.isArray(value) || isMap(value)) {
    for (const child of Object.values(value)) yield* yamlStrings(child);
  }
}
function remainingPlaceholders(doc) {
  if (!templatePlaceholders) {
    const directory = path.join(dataDir, "scaffold", "templates");
    templatePlaceholders = { frontmatter: new Set(), body: new Set() };
    for (const file of fs.readdirSync(directory)) {
      if (!file.endsWith(".md") || file === "log.md") continue;
      const text = read(path.join(directory, file));
      const boundary = text.indexOf("\n---\n");
      if (boundary < 0) continue;
      const frontmatter = text.slice(0, boundary);
      const body = text.slice(boundary + 5);
      for (const token of frontmatter.match(placeholderPattern) || [])
        templatePlaceholders.frontmatter.add(token);
      for (const token of body.match(placeholderPattern) || [])
        templatePlaceholders.body.add(token);
    }
  }
  const bodyStart = doc.fmLines.length + 2;
  let prefix = "<okf-placeholder-";
  while (doc.text.includes(prefix)) prefix = "<x" + prefix.slice(1);
  const candidates = new Map();
  // Keep the source location even when a known prompt contains Markdown syntax.
  const mark = (text, allowed, start) => text.replace(placeholderPattern, (token, offset) => {
    if (!allowed.has(token)) return token;
    const marker = prefix + candidates.size + ">";
    const line = start + text.slice(0, offset).split("\n").length - 1;
    candidates.set(marker, [line, token]);
    return marker;
  });
  const header = mark(doc.fmLines.join("\n"), templatePlaceholders.frontmatter, 2);
  const parsedStrings = [];
  if (candidates.size) {
    try {
      parsedStrings.push(...yamlStrings(parseYaml(header, doc.repoRel, doc.okf03)));
    } catch (error) {
      if (!(error instanceof OkfError)) throw error;
      // The original frontmatter was already validated.
    }
  }
  const body = mark(doc.body, templatePlaceholders.body, bodyStart + 1);
  if (body !== doc.body) {
    for (const block of markdown.parse(body, {})) {
      if (block.type !== "inline") continue;
      for (const inline of block.children)
        if (inline.type === "text") parsedStrings.push(inline.content);
    }
  }
  const visible = new Set(parsedStrings.flatMap((text) => text.match(placeholderPattern) || []));
  const remaining = new Map();
  for (const [marker, [line, token]] of candidates)
    if (visible.has(marker) && !remaining.has(line)) remaining.set(line, token);
  return remaining;
}
export function runLint(b, { project = false } = {}) {
  project ||= !b.okf03;
  const findings = [];
  const unavailableSources = new Set();
  const add = (doc, key, level, rule, message, { missingGlob, target } = {}) => {
    const line = typeof key === "number" ? key : key ? doc.line(key) : null;
    findings.push({
      path: doc.repoRel,
      [findingFile]: doc.path,
      line,
      level,
      rule,
      message,
      [missingLocalGlob]: missingGlob,
      [syncFindingLine]: missingGlob === undefined ? undefined : doc.codeGlobsLine(),
      [baselineTarget]: target,
    });
  };
  const documents = b.okf03 ? b.files().map((file) => new Doc(file, b)) : b.docs();
  for (const d of documents) {
    if (b.okf03 && !d.fmOpened) continue;
    if (!d.hasFm || d.fmError) {
      add(
        d,
        1,
        "error",
        "L1",
        `frontmatter を読めません: ${d.fmError || "frontmatter がありません"}`,
      );
      continue;
    }
    if (b.okf03) {
      if (!d.type) continue;
      for (const [key, message] of d.okfMetadataProblems()) {
        const rule = ["generated", "verified"].includes(key) ? "L6" : "L14";
        add(d, key, "warn", rule, message);
      }
    }
    if (!project) continue;
    for (const [line, token] of remainingPlaceholders(d))
      add(d, line, "warn", "L15", "雛形の記入例が残っています: " + token);
    if (!d.type) add(d, "type", "error", "L2", "`type` が空です");
    else if (!b.types.includes(d.type))
      add(
        d,
        "type",
        "error",
        "L3",
        `\`type: ${d.type}\` は語彙表にありません（CONVENTIONS.md §2）`,
      );
    if (
      d.fm.status != null &&
      (typeof d.fm.status !== "string" ||
        !b.cfg.statuses.includes(d.fm.status.trim()))
    )
      add(
        d,
        "status",
        "error",
        "L4",
        `\`status: ${repr(d.fm.status)}\` は ${b.cfg.statuses.join("/")} のいずれか（文字列）にしてください`,
      );
    if (typeof d.fm.layer !== "string" || !b.layers.includes(d.fm.layer.trim()))
      add(
        d,
        "layer",
        "error",
        "L5",
        `\`layer\` は ${b.layers.join("/")} のいずれかが必要です（現在: ${repr(d.fm.layer)}）`,
      );
    if (!b.okf03 && d.fm.generated != null) {
      const p = actorProblem(d.fm.generated, "generated");
      if (p) add(d, "generated", "warn", "L6", p);
    }
    const verified = d.fm.verified;
    if (!b.okf03 && verified != null) {
      if (!Array.isArray(verified))
        add(
          d,
          "verified",
          "warn",
          "L6",
          `\`verified\` はリストである必要があります（現在: ${typeName(verified)}）`,
        );
      else if (!verified.length)
        add(d, "verified", "warn", "L6", "`verified` が空配列です");
      else
        verified.forEach((v, i) => {
          const p = actorProblem(v, `verified[${i + 1}]`);
          if (p) add(d, "verified", "warn", "L6", p);
        });
    }
    if ((d.description.match(/[。！？]|[.!?](?=\s|$)/g) || []).length > 1)
      add(
        d,
        "description",
        "warn",
        "L9",
        "`description` は一文にしてください（文末記号が 2 つ以上あります）",
      );
    if ([...d.description].length > 120)
      add(
        d,
        "description",
        "warn",
        "L9",
        `\`description\` が 120 字を超えています（${[...d.description].length} 字）`,
        { target: "description-too-long" },
      );
    const globs = d.fm.code_globs;
    if (globs != null) {
      if (!Array.isArray(globs))
        add(
          d,
          "code_globs",
          "error",
          "L10",
          `\`code_globs\` はリストである必要があります（現在: ${typeName(globs)}）`,
        );
      else
        globs.forEach((v, i) => {
          if (typeof v !== "string" || !v.trim())
            add(
              d,
              "code_globs",
              "error",
              "L10",
              `\`code_globs[${i + 1}]\` が空、または文字列ではありません`,
            );
        });
    }
    if (
      !d.globs.length &&
      d.status !== "deprecated" &&
      ["Project Overview", "Architecture", "Reference", "How-To"].includes(
        d.type,
      )
    )
      add(
        d,
        "type",
        "warn",
        "L10",
        `\`code_globs\` がありません（type: ${d.type} はコード由来なので更新検知の起点が必要です）`,
      );
    for (const g of d.globs) {
      const [source, relative] = splitCodeGlob(g);
      let files;
      if (source === null) {
        files = b.resources(g);
      } else if (relative === null) {
        add(d, "code_globs", "warn", "L10", `\`code_globs: ${g}\` はソースルートからの有効な相対パターンで指定してください`);
        continue;
      } else if (unavailableSources.has(source)) {
        continue;
      } else {
        let root;
        try {
          root = b.codeSourceRoot(source);
        } catch (error) {
          if (!(error instanceof OkfError)) throw error;
          unavailableSources.add(source);
          add(d, "code_globs", "warn", "L10", `外部コード未照合。${error.message}`,
            { target: `external-unavailable:${source}` });
          continue;
        }
        try {
          files = b.resources(relative, { root, confined: true });
        } catch (error) {
          if (typeof error.code !== "string") throw error;
          add(d, "code_globs", "warn", "L10", `\`code_globs: ${g}\` の外部コードを照合できませんでした`);
          continue;
        }
      }
      if (!files.length)
        add(
          d,
          "code_globs",
          "warn",
          "L10",
          `\`code_globs: ${g}\` ${codeGlobNoMatch(g, b.codeGlobExclude)}`,
          { missingGlob: source === null ? g : undefined },
        );
    }
    const sources = d.fm.sources;
    if (!b.okf03 && sources != null) {
      if (!Array.isArray(sources))
        add(
          d,
          "sources",
          "warn",
          "L14",
          `\`sources\` はリストである必要があります（現在: ${typeName(sources)}）`,
        );
      else
        sources.forEach((s, i) => {
          if (!isMap(s))
            add(
              d,
              "sources",
              "warn",
              "L14",
              `\`sources[${i + 1}]\` はマップ（\`- resource: ...\`）である必要があります`,
            );
          else if (typeof s.resource !== "string" || !s.resource.trim())
            add(
              d,
              "sources",
              "warn",
              "L14",
              `\`sources[${i + 1}].resource\` が空、または文字列ではありません`,
            );
        });
    }
    const related = d.fm.related;
    if (related != null && !Array.isArray(related))
      add(
        d,
        "related",
        "warn",
        "L11",
        `\`related\` はリストである必要があります（現在: ${typeName(related)}）`,
      );
    else if (Array.isArray(related))
      for (const href of related) {
        if (typeof href !== "string" || !href.trim()) {
          add(
            d,
            "related",
            "warn",
            "L11",
            `\`related\` の要素が文字列ではありません: ${repr(href)}`,
          );
          continue;
        }
        if (b.okf03) {
          const [, , problem] = localReference(b, d.bundleRel.slice(1), href);
          if (problem === "outside")
            add(d, "related", "warn", "L11", `\`related\` はバンドル（${rel(b.root, b.repo)}/）内を指す必要があります: ${href}`);
          else if (problem === "missing")
            add(d, "related", "warn", "L11", `\`related\` のリンク先が存在しません: ${href}`);
          continue;
        }
        const target = href.split("#")[0].trim();
        if (!target || /^https?:\/\//.test(target)) continue;
        const candidate = path.resolve(
          target.startsWith("/") ? b.root : path.dirname(d.path),
          target.replace(/^\//, ""),
        );
        try {
          inside(b.root, candidate);
        } catch {
          add(
            d,
            "related",
            "warn",
            "L11",
            `\`related\` はバンドル（${rel(b.root, b.repo)}/）内を指す必要があります: ${href}`,
          );
          continue;
        }
        if (!fs.existsSync(candidate))
          add(
            d,
            "related",
            "warn",
            "L11",
            `\`related\` のリンク先が存在しません: ${href}`,
          );
      }
    if (d.type === "Backlog Item") {
      const state = d.fm.state;
      if (typeof state !== "string" || !b.backlog.states.includes(state.trim()))
        add(
          d,
          "state",
          "error",
          "L12",
          `\`state\` は ${b.backlog.states.join("/")} のいずれかが必要です（現在: ${repr(state)}）`,
        );
      else if (state.trim() === "done" && !dateOnly(d.fm.done_at))
        add(
          d,
          "done_at",
          "error",
          "L12",
          `\`state: done\` には \`done_at: YYYY-MM-DD\`（実在する日付）が必要です（現在: ${repr(d.fm.done_at)}）`,
        );
    }
  }
  for (const dir of b.dirs()) {
    const index = path.join(dir, "index.md"),
      log = path.join(dir, "log.md");
    if (b.okf03 ? fs.lstatSync(index, { throwIfNoEntry: false })?.isFile() : fs.existsSync(index)) {
      const d = new Doc(index, b);
      if (d.fmOpened && !d.hasFm)
        add(
          d,
          1,
          "error",
          "L7",
          `index.md の frontmatter が壊れています: ${d.fmError}`,
        );
      else if (d.hasFm && d.fmError)
        add(
          d,
          1,
          "error",
          "L7",
          `index.md の frontmatter を読めません: ${d.fmError}`,
        );
      else if (
        d.hasFm &&
        !(dir === b.root && (b.okf03 || Object.keys(d.fm).every((k) => k === "okf_version")))
      )
        add(
          d,
          1,
          "error",
          "L7",
          "index.md は frontmatter を持てません（ルートの `okf_version` のみ例外）",
        );
    }
    if (b.okf03 ? fs.lstatSync(log, { throwIfNoEntry: false })?.isFile() : fs.existsSync(log)) {
      const d = new Doc(log, b);
      if (d.fmOpened)
        add(
          d,
          1,
          "error",
          "L7",
          "log.md は frontmatter を持てません（OKF v0.2 §8 の予約ファイル）",
        );
      let prev = null;
      const seen = new Map();
      d.text.split("\n").forEach((line, i) => {
        if (!line.startsWith("## ")) return;
        const heading = line.slice(3).trim();
        if (!dateOnly(heading)) {
          add(
            d,
            i + 1,
            "warn",
            "L8",
            `見出しが ISO 8601 の実在する日付ではありません: ${heading}`,
          );
          return;
        }
        if (seen.has(heading))
          add(
            d,
            i + 1,
            "warn",
            "L8",
            `日付見出しが重複しています: ${heading}（${seen.get(heading)} 行目にもあります）`,
            { target: `duplicate-date:${heading}` },
          );
        else seen.set(heading, i + 1);
        if (prev && heading > prev)
          add(
            d,
            i + 1,
            "warn",
            "L8",
            `日付見出しが新しい順になっていません: ${prev} の後に ${heading}`,
          );
        prev = heading;
      });
    }
    if (!project) continue;
    try {
      const content = renderIndex(b, dir);
      if (!fs.existsSync(index) || readIndex(b, index) !== content)
        findings.push({
          path: rel(index, b.repo),
          [findingFile]: index,
          line: null,
          level: "error",
          rule: "L13",
          message:
            "index.md が最新ではありません（`okf index --write` を実行してください）",
        });
    } catch (e) {
      if (!(e instanceof MarkerError)) throw e;
      findings.push({
        path: rel(index, b.repo),
        [findingFile]: index,
        line: null,
        level: "error",
        rule: "L13",
        message: e.message,
      });
    }
  }
  if (project) {
    for (const { path, line, message, [problemFile]: file } of new BacklogMetadata(b).problems)
      findings.push({ path, [findingFile]: file, line, message, level: "error", rule: "L16" });
  }
  return findings.sort(
    (a, c) =>
      compare(a.path, c.path) ||
      (a.line || 0) - (c.line || 0) ||
      compare(a.rule, c.rule),
  );
}
export function lintUnavailable(scope = null, code = "LINT_UNAVAILABLE") {
  const message = code === "BASELINE_UNAVAILABLE"
    ? "警告ベースラインを適用できませんでした。"
    : "規約検査を完了できませんでした。";
  return {schema_version: 1, status: "unavailable", scope, counts: null,
    diagnostics: [{code, severity: "error", path: null, line: null, message}]};
}

function lintDiagnostic(finding, root) {
  const {rule: code, level, line} = finding;
  const severity = level === "warn" ? "warning" : level;
  const original = finding[findingFile];
  const file = original ? path.relative(root, original).split(path.sep).join("/") : "";
  // Findings can contain source values in both paths and messages.
  const location = !file || /[\x00-\x1f\x7f:\\\ufffd]|^\/|(?:^|\/)\.\.(?:\/|$)/.test(file) ? null : file;
  return {code, severity, path: location, line: line ?? null, message: `規約 ${code} を確認してください。`};
}

export function cmdLint(b, args = {}, collect = null) {
  const scope = b.okf03 ? (args.project ? "lint-0.3-project" : "lint-0.3") : "lint-0.2";
  const allFindings = runLint(b, args);
  let findings;
  try {
    findings = applyBaseline(b.repo, args, scope, allFindings,
      (finding) => [finding.path, finding.rule, finding[baselineTarget] ?? finding.message]);
  } catch (error) {
    if (args.format === "json") {
      console.log(JSON.stringify(lintUnavailable(scope, "BASELINE_UNAVAILABLE")));
      return 1;
    }
    for (const finding of allFindings)
      if (finding.level === "error") console.log(findingText(finding));
    throw error;
  }
  const errors = findings.filter((f) => f.level === "error").length,
    warns = findings.length - errors;
  const exit = errors || (warns && (args.baseline !== undefined || (args.strict && args.writeBaseline === undefined))) ? 1 : 0;
  if (args.format === "json") {
    const diagnostics = findings.map(finding => lintDiagnostic(finding, b.repo)).sort((a, b) =>
      Buffer.compare(Buffer.from(a.path ?? ""), Buffer.from(b.path ?? "")) ||
      (a.line ?? 0) - (b.line ?? 0) || (a.code < b.code ? -1 : Number(a.code > b.code)) ||
      (a.severity < b.severity ? -1 : Number(a.severity > b.severity)));
    const result = {schema_version: 1, status: findings.length ? "needs_review" : "passed",
      scope, counts: {error: errors, warning: warns}, diagnostics};
    if (collect) collect(result);
    else console.log(JSON.stringify(result));
  } else {
    findings.forEach((f) => console.log(findingText(f)));
    console.log(`\nlint: error ${errors} 件 / warn ${warns} 件`);
  }
  return exit;
}

function sourceHeadHistory(bundle, source) {
  const root = bundle.codeSourceRoot(source);
  requireFullSourceHistory(root);
  const head = resolveCommit(root, "HEAD", sourceSnapshotGit);
  if (!head) throw new OkfError("HEAD をコミットとして解決できません");
  return {
    files: sourceHeadFiles(root, head, bundle.codeGlobExclude),
    times: pathTimes(root, head),
  };
}

export function runStale(b) {
  const results = [],
    times = pathTimes(b.repo),
    sourceHistory = new Map(),
    date = today(), now = new Date(),
    guideHashes = scaffoldHashes(b.cfg.stale ?? {});
  for (const d of b.docs()) {
    if (!d.hasFm) continue;
    const add = (kind, level, message, pattern) =>
      results.push({
        path: d.repoRel, kind, level, message,
        [missingLocalGlob]: kind === "orphan" && splitCodeGlob(pattern)[0] === null ? pattern : undefined,
        [baselineTarget]: pattern,
      });
    const raw = d.fm.generated?.at,
      gen = timestamp(raw),
      genDate = extractDate(raw),
      expiry = extractDate(d.fm.stale_after);
    if (b.okf03) {
      const freshness = d.okfFreshness(now);
      if (freshness === "stale") add("expired", "warn", `stale_after: ${d.get("stale_after")} を過ぎています`);
      if (freshness === "malformed") add("malformed-stale-after", "warn", "stale_after は RFC 3339 ではありません");
    } else if (expiry && expiry <= date) {
      add("expired", "warn", `stale_after: ${expiry} を過ぎています`);
    }
    const externalSources = new Set();
    for (const g of d.globs) {
      const [source, pattern] = splitCodeGlob(g);
      let files, commitTimes = times;
      if (source !== null) {
        if (pattern === null) {
          add("external-unverified", "info", `コード更新時刻は未検証です: \`${g}\` は相対 glob ではありません`);
          continue;
        }
        if (!sourceHistory.has(source)) {
          try {
            sourceHistory.set(source, sourceHeadHistory(b, source));
          } catch (error) {
            if (!(error instanceof OkfError)) throw error;
            sourceHistory.set(source, error.message);
          }
        }
        const history = sourceHistory.get(source);
        if (typeof history === "string") {
          if (!externalSources.has(source)) {
            externalSources.add(source);
            add("external-unverified", "info", `ソース \`${source}\` のコード更新時刻は未検証です: ${history}`);
          }
          continue;
        }
        files = history.files.filter((file) => matchesCodePath(file, pattern));
        commitTimes = history.times;
      } else {
        files = b.resources(g);
      }
      if (!files.length) {
        add(
          "orphan",
          "warn",
          `code_globs: ${g} ${codeGlobNoMatch(g, b.codeGlobExclude)}`,
          g,
        );
        continue;
      }
      if (gen === null) continue;
      if (source !== null && files.some((file) => !commitTimes.has(file))) {
        add("external-unverified", "info", `ソース \`${source}\` のコード更新時刻は未検証です: \`${g}\` の履歴が不足しています`);
        continue;
      }
      const dates = files
        .map((p) => commitTimes.get(p))
        .filter(Boolean)
        .sort((a, c) => timestamp(c) - timestamp(a));
      if (!dates.length) continue;
      const latest = dates[0],
        hasTime = !dateOnly(raw),
        shown = hasTime
          ? new Date(timestamp(latest)).toISOString().replace(/\.000Z$/, "Z")
          : latest.slice(0, 10);
      if (hasTime ? timestamp(latest) > gen : shown > genDate)
        add(
          "outdated",
          "warn",
          `${g} の最終コミット ${shown} > generated.at ${raw}`,
          g,
        );
    }
    const expected = path.dirname(d.path) === b.root ? guideHashes.get(path.basename(d.path)) : undefined;
    if (trust(d) === "unverified" && (expected === undefined || scaffoldHash(d.text) !== expected))
      add(
        "unverified",
        "info",
        d.okf03 ? "現在の内容に有効な verified がありません" : "verified がありません（人によるレビュー未実施）",
      );
    const age = genDate
      ? Math.floor((Date.parse(date) - Date.parse(genDate)) / 86400000)
      : 0;
    if (
      d.status === "draft" &&
      genDate &&
      age >= (b.cfg.stale?.draft_days ?? 30)
    )
      add(
        "draft-stale",
        "info",
        `status: draft のまま ${age} 日経過しています`,
      );
  }
  return results.sort(
    (a, c) =>
      Number(a.level !== "warn") - Number(c.level !== "warn") ||
      compare(a.path, c.path) ||
      compare(a.kind, c.kind),
  );
}
export function cmdStale(b, args = {}) {
  if (isShallow(b.repo))
    console.error(
      "[okf stale] 警告: shallow clone のため outdated 判定が不正確になる可能性があります。",
    );
  const result = applyBaseline(b.repo, args, "stale", runStale(b),
    (item) => [item.path, item.kind, item[baselineTarget] ?? "stale_after"]);
  const warns = result.filter((r) => r.level === "warn").length;
  if (args.format === "json") console.log(JSON.stringify(result, null, 2));
  else if (!result.length) console.log("陳腐化の兆候はありません。");
  else {
    result.forEach((r) =>
      console.log(`${r.path} ${r.level} ${r.kind} ${r.message}`),
    );
    console.log(`\nstale: warn ${warns} 件 / info ${result.length - warns} 件`);
  }
  return warns && args.baseline !== undefined ? 1 : 0;
}
