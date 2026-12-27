---
type: How-To
title: エージェント終了時の共通HTML生成
description: Claude、Copilot、Codexでリポジトリ共通のHTML生成を呼ぶ設定と検証範囲。
tags: [agents, hooks, render]
status: stable
layer: shared
generated:
  by: process:codex
  at: "2026-12-27T01:34:25Z"
code_globs:
  - src/okf_devkit/commands/init.py
  - src/okf_devkit/scaffold/agent-hooks/*
  - src/okf_devkit/scaffold/hooks/*
  - src/node/scaffold.mjs
  - .okf/hooks/*
  - .claude/settings.json
  - .github/hooks/*.json
  - .github/copilot-instructions.md
  - .codex/hooks.json
  - tests/test_repo_hooks.py
related:
  - /cli/node-runtime.md
  - /render/index.md
---

# エージェント終了時の共通HTML生成

`okf init --agent codex` などで登録先を選ぶと、エージェントの作業終了時に `_site/` を生成する設定をプロジェクトへ用意する。Claude専用の生成処理ではなく、同じ `render --hook` を各ツールから呼ぶ。利用者のグローバル設定は変更しない。

## 初回導入と既存設定

init は `.okf/hooks/render_hook.sh` / `.ps1` を配置する。対応版では `--agent claude,codex` や `--agent none` で対象を選べる。既定は登録なし。従来の全製品登録は `--agent all`。選択したエージェント向けに終了イベント用の `.okf/hooks/agent_stop.sh` / `.ps1` と、未作成の設定ファイルを追加する。設定の読み込み・信頼や再起動は各製品の手順に従う。

| エージェント | プロジェクト設定 | イベント |
| --- | --- | --- |
| Claude Code | `.claude/settings.json` | `Stop`（初期化時の OS に応じて Bash または PowerShell） |
| Codex | `.codex/hooks.json` | `Stop`（Windows は PowerShell） |
| Copilot | `.github/hooks/okf-render.json` | `agentStop` |

既存の設定ファイルは `init --force` でも上書き・自動マージしない。既存の登録を更新するときは [更新と復旧の手順](/agents/upgrade-existing-okf.md#v030-導入済みの終了-hook-を更新する) に従う。

### Git ルートより下で使う

この修正を含む版では、Git の作業ツリー内でプロジェクトごとに初期化する。たとえば `app/` に移動してから次を実行する。初回はまだ `okf.yml` がないので `--root .` で作成先を明示する。

```sh
okf --root . init --agent claude --layer 'app=src/**'
okf index --write
okf upgrade --check --agent claude
```

- 起動コマンドは初期化時に Git ルートからの相対位置を記録する。パスの UTF-8 バイトを sh では printf 用の8進表現、PowerShell では Base64 にする。絶対パスやイベント入力を設定に埋め込まない。共有雛形の JSON には置換前の変数があるので、そのまま登録しない。
- 実行時はカレントディレクトリが属する worktree でその位置のアダプターを呼ぶ。Git ルートや子ディレクトリから起動しても、対象は `app/okf.yml` で、出力は `app/_site/`。親や隣の設定へは切り替えない。設定のコピー先が別のプロジェクトならコマンドを作り直す。プロジェクトの改名や移動後も同様。
- エージェントがサブディレクトリの設定を自動で発見するかは製品や信頼設定による。読み込み先を確認し、必要なら生成した **対象プロジェクトのイベント要素だけ** を、実際に使う設定の同じイベント配列へ手動で統合する。複数プロジェクトの要素を共通の配列に入れると、それぞれが実行される。
- Git 内の位置が取得できない場合は警告して新規登録を省く。Git を用意してから対象ディレクトリで同じ `init` を `--force` なしで再実行する。サブディレクトリで既存ラッパーと雛形に差分がある場合は新規登録を保留し、手動で差分を確認する。
- Git ルートを含むプロジェクトのパスに改行（CR・LF）があると、`init` は警告して新しい登録を省く。`.okf` または `.okf/hooks` がシンボリックリンクやジャンクションなら、リンク先がプロジェクト内でも `init` は書き込み前に中止する。`--force` でも同じ。いずれも `doctor` で警告する。
- この配置で修正版のコマンドを起動すると警告と `{}` を返し、厳格なラッパーの手動実行は終了値 1 で止まる。以前のコマンドは別のプロジェクトに書き込むおそれがある。登録を停止し、改行を含まない場所と通常のディレクトリを用意してから [設定とラッパーを更新する](/agents/upgrade-existing-okf.md)。

### POSIX 上で PowerShell を使う場合

Linux などでは `outer\inner` という名前のディレクトリと、`outer/inner` という二階層のディレクトリが共存できる。PowerShell は前者を後者と解釈する場合がある。`init` と `doctor` はプロジェクトのパスにバックスラッシュが含まれると警告する。sh 用の設定もあるため登録は維持するが、修正版の PowerShell コマンドはこの配置で HTML を生成しない。Windows の通常の区切りは使える。

修正版はプロセスの作業ディレクトリを Git の出力や PowerShell の現在位置と照合する。Git ルート末尾の CR が消える場合や、現在位置が一致しない場合も中止する。確認時は対象のディレクトリから新しい `pwsh` プロセスを起動する。

手動の `-File` 指定でも、PowerShell がスクリプトを読み込む前にパスを変換し得る。バックスラッシュがある場合は旧版や隣のスクリプトを起動しないよう、先に登録を止めて配置を変更する。修正版の両 ps1 は起動引数にもバックスラッシュがあれば処理を止める。

initは `.github/hooks/` の別ファイルや、他エージェントの設定内容を解釈・削除しない。同じ処理の登録が既にある場合や、エージェントが複数形式の設定を読み込む場合は重複して実行され得る。CopilotはClaude互換設定も読む場合があり、Codex互換設定を含む他の読み込み形式も利用する製品版の対応を確認する。必要に応じて使わない登録を手動で外す。

`.gitignore` がない場合は `/_site/` と `/.okf/render-backups/` の除外を生成する。ルートに `package.json` と `node_modules/` が揃う場合は `/node_modules/` も指定する。既存の `.gitignore` は `--force` でも保持する。hook の利用前に `git check-ignore _site/index.html` などで確認する。

### 既存の登録を確認する

v0.2.0 で引数なしの初期化を行った場合は `upgrade --check --agent all` で各設定とアダプターを比較する。新しい既定の `none` で比較すると登録先を点検できない。実際に登録済みの設定は `doctor` でも確認できるが、製品側の信頼やイベントの発火までは検査しない。雛形を全展開する `--templates` は登録先を変えない。

## 共通処理と終了イベント用アダプター

手動実行は対象の `okf.yml` があるディレクトリで以下を使う。成功時は標準出力 `{}` と終了値0、失敗時は非0と診断を返す。hookが使えない環境でも、この終了値をそのまま確認する。

```sh
sh .okf/hooks/render_hook.sh
```

対象の `.okf/hooks` 内で手動実行するときは `sh ./render_hook.sh` または `sh render_hook.sh` を使う。ファイル名だけを指定する場合は、そのディレクトリにある実ファイルを使う。別のディレクトリにコピーしたスクリプトやリンク経由の起動は避ける。起動前に作業ディレクトリのリンクが解決されると元のパスを判別できないため、自動化では対象プロジェクトから `sh .okf/hooks/render_hook.sh` を実行する。

Windows の Git Bash ではプロジェクトから起動する例のように `/` を使う。Python などから `sh` の引数として `C:\work\app\.okf\hooks\render_hook.sh` や `.okf\hooks\render_hook.sh` を直接渡す場合も、修正版はスクリプトのあるプロジェクトを処理する。空白や記号が含まれる場合もパス全体を1引数にし、シェルのコマンド文字列に埋め込まない。Git Bash では `tr` と `cygpath` をシェルの標準検索パスから呼び、対象と主 worktree のパスを Windows 形式で CLI に渡す。変換に失敗したら HTML を生成せずに終了する。Linux の sh ではバックスラッシュをファイル名の一部として保持する。

```powershell
powershell -NoProfile -File .okf/hooks/render_hook.ps1
```

`.okf/hooks/agent_stop.sh` / `.ps1` は終了イベント向けのadvisoryアダプターで、同じ厳格なラッパーを呼ぶ。子コマンドの標準出力を抑え、成功・失敗とも `{}` と終了値0を返す。失敗の診断は標準エラーへ残す。終了値2、`decision: block`、継続要求を返さず、入力JSONや会話本文を実行・表示・保存しない。生成の成功をテストの成功として扱わない。

生成した設定のコマンドはGitルートの取得やadapterの起動に失敗した場合も診断と `{}` を返し、終了値0にする。ただしエージェントがシェル自体を起動できない場合は、そのコマンドは実行されない。

各登録には30秒（Claude）または60秒（Copilot/Codex）の上限がある。ツール側のtimeout、起動不能、セッション終了などではアダプター自体が完了できない場合がある。hookの常時成功や診断のUI表示までは保証しない。生成はローカル処理のみで、モデル呼出し、公開、`--cleanup-from` による出力先移行・旧出力退避は行わない。通常renderの対象出力内では、所有する古い生成HTMLの削除が従来どおり行われる。

## ツールごとの対応範囲

2026-10-04に下記の公式資料を確認した。設定・シェル起動・実コマンドはローカルで検証するが、認証操作や有料モデルのターンを開始して実終了イベントを発火する検証は行っていない。

| ツール・環境 | リポジトリ設定 | 利用条件・未検証範囲 |
| --- | --- | --- |
| Claude Code CLI | `.claude/settings.json` の `Stop` | Windows の新規生成は `shell: powershell`、macOS/Linux は `shell: bash`。既存設定は保持する。異なる OS で同じ設定を共有する場合は利用先のシェルに合わせる。実 Stop イベント未検証。 |
| GitHub Copilot CLI | `.github/hooks/okf-render.json` のversion 1 `agentStop` | 起動時に設定を読み込む。bash / PowerShellを環境に合わせて使用。実agentStop未検証。ローカルCLI 1.0.25のversion表示のみ確認。 |
| Copilot cloud agent | 同じ `.github/hooks/okf-render.json` | 対象ブランチにファイルが存在し、Linuxでbash/Git/生成runtimeが利用できること。PowerShell設定は無視される。実クラウドjob未検証。 |
| VS Code Copilot Local | 同じCopilot互換ファイル | PreviewのLocal実装が互換形式をマッピングする。信頼済みworkspaceと `chat.useHooks` が前提。二重のnative設定は追加しない。実Localイベント未検証。 |
| VS Code Agent Host | provider固有設定による | Localの設定・payload・`chat.useHooks` をそのまま同一視しない。ここでは接続・登録・実イベント未検証。共通コマンドを手動で使う。 |
| Codex CLI | `.codex/hooks.json` の `Stop` | プロジェクト設定の信頼と `/hooks` によるhook hashの確認が必要。変更後は再確認する。CLI 0.159.0のversion表示とWindows/POSIXコマンド起動を確認、実Stop未検証。 |
| Codex IDE | 同じruntimeの対応・信頼状態による | repo設定の読み込みとhook信頼を環境で確認する。実IDEイベント未検証。 |
| Codex cloud | repo設定の自動発見・信頼は未確認 | 自動Stop hookの動作を保証しない。共通コマンドまたは作業指示による手動実行を使う。 |

Codexの起動cwdはセッションのcwdなので、登録コマンドはGitルートを解決する。Windows用 `commandWindows` はPowerShellを明示して起動し、空白を含むリポジトリの子ディレクトリからも確認している。信頼を迂回するフラグやExecutionPolicy Bypassは使わない。プロジェクト設定では無視される `notify` をrepoに追加せず、ユーザー設定へも書き込まない。

okf-devkit 本体の `.claude/settings.json` では、開発用プラグインの有効・無効を指定していない。Claude Code の `Stop` 登録はそのまま残り、HTML 生成にプラグインは不要。

Copilotは互換設定の `.claude/settings.json` も追加で読み込む。そのためこのリポジトリでは、Claude用StopとCopilot用agentStopが同じ終了で両方動き、HTML生成が二度走る可能性がある。既存のClaude機能を自動で外さず、両方をadvisoryにする。連続生成でもMarkdown正本は変わらず、`--cleanup-from` による出力先移行・旧出力退避やモデル継続は起きない。生成物の再書込みと実行時間は発生し、二つのtimeout上限もそれぞれ適用される。イベントpayloadからツールを推測して重複を抑制しない。

## runtimeと手動フォールバック

okf-devkit 本体では [本体の自己利用](/cli/node-runtime.md#本体の自己利用) に従い、対象 worktree の Node 版だけを使う。Node.js や依存がない場合、実装・描画資産のリンクがある場合、ソースに近い場所に同名の直接依存がある場合は、厳格なラッパーが診断して描画前に終了値1を返す。終了イベントのアダプターはその場合も0を返すため、終了値だけで生成成功を判断しない。

配布版を導入したプロジェクトでは、厳格なラッパーはローカルnpmパッケージ、primary worktreeの依存、Python環境、開発checkoutを探索する。詳しい順序は [Node/Python実行経路](/cli/node-runtime.md) を参照する。クラウドではこのWindows PCのvenvやprimary worktreeを前提にせず、その環境にNode.jsとcheckoutの依存を準備するか、Pythonへ `okf-devkit` をインストールしてPATHから利用可能にする。hook内でインストールや認証は行わない。

hookが未対応・無効・未信頼なら、作業終了前に上の手動コマンドを実行する。`.github/copilot-instructions.md` も同じ手順とAGENTSの検証規約を参照する。失敗時は実際の終了値と診断を記録し、生成されたHTMLだけで完了を判断しない。

## 公式資料

- [Copilot hooks reference](https://docs.github.com/en/copilot/reference/hooks-reference): completion event、互換sources、cloudのshell制約。
- [Copilot CLIでhookを使う](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/use-hooks): リポジトリ内の設定と起動時読込み。
- [VS Code hooks](https://code.visualstudio.com/docs/agent-customization/hooks) と [Local hooks reference](https://code.visualstudio.com/docs/agents/reference/hooks-reference): Preview、互換形式、workspaceの信頼、LocalとAgent Hostの違い。
- [Codex hooks](https://developers.openai.com/codex/hooks): repo設定、Stop、OS別コマンド、hookの信頼。
- [Claude Code hooks reference](https://code.claude.com/docs/en/hooks): command hook のシェル指定。
- [Codex advanced configuration](https://developers.openai.com/codex/config-advanced) と [configuration reference](https://developers.openai.com/codex/config-reference): notifyの形式とproject設定での制限。
