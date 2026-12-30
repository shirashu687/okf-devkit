#!/usr/bin/env node
import { asV1 } from "./affected-v1.mjs";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { Bundle, OkfError, git, now, projectRoot, write } from "./core.mjs";
import { cmdDoctor, cmdUpgrade, packageVersion } from "./setup-checks.mjs";
import { hasSupportedNode, reportUnsupportedNode } from "./runtime.mjs";
import { cmdCheck, checkUnavailable } from "./check.mjs";
import { cmdIndex } from "./index.mjs";
import { cmdAffected, cmdLog } from "./history.mjs";
import { cmdMarkSynced } from "./source-sync.mjs";
import {
  cmdLint, lintUnavailable,
  cmdStale,
  findingText,
  missingLocalGlob,
  syncFindingLine,
  runLint,
  runStale,
} from "./checks.mjs";
import { cmdInit, cmdNew, cmdStatus } from "./scaffold.mjs";
import { cmdBacklog } from "./backlog.mjs";
import { localBacklog } from "./backlog-workspace.mjs";
import { cmdRender } from "./renderer.mjs";

const commands = {
  init: "bundle-root site-name layer* force! templates! agent runner",
  check: "base paths+ format",
  index: "write! check! quiet!",
  log: "write! source range layer dry-run!",
  lint: "strict! project! baseline write-baseline format",
  stale: "format baseline write-baseline",
  affected: "base source paths+ include-working-tree! json! format",
  "mark-synced": "",
  new: "title layer type dir slug priority effort code-globs+ index!",
  doctor: "",
  upgrade: "check! agent runner",
  backlog: "",
  status: "format ready!",
  render: "output cleanup-from check! hook! open!",
  sync: "gate! session-id",
};
const backlogCommands = {
  set: "state index! blocked-by* parent label* clear-blocked-by! clear-parent! clear-labels!",
  migrate: "write!",
};
// Command help mirrors the Python CLI; runtime parsing remains independent.
const helpPages = {
  "init": {
    purpose: "OKF バンドルと設定一式を生成する",
    options: [
      ["-h, --help", "show this help message and exit", false],
      ["--bundle-root BUNDLE_ROOT", "バンドルのルート（既定: docs）", false],
      ["--site-name SITE_NAME", "ドキュメントの表示名（既定: ルートのディレクトリ名）", false],
      ["--layer NAME=GLOB[:DIR]", "層とコード配置の対応（例: appclient=src/appClient/**:appClient）。層名は英小文字・数字で始まり - _ も使用可。shared は予約名、重複不可", false],
      ["--agent AGENTS", "hook の対象（claude,codex,copilot / all / none。既定: none）", false],
      ["--runner COMMAND", "生成する案内で使う CLI の起動表記（既定: okf）", false],
      ["--templates", "全雛形を配置する（既定は Backlog のみ）", false],
      ["--force", "既存ファイルを上書きする（エージェント設定と .gitignore は保持）", false],
    ],
    epilog: "共通オプション（サブコマンドの前に指定）:\n  --root DIR     プロジェクトルート\n  --config FILE  設定ファイルのパス\n\n例: okf init --site-name MyProject",
    kinds: [],
  },
  "check": {
    purpose: "規約・目次・HTML・鮮度を読み取り点検する",
    options: [
      ["-h, --help", "show this help message and exit", false],
      ["--base BASE", "変更前のコミット。--paths と併用不可", false],
      ["--paths PATHS ...", "確認する変更パス。--base と併用不可", false],
      ["--format {text,json}", "出力形式: text / json (v1)", false],
    ],
    epilog: "例: okf check --paths src/main.js\n要確認なら終了値1。変更対象は任意指定。",
    kinds: [],
  },
  "index": {
    purpose: "index.md を再生成する",
    options: [
      ["-h, --help", "show this help message and exit", false],
      ["--write", "実際に書き込む", false],
      ["--check", "差分があれば exit 1（CI 用）", false],
      ["--quiet", "変更が無いときは何も出力しない", false],
    ],
    epilog: "共通オプション（サブコマンドの前に指定）:\n  --root DIR     プロジェクトルート\n  --config FILE  設定ファイルのパス\n\n例: okf index --check",
    kinds: [],
  },
  "log": {
    purpose: "git 履歴から log.md に追記する",
    options: [
      ["-h, --help", "show this help message and exit", false],
      ["--write", "実際に書き込む", false],
      ["--source SOURCE", "履歴を読む外部ソース名", false],
      ["--range RANGE", "git のリビジョン範囲（例: A..B）", false],
      ["--layer LAYER", "対象の層を限定する", false],
      ["--dry-run", "書き込まずに内容を表示する", false],
    ],
    epilog: "共通オプション（サブコマンドの前に指定）:\n  --root DIR     プロジェクトルート\n  --config FILE  設定ファイルのパス\n\n例: okf log --dry-run\n初回コミット前は履歴の追記をスキップします。",
    kinds: [],
  },
  "lint": {
    purpose: "OKF 適合 + 語彙の検証",
    options: [
      ["-h, --help", "show this help message and exit", false],
      ["--strict", "warn も exit 1 の対象にする", false],
      ["--format {text,json}", "出力形式: text / json (v1)", false],
      ["--project", "OKF 0.3 でもプロジェクト独自の規約を検証する", false],
      ["--baseline FILE", "既知の警告を除外し、新規警告で exit 1", false],
      ["--write-baseline FILE", "現在の警告をベースラインに保存する", false],
    ],
    epilog: "共通オプション（サブコマンドの前に指定）:\n  --root DIR     プロジェクトルート\n  --config FILE  設定ファイルのパス\n\n例: okf lint --strict",
    kinds: [],
  },
  "stale": {
    purpose: "陳腐化レポート",
    options: [
      ["-h, --help", "show this help message and exit", false],
      ["--format {text,json}", "出力形式: text / json（既定: text）", false],
      ["--baseline FILE", "既知の警告を除外し、新規警告で exit 1", false],
      ["--write-baseline FILE", "現在の警告をベースラインに保存する", false],
    ],
    epilog: "共通オプション（サブコマンドの前に指定）:\n  --root DIR     プロジェクトルート\n  --config FILE  設定ファイルのパス\n\n例: okf stale --format json",
    kinds: [],
  },
  "affected": {
    purpose: "更新すべきドキュメントを列挙する",
    options: [
      ["-h, --help", "show this help message and exit", false],
      ["--base BASE", "比較対象のコミット SHA またはブランチ（ローカルの既定: main）", false],
      ["--source SOURCE", "比較する外部ソース名（--base 省略時は保存済み SHA を使う）", false],
      ["--paths PATHS ...", "変更パスを直接指定する", false],
      ["--format {text,json}", "出力形式: text / json (v1)", false],
      ["--json", "比較範囲・根拠・未カバーを JSON で出力", false],
      ["--include-working-tree", "保存済み SHA との比較に未コミット変更を含める", false],
    ],
    epilog: "共通オプション（サブコマンドの前に指定）:\n  --root DIR     プロジェクトルート\n  --config FILE  設定ファイルのパス\n\n例: okf affected --source app / okf affected --base <比較元のコミットSHA> / okf affected --paths src/main.js\nローカルの初回コミット前は作業ツリーだけを調べます。main がなければ実在する基準または変更パスを指定します。",
    kinds: [],
  },
  "mark-synced": {
    purpose: "外部ソースの反映済み SHA を記録する",
    positionals: [["SOURCE", "外部ソース名"], ["SHA", "確認したコミットの完全な SHA"]],
    options: [["-h, --help", "show this help message and exit", false]],
    epilog: "共通オプション（サブコマンドの前に指定）:\n  --root DIR     プロジェクトルート\n  --config FILE  設定ファイルのパス\n\n例: okf mark-synced app <確認したコミットSHA>",
    kinds: [],
  },
  "new backlog": {
    purpose: "backlog アイテムを作る",
    options: [
      ["-h, --help", "show this help message and exit", false],
      ["--title TITLE", "アイテムのタイトル", true],
      ["--layer LAYER", "設定済みのレイヤー（既定: shared）", false],
      ["--priority PRIORITY", "設定済みの優先度（既定: medium）", false],
      ["--effort EFFORT", "設定済みの工数（既定: M）", false],
      ["--slug SLUG", "ファイル名の slug（日本語タイトル時に指定する）", false],
      ["--index", "作成後に索引も更新する", false],
    ],
    epilog: "共通オプション（サブコマンドの前に指定）:\n  --root DIR     プロジェクトルート\n  --config FILE  設定ファイルのパス\n\n例: okf new backlog --title \"Follow-up\"",
    kinds: [],
  },
  "new doc": {
    purpose: "通常ドキュメントを作る",
    options: [
      ["-h, --help", "show this help message and exit", false],
      ["--layer LAYER", "設定済みのレイヤー", true],
      ["--type TYPE", "設定済みのドキュメント型", true],
      ["--title TITLE", "ドキュメントのタイトル", true],
      ["--dir DIR", "層ディレクトリ配下のサブディレクトリ", false],
      ["--code-globs CODE_GLOBS ...", "根拠コードのパス/glob（複数可、コード由来の型では必須）", false],
      ["--slug SLUG", "ファイル名の slug", false],
      ["--index", "作成後に索引も更新する", false],
    ],
    epilog: "共通オプション（サブコマンドの前に指定）:\n  --root DIR     プロジェクトルート\n  --config FILE  設定ファイルのパス\n\n例: okf new doc --layer shared --type \"Reference\" --title \"Guide\" --code-globs \"src/**\"",
    kinds: [],
  },
  "new": {
    purpose: "雛形を生成する",
    options: [
      ["-h, --help", "show this help message and exit", false],
    ],
    epilog: "共通オプション（サブコマンドの前に指定）:\n  --root DIR     プロジェクトルート\n  --config FILE  設定ファイルのパス\n\n例: okf new doc --help / okf new backlog --help",
    kinds: ["backlog", "doc"],
  },
  "backlog": {
    purpose: "Backlog Item を操作する",
    options: [["-h, --help", "show this help message and exit", false]],
    epilog: "共通オプション（サブコマンドの前に指定）:\n  --root DIR     プロジェクトルート\n  --config FILE  設定ファイルのパス\n\n例: okf backlog set --help / okf backlog migrate --help",
    kinds: ["set", "migrate"],
  },
  "backlog set": {
    purpose: "Backlog Item の進捗とメタデータを更新する",
    options: [
      ["-h, --help", "show this help message and exit", false],
      ["--state STATE", "設定済みの進捗状態", false],
      ["--blocked-by ID", "依存先 ID を指定する（複数可、一覧を置換）", false],
      ["--parent ID", "親の Backlog ID を指定する", false],
      ["--label LABEL", "ラベルを指定する（複数可、一覧を置換）", false],
      ["--clear-blocked-by", "依存先を空にする", false],
      ["--clear-parent", "親を解除する", false],
      ["--clear-labels", "ラベルを空にする", false],
      ["--index", "状態の保存後に索引も更新する", false],
    ],
    positionals: [["ID", "設定された接頭辞を含む Backlog ID"]],
    epilog: "共通オプション（サブコマンドの前に指定）:\n  --root DIR     プロジェクトルート\n  --config FILE  設定ファイルのパス\n\n例: okf backlog set B-0001 --state done --index",
    kinds: [],
  },
  "backlog migrate": {
    purpose: "既存の表記を Backlog メタデータへ移行する",
    options: [
      ["-h, --help", "show this help message and exit", false],
      ["--write", "移行候補を保存する（既定はプレビュー）", false],
    ],
    positionals: [["ID", "設定された接頭辞を含む Backlog ID"]],
    epilog: "共通オプション（サブコマンドの前に指定）:\n  --root DIR     プロジェクトルート\n  --config FILE  設定ファイルのパス\n\n例: okf backlog migrate B-0001",
    kinds: [],
  },
  "status": {
    purpose: "backlog の集計",
    options: [
      ["-h, --help", "show this help message and exit", false],
      ["--ready", "着手可能な Backlog Item を一覧する", false],
      ["--format {text,json}", "出力形式: text / json（既定: text）", false],
    ],
    epilog: "共通オプション（サブコマンドの前に指定）:\n  --root DIR     プロジェクトルート\n  --config FILE  設定ファイルのパス\n\n例: okf status --format json / okf status --ready\nGit のローカル設定 okf.backlogWorkspace で、モノレポ外の既存 Backlog を利用できます。",
    kinds: [],
  },
  "render": {
    purpose: "Bundle の Markdown を閲覧用 HTML に変換する",
    options: [
      ["-h, --help", "show this help message and exit", false],
      ["--output OUTPUT", "出力先（既定: _site。旧配置は bundle_root を指定（例: docs））", false],
      ["--open", "生成後にトップページをブラウザで開く（check / hook 時は無効）", false],
      ["--check", "書き込まず、全ページを生成できるか検証する", false],
      ["--hook", "Stop hook 用。成功時は空の JSON だけを返す", false],
      ["--cleanup-from OLD", "Move verified old renderer artifacts to backups; --check prints the plan", false],
    ],
    epilog: "共通オプション（サブコマンドの前に指定）:\n  --root DIR     プロジェクトルート\n  --config FILE  設定ファイルのパス\n\n例: okf render --check",
    kinds: [],
  },
  "sync": {
    purpose: "index → log → lint → stale を一括実行する",
    options: [
      ["-h, --help", "show this help message and exit", false],
      ["--gate", "hook 専用。error の初回は exit 2、同じ error の2回目は exit 0", false],
      ["--session-id SESSION_ID", "gate のセッション識別子（既定: 環境変数 / stdin JSON）", false],
    ],
    epilog: "共通オプション（サブコマンドの前に指定）:\n  --root DIR     プロジェクトルート\n  --config FILE  設定ファイルのパス\n\n例: okf sync",
    kinds: [],
  },
  "doctor": {
    purpose: "導入状態を読み取り専用で診断する",
    options: [["-h, --help", "show this help message and exit", false]],
    epilog: "共通オプション（サブコマンドの前に指定）:\n  --root DIR     プロジェクトルート\n  --config FILE  設定ファイルのパス\n\n例: okf doctor",
    kinds: [],
  },
  "upgrade": {
    purpose: "インストール済み版の scaffold と比較する",
    options: [
      ["-h, --help", "show this help message and exit", false],
      ["--check", "差分を表示する（書き込みなし）", true],
      ["--agent AGENTS", "hook の対象（claude,codex,copilot / all / none。既定: none）", false],
      ["--runner COMMAND", "生成する案内で使う CLI の起動表記（既定: okf）", false],
    ],
    epilog: "共通オプション（サブコマンドの前に指定）:\n  --root DIR     プロジェクトルート\n  --config FILE  設定ファイルのパス\n\n例: okf upgrade --check",
    kinds: [],
  },
  "": {
    purpose: "日常操作: init で導入 → check で読み取り点検 → 本文を直して sync で目次・履歴を更新",
    options: [
      ["-h, --help", "show this help message and exit", false],
      ["--config CONFIG", "設定ファイルのパス（既定: プロジェクトルートの okf.yml）", false],
      ["--root ROOT", "プロジェクトルート（既定: okf.yml を持つ最も近い祖先 / git トップ）", false],
      ["--version", "実行中の版を表示する", false],
    ],
    epilog: "",
    kinds: ["init", "check", "index", "log", "lint", "stale", "affected", "mark-synced", "new", "doctor", "upgrade", "backlog", "status", "render", "sync"],
  },
};
function commandHelp(args) {
  const name = args.command in commands ? [args.command, args.kind].filter(Boolean).join(" ") : "";
  const page = helpPages[name];
  const positionals = page.positionals?.map(([arg]) => ` ${arg}`).join("") ?? "";
  let text = `usage: okf${name ? " " + name : " [--root DIR] [--config FILE] <command>"} [options]${positionals}\n\n${page.purpose}\n`;
  if (page.kinds.length) {
    text += "\ncommands:\n" + page.kinds.map(kind => {
      const key = [name, kind].filter(Boolean).join(" ");
      return `  ${kind.padEnd(12)} ${helpPages[key].purpose}`;
    }).join("\n") + "\n";
  }
  if (page.positionals)
    text += "\npositional arguments:\n" + page.positionals.map(([arg, description]) =>
      `  ${arg.padEnd(30)} ${description}`,
    ).join("\n") + "\n";
  text += "\noptions:\n" + page.options.map(([flag, description, required]) =>
    `  ${flag.padEnd(30)} ${description}${required ? "（必須）" : ""}`
  ).join("\n");
  if (page.epilog) text += "\n\n" + page.epilog;
  return text;
}
const camel = (s) => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
function parse(argv) {
  const args = {},
    rest = [...argv];
  // Consume the package-manager delimiter only at the command's option boundary.
  let commandAt = 0;
  while (/^--(?:root|config)(?:=|$)/.test(rest[commandAt] ?? ""))
    commandAt += rest[commandAt].includes("=") ? 1 : 2;
  const kindAt = commandAt + 1;
  const backlogSet = rest[commandAt] === "backlog" && Object.hasOwn(backlogCommands, rest[kindAt]);
  const nested = backlogSet || (rest[commandAt] === "new" && ["doc", "backlog"].includes(rest[kindAt]));
  const boundary = nested ? kindAt + 1 : kindAt;
  if (Object.hasOwn(commands, rest[commandAt]) && rest[boundary] === "--" &&
      rest[boundary + 1] !== "--" && (backlogSet ? rest[boundary + 1] : rest[boundary + 1]?.startsWith("-")))
    rest.splice(boundary, 1);
  // Root/config work before or after the subcommand, including `new doc`.
  for (let i = 0; i < rest.length; i++)
    for (const key of ["root", "config"])
      if (rest[i] === `--${key}` || rest[i]?.startsWith(`--${key}=`)) {
        const eq = rest[i].indexOf("=");
        const value = eq < 0 ? rest[i + 1] : rest[i].slice(eq + 1);
        if (!value || value.startsWith("--") || (eq < 0 && value === "-h"))
          throw new OkfError(`--${key} に値が必要です`);
        args[key] = value;
        rest.splice(i, eq < 0 ? 2 : 1);
        i--;
      }
  args.command = rest.shift();
  if (args.command === "--version" && !rest.length)
    return { version: true };
  if (!args.command || ["--help", "-h"].includes(args.command))
    return { ...args, help: true };
  if (!Object.hasOwn(commands, args.command))
    throw new OkfError(`未知のコマンド: ${args.command}`);
  if (args.command === "mark-synced") {
    const optionsEnded = rest[0] === "--";
    const positionals = optionsEnded ? rest.slice(1) : rest;
    if (!optionsEnded && positionals.some((arg) => arg === "--help" || arg === "-h"))
      return { ...args, help: true };
    if (positionals.length !== 2 || (!optionsEnded && positionals.some((arg) => arg.startsWith("-"))))
      throw new OkfError("mark-synced には SOURCE と SHA を指定してください");
    [args.source, args.sha] = positionals;
    return args;
  }
  if (args.command === "new") {
    if (["--help", "-h"].includes(rest[0])) return { ...args, help: true };
    args.kind = rest.shift();
    if (!["doc", "backlog"].includes(args.kind))
      throw new OkfError("new doc / new backlog を指定してください");
  }
  if (args.command === "backlog") {
    if (["--help", "-h"].includes(rest[0])) return { ...args, help: true };
    args.kind = rest.shift();
    if (!Object.hasOwn(backlogCommands, args.kind))
      throw new OkfError("backlog set / backlog migrate を指定してください");
  }
  const spec = new Map(
    (args.command === "backlog" ? backlogCommands[args.kind] : commands[args.command])
      .split(" ")
      .filter(Boolean)
      .map((s) => [s.replace(/[!*+]$/, ""), s.at(-1)]),
  );
  for (let i = 0; i < rest.length; i++) {
    if (["--help", "-h"].includes(rest[i])) return { ...args, help: true };
    const match = rest[i].match(/^--([^=]+)(?:=(.*))?$/),
      key = match?.[1],
      mode = spec.get(key);
    if (!mode) {
      if (args.command !== "backlog" || args.id !== undefined || rest[i].startsWith("-"))
        throw new OkfError(`不明な引数: ${rest[i]}`);
      args.id = rest[i];
      continue;
    }
    if (mode === "!") {
      if (match[2] !== undefined)
        throw new OkfError(`--${key} に値は指定できません`);
      args[camel(key)] = true;
      continue;
    }
    const values = match[2] !== undefined ? [match[2]] : [];
    if (!values.length) {
      while (i + 1 < rest.length && !rest[i + 1].startsWith("--") && rest[i + 1] !== "-h") {
        values.push(rest[++i]);
        if (mode !== "+") break;
      }
    }
    if (!values.length) throw new OkfError(`--${key} に値が必要です`);
    args[camel(key)] =
      mode === "*"
        ? [...(args[camel(key)] || []), ...values]
        : mode === "+"
          ? values
          : values[0];
  }
  if (args.command === "affected" && args.json && args.format !== undefined)
    throw new OkfError("--format と --json は併用できません");
  args.format ??= "text";
  if (args.command === "lint" && args.format === "json" && args.writeBaseline !== undefined)
    throw new OkfError("--format json と --write-baseline は併用できません");
  if (args.baseline !== undefined && args.writeBaseline !== undefined)
    throw new OkfError("--baseline と --write-baseline は同時に指定できません");
  if (!["text", "json"].includes(args.format))
    throw new OkfError("--format は text / json で指定してください");
  if (args.command === "new") {
    if (!["doc", "backlog"].includes(args.kind))
      throw new OkfError("new doc / new backlog を指定してください");
    if (!args.title || (args.kind === "doc" && (!args.layer || !args.type)))
      throw new OkfError(
        "new には --title（doc では --layer と --type も）が必要です",
      );
    args.layer ??= "shared";
    args.priority ??= "medium";
    args.effort ??= "M";
  }
  if (args.command === "backlog" && !args.id)
    throw new OkfError("backlog コマンドには ID が必要です");
  if (args.command === "upgrade" && !args.check)
    throw new OkfError("upgrade には --check を指定してください");
  return args;
}
async function sessionId(args) {
  const explicit =
    args.sessionId ||
    process.env.CLAUDE_SESSION_ID ||
    process.env.OKF_SESSION_ID;
  if (explicit) return explicit;
  if (process.stdin.isTTY) return null;
  return new Promise((resolve) => {
    const chunks = [];
    let size = 0,
      ended = false;
    const done = () => {
      if (ended) return;
      ended = true;
      clearTimeout(timer);
      process.stdin.pause();
      process.stdin.off("data", data);
      process.stdin.off("end", done);
      process.stdin.off("error", done);
      try {
        resolve(
          JSON.parse(Buffer.concat(chunks).toString("utf8")).session_id || null,
        );
      } catch {
        resolve(null);
      }
    };
    const data = (chunk) => {
      size += chunk.length;
      if (size > 1048576) {
        chunks.length = 0;
        done();
      } else chunks.push(chunk);
    };
    const timer = setTimeout(done, 2000);
    process.stdin.on("data", data);
    process.stdin.once("end", done);
    process.stdin.once("error", done);
    process.stdin.resume();
  });
}
function bump(root, session, fingerprint) {
  const [rc, out] = git(root, "rev-parse", "--git-path", "okf-gate", "--show-prefix");
  const [directory, ...rest] = out.replace(/\r?\n$/, "").split(/\r?\n/);
  const prefix = rest.join("\n");
  const dir =
    rc === 0 && directory
      ? path.resolve(root, directory, prefix ? createHash("sha256").update(prefix).digest("hex") : "")
      : path.join(os.tmpdir(), "okf-gate");
  const key =
      String(session || "")
        .replace(/[^A-Za-z0-9_.-]/g, "_")
        .slice(0, 80) || "_nosession",
    file = path.join(dir, key + ".json");
  if (!fingerprint) {
    if (fs.existsSync(file)) fs.unlinkSync(file);
    return 0;
  }
  let prev = {};
  try {
    prev = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {}
  const same =
    prev?.fingerprint === fingerprint &&
    (session || Date.now() - fs.statSync(file).mtimeMs <= 600000);
  const count = same && Number.isInteger(prev.count) ? prev.count + 1 : 1;
  write(
    file,
    JSON.stringify({ session_id: session, fingerprint, count, at: now() }),
  );
  return count;
}
async function cmdSync(b, args) {
  const session = args.gate ? await sessionId(args) : null,
    dirty = () => {
      const [rc, out] = git(b.repo, "status", "--porcelain", "--", ".");
      return rc !== 0 || !!out.trim();
    };
  if (args.gate && !dirty()) return 0;
  console.log("== index ==");
  const indexRc = cmdIndex(b, { write: true });
  console.log("\n== log ==");
  try {
    cmdLog(b, { write: true });
  } catch (e) {
    console.error(`[okf log] スキップしました: ${e.message}`);
  }
  if (dirty())
    console.error(
      "[okf log] 未コミットの変更があります。今回の作業分はコミット後に `okf log --write` を実行してください。",
    );
  console.log("\n== lint ==");
  const reported = new Set();
  const missingGlobKey = ({ path, [missingLocalGlob]: pattern }) =>
    pattern === undefined ? undefined : JSON.stringify([path, pattern]);
  const findings = runLint(b, { project: true }).filter((finding) => {
    const key = missingGlobKey(finding);
    if (key === undefined) return true;
    if (reported.has(key)) return false;
    reported.add(key);
    return true;
  });
  const errors = findings.filter((f) => f.level === "error");
  findings.forEach((f) => console.log(findingText({ ...f, line: f[syncFindingLine] ?? f.line })));
  console.log(
    `lint: error ${errors.length} 件 / warn ${findings.length - errors.length} 件`,
  );
  console.log("\n== stale ==");
  const stale = runStale(b);
  const remaining = stale.filter((result) => !reported.has(missingGlobKey(result)));
  if (!remaining.length && stale.length)
    console.log("一致するファイルがない code_globs は lint 欄で報告済みです。");
  else if (!stale.length) console.log("陳腐化の兆候はありません。");
  remaining.forEach((r) =>
    console.log(`${r.path} ${r.level} ${r.kind} ${r.message}`),
  );
  if (!args.gate) return errors.length || indexRc ? 1 : 0;
  const fingerprint = errors.length
    ? createHash("sha256")
        .update(errors.map(findingText).sort().join("\n"))
        .digest("hex")
        .slice(0, 32)
    : null;
  const count = bump(b.repo, session, fingerprint);
  if (!errors.length) return indexRc ? 2 : 0;
  if (count >= 2) {
    console.error(
      `[okf gate] lint error が ${errors.length} 件残っていますが、同じ内容で 2 回目の差し戻しになるため警告のみとします。`,
    );
    return 0;
  }
  console.error(
    "[okf gate] ドキュメントの規約違反があります。次を修正してから終了してください。\n" +
      errors.map(findingText).join("\n"),
  );
  return 2;
}

function explicitRoot(value) {
  if (value === "~" || value.startsWith("~/") || (path.sep === "\\" && value.startsWith("~\\")))
    value = os.homedir() + value.slice(1);
  const anchor = path.parse(value).root;
  let current = path.resolve(anchor || ".");
  for (const part of value.slice(anchor.length).split(path.sep === "/" ? /\// : /[\\/]/)) {
    if (part === "..") {
      // Check before path.join collapses a link followed by a parent step.
      const physicalParent = path.dirname(fs.realpathSync.native(current));
      if (physicalParent !== fs.realpathSync.native(path.dirname(current)))
        throw new OkfError("--root のリンクを経由する親参照は使えません");
    }
    current = path.join(current, part);
  }
  return fs.existsSync(current) ? fs.realpathSync.native(current) : current;
}

export async function main(argv = process.argv.slice(2)) {
  if (!hasSupportedNode) return reportUnsupportedNode();
  let args;
  try {
    args = parse(argv);
  } catch (e) {
    console.error(`エラー: ${e.message}`);
    return argv.includes("--hook") ? 1 : 2;
  }
  if (args.help) {
    console.log(commandHelp(args));
    return 0;
  }
  if (args.version) {
    console.log("okf-devkit " + packageVersion());
    return 0;
  }
  try {
    const root = args.root
      ? explicitRoot(args.root)
      : args.config
        ? path.dirname(path.resolve(args.config))
        : projectRoot();
    if (!fs.existsSync(root) || !fs.statSync(root).isDirectory())
      throw new OkfError(`--root がディレクトリではありません: ${root}`);
    if (args.command === "init") return cmdInit(root, args);
    const config = args.config ? path.resolve(args.config) : undefined;
    if (args.command === "doctor") return cmdDoctor(root, config);
    const workspace = localBacklog(args.root ? root : process.cwd(), args);
    if (workspace) console.error("外部 Backlog を使用中 (okf.backlogWorkspace)");
    const b = workspace ?? new Bundle(root, config, {
      strictUtf8: ["lint", "check"].includes(args.command) && args.format === "json",
      validateCheckConfig: args.command === "check" && args.format === "json",
    });
    return await {
      check: cmdCheck,
      index: cmdIndex,
      log: cmdLog,
      lint: cmdLint,
      stale: cmdStale,
      affected: cmdAffected,
      "mark-synced": cmdMarkSynced,
      new: cmdNew,
      backlog: cmdBacklog,
      upgrade: cmdUpgrade,
      status: cmdStatus,
      render: cmdRender,
      sync: cmdSync,
    }[args.command](b, args);
  } catch (e) {
    if (args.command === "check" && args.format === "json") {
      console.log(JSON.stringify(checkUnavailable()));
      return 1;
    }
    if (args.command === "lint" && args.format === "json") {
      console.log(JSON.stringify(lintUnavailable()));
      return 1;
    }
    if (args.command === "affected" && args.format === "json") {
      console.log(JSON.stringify(asV1(args, {}, {failure:"configuration"})));
      return 1;
    }
    console.error(`エラー: ${e.message}`);
    if (args.command === "affected" && args.json)
      console.log(JSON.stringify({comparison:{comparable:false, reason:"configuration"}, documents:[], uncovered:[]}));
    return args.command === "sync" && args.gate ? 2 : 1;
  }
}
if (
  process.argv[1] &&
  fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)
)
  process.exitCode = await main();
