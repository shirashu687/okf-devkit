---
type: How-To
title: Node.js版をPythonなしで使う
description: Node.js版CLIの導入・対応機能・hook更新・互換性の検証方法を説明する。
tags: [cli, node, distribution]
status: stable
layer: cli
generated:
  by: process:codex
  at: "2026-12-30T01:55:28Z"
code_globs:
  - src/okf_devkit/scaffold/AGENTS.md.tmpl
  - src/node/*.mjs
  - package.json
  - package-lock.json
  - tests/node/*.mjs
  - src/okf_devkit/scaffold/hooks/*
related:
  - /agents/install-okf.md
  - /agents/upgrade-existing-okf.md
  - /cli/commands.md
  - /project/decisions/0001-node-runtime.md
---

# Node.js版をPythonなしで使う

## 導入

v0.2.0 以降は Node.js 24 以上と npm を使う。Node.js 22 で CLI を起動すると、検出した版と移行先を標準エラー出力に表示し、終了コード 1 を返す。v0.1.0 の固定版は Node.js 22 で引き続き使える。履歴を読む機能と hook には Git も必要。Node.js 版のインストールと実行に Python は不要。GitHub Release の tgz または Git SHA を固定して導入できる。[導入ガイド](/agents/install-okf.md)

```powershell
# okf-devkit のチェックアウトで実行
npm ci
node node/cli.mjs --help
node node/cli.mjs --root "C:/path/to/project" init --layer "app=src/**"
node node/cli.mjs --root "C:/path/to/project" index --write
node node/cli.mjs --root "C:/path/to/project" lint
```

チェックアウトした版を別のリポジトリで使う場合は、`npm pack --ignore-scripts` で tgz を作る。導入先で `npm install --save-dev --save-exact --ignore-scripts <tgzのパス>` を実行し、`node node_modules/okf-devkit/node/cli.mjs --help` で導入先の CLI を確認する。POSIX 環境では例のパスを実際の配置に合わせる。

## 本体の自己利用

okf-devkit 自身の文書には、作業中の checkout のコードを使う。公開版と開発中の版でバージョン番号が同じこともある。各 worktree のルートで対象の SHA と未コミット変更を確認し、初回と依存変更時にロックファイルに従って依存を用意する。既存の `scripts.okf` は変更せず、本体自身を npm 依存に追加しない。

```sh
git rev-parse HEAD
git status --short
npm ci --ignore-scripts
npm run okf -- --root . doctor
node node/cli.mjs --root . render --check
```

Python 版の検証にはこの checkout 専用の `.venv` を使う。初回だけ作成し、依存や導入設定が変わったら editable 導入をやり直す。Windows では `.venv/bin/python` を `.venv/Scripts/python.exe` に読み替える。

```sh
python -m venv .venv
.venv/bin/python -m pip install -e .
.venv/bin/python -m okf_devkit.cli --root . doctor
.venv/bin/python -m okf_devkit.cli --root . render --check
```

両方の `doctor` の「CLI 実体」が、このルートの `node/cli.mjs` と `src/okf_devkit/cli.py` を指すことを確認する。異なる場合は作業場所や仮想環境を見直す。上の `render --check` を `lint`、`index --check` に替えて検査し、HTML の更新には `render` を使う。本体の文書は OKF 0.2 のまま利用できる。

本体の終了 hook は同じ worktree の Node.js 24 以上と npm 依存を必要とする。厳格な `.okf/hooks/render_hook.sh` と `.ps1` は `checkout.cjs` で入口、`src/node/*.mjs`、描画資産、ロックにある依存の配置を検査し、対象の `node/cli.mjs` に `--root` を渡す。ほかの導入版、主 worktree、Python への切り替えや自動取得は行わない。

依存不足なら対象のルートで `npm ci --ignore-scripts` を実行する。これではソースや資産のリンク、`src/node/node_modules` や `src/node_modules` に残った同名の直接依存は解消されない。診断に示されたパスの用途や変更内容を確認し、必要なものを退避してから本体の配置に戻す。

`node node/cli.mjs --root . upgrade --check --agent all` で両ラッパーが「差分あり（手動確認）」となるのは意図した変更。下の導入先用コピーで上書きしない。ほかの差分は個別に確認する。生成結果の確認は [厳格なラッパーの手動実行](/agents/completion-hooks.md) で行う。

## 日常操作とhelp

対象を固定した上で `check --help` と `init --help` を確認する。v0.3.0 の `check` は変更パスの逆引きと、プロジェクト規約を含む点検をまとめて実行できる。配布用ガイドの起動表記は導入先の npm スクリプトに合わせる。

`<command> --help` でコマンドの用途、引数、実行例を確認する。新規作成の引数は `new doc --help` または `new backlog --help` で確認できる。初期化前でもヘルプを表示できる。`--root` と `--config` はサブコマンドの前に置くと Python 版でも同じ書き方を使える。[日常操作ガイド](/agents/operate-okf.md)

モノレポ外にタスクを置く場合は `status --help` に `okf.backlogWorkspace` の案内があることを確認する。Git 作業ツリーでの Backlog 操作にはローカル設定を照合するため Git が必要。Python 版と同じ [外部 Backlog の手順](/agents/operate-okf.md#ローカルのbacklog) を使える。

個人用の Backlog は共有文書の外に置く。`code_globs` の再帰走査では、同じディレクトリに戻ったときに無限再帰を防ぐ。`code_glob_exclude` は走査中のパスに対して照合するため、同じ場所を指す別名のパスも除外したい場合は、そのパスも指定する。

## 対応機能

| コマンド | 振る舞い |
| --- | --- |
| --version | 実行した CLI のバージョンを表示 |
| check | 規約・目次・HTML・鮮度を点検し、任意の変更パスから本文の確認候補を表示 |
| init | 設定、案内、Backlog 雛形と共通スクリプトを生成。`--templates` で全雛形、`--agent` で登録先、`--runner` で案内の起動表記を指定 |
| doctor | CLI の実体、設定、層、hook 登録、Git 除外、旧 HTML の候補を表示 |
| upgrade --check | 導入先のファイルを配布時の雛形と比較し、差分を表示 |
| index | relative / bundle-absolute形式、backlog集計、write / check。全索引の書き込み前に frontmatter の終端候補と本文のマーカーを検証し、YAML の原文を保持する。単独 CR を含む複数行マーカーにも対応 |
| log | Gitの第1親の履歴、層振り分け、コミットによる重複防止。外部コードソースを `--source` で選択 |
| lint | OKF の書式を検査。0.3 でプロジェクト固有の規約も検査するには `--project`、警告で失敗させるには `--strict` を指定 |
| stale | ローカルと外部コードの最終コミット日時を検査。expired / orphan / outdated / unverified / draft-stale / external-unverified、JSON出力 |
| affected | ローカル変更または `--source` で選んだ外部 Git の変更から文書と未カバーパスを出力。外部ソースは反映済み SHA または `--base` を使用。[0.3 の出典照合、従来の --json と --format json v1](/cli/commands.md#出典の再確認候補) も両版共通 |
| mark-synced | 確認した外部コミットを反映済み SHA として記録 |
| new | backlog / docの雛形、語彙検査、採番、出力先の検証 |
| backlog set | Backlog Item の進捗、依存、親、ラベルを更新し、明示指定時に索引も更新 |
| backlog migrate | 一件の既存表記をプレビューし、`--write` で移行 |
| status | Backlog の状態集計、着手可能一覧、JSON 出力 |
| render | 共有HTMLアセット、OKF 0.3 以降のルート索引の概要・確認状況による絞り込み・廃止済み文書の後継参照に関する注意、目次・関連・被リンク・Mermaid、output / check / hook / open |
| sync | index → log → lint → stale、gateの指紋による差し戻し制限 |

`new doc` の Project Overview / Architecture / Reference / How-To 型では `--code-globs "src/**"` が必須。複数のglobを指定でき、relatedは空リストで生成する。既存スクリプトにも根拠コード引数を追加する。
Node.js 版では `--root` と `--config` をサブコマンドの後にも指定できる。[コマンド仕様](/cli/commands.md)
OKF 0.3 以降で `status: [deprecated]` と書くと、Node.js 版では従来どおり廃止バッジや後継リンクが表示されることがある。配列は両 CLI とも[後継参照の注意](/render/navigation.md)の対象外となる。

`render --open` は生成先の `index.html` を既定ブラウザで開く。Windows は rundll32、macOS は open、Linux は xdg-open を使用し、起動コマンドを開始できない場合は警告として扱う。起動後の表示やコマンド終了結果までは確認しない。
`--check` / `--hook` との併用では開かない。Mermaid の file:// 制限がある場合はローカルHTTP配信を使う。
`render` は既定でプロジェクトルートの `_site/` へ生成する。`_site/` は Git の除外対象にする。Markdown と同じディレクトリに出力する場合は、`--output docs` の `docs` をバンドルルートに合わせて指定する。旧生成物は後述の整理手順で確認する。
`render --check` は書き込まず生成可否を検証する。保存済みHTMLとの一致検査ではない。
`render --output _site --cleanup-from docs --check` は旧生成物の退避計画も表示する。`--check` を外すと新出力成功後に未編集生成物だけを `.okf/render-backups/<id>/` へ退避する。手書き・編集済み・識別できない旧版出力は保持し、`--hook` との併用は拒否する。詳細は [生成済みHTMLの整理](/render/output-cleanup.md) を参照。
`render --hook` は成功時に `{}`、失敗時に1を返す。`sync --gate` は初回のlint errorで2、同じエラー集合の再検出で0を返す。
`sync` のlog入力はコミット済み履歴だけなので、今回の未コミット変更は履歴へ反映されない。

## 既存hookの更新

以下のコピーと探索順は配布版の導入先向け。本体では [本体の自己利用](#本体の自己利用) に従う。

対応版の `init` は、Node.js を探して起動するラッパーと、選んだエージェントの未作成の設定ファイルを配置する。導入済みのプロジェクトでは `doctor` と `upgrade --check` で状態を確認し、必要な差分を反映する。POSIX のパスにバックスラッシュが含まれると、PowerShell が別のディレクトリを選んだり Node.js がモジュールを読み込めなかったりする。`doctor` がこの配置や改行、hook ディレクトリのリンクを警告する場合は、以下のコピーを実行せず、先に配置を見直す。ラッパーを置き換える場合は、既存ファイルに独自の変更があるか確認してから以下の 2 ファイルをコピーする。[更新ガイド](/agents/upgrade-existing-okf.md) · [終了 hook の手順](/agents/completion-hooks.md)

```powershell
# 導入先プロジェクトで、npmパッケージをインストールした後に実行
Copy-Item node_modules/okf-devkit/src/okf_devkit/scaffold/hooks/render_hook.ps1 .okf/hooks/render_hook.ps1
Copy-Item node_modules/okf-devkit/src/okf_devkit/scaffold/hooks/render_hook.sh .okf/hooks/render_hook.sh
```

POSIXでは `cp` で同じ2ファイルをコピーする。Git ルートより下のプロジェクトは生成した設定の起動コマンドも更新する。ラッパーは自身の `.okf/hooks/` の2階層上にある `okf.yml` を確認し、すべての CLI にそのプロジェクトを `--root` で渡す。linked worktree で主 worktree の依存を使う場合も、同じ相対位置から実行環境だけを借りる。探索順はローカルnpmパッケージ、主ワークツリーのnpmパッケージ、従来のPython経路、開発チェックアウト。
開発チェックアウトは `src/okf_devkit/defaults.yml` がある場合だけ候補にする。npm依存が未導入でも既存Python環境を優先して利用できる。
hook実行時にnpmレジストリへアクセスしない。Windows PowerShell 5.1でもUTF-8 BOMなしのhookを読めるよう、ps1のソースはASCIIで記述する。

本体と導入先のどちらでも、Claude、Copilot、Codex の終了設定は advisory アダプター経由でラッパーを呼ぶ。手動の厳格なラッパーは失敗時に非0を返し、終了イベント用アダプターは標準エラーへ診断を残して0と `{}` を返す。
対応環境、信頼、二重生成の可能性、未検証の実イベントは [終了hookの手順](/agents/completion-hooks.md) を参照する。
プロジェクト内の設定だけを管理し、利用者のグローバルhook設定は変更しない。

## 検証と互換性

本体の開発時は [本体の自己利用](#本体の自己利用) の手順で依存を用意し、リポジトリルートで実行する。Windows では先頭のコマンドを `.venv/Scripts/python.exe tests/run_all.py` に読み替える。

```sh
.venv/bin/python tests/run_all.py
npm test
npm run test:compat
```

`npm test` はPythonを要求せず、PATHからPythonを外したCLI・hook実行も検証する。
`npm run test:compat` は開発時の比較用で、既存 `.venv` または環境変数 `OKF_TEST_PYTHON` で指定したPythonを要求する。
生成日時を除くscaffoldと新規文書、索引2形式、Git履歴、レポート、HTMLを共通入力で比較する。コンソールのCRLF/LFのみ比較時に正規化し、ファイル内容はそのまま比較する。

プロジェクト設定と OKF 0.2 の frontmatter は YAML 1.1 として読み、日付を文字列に正規化する。OKF 0.3 の frontmatter には YAML 1.2 の Core Schema を使う。Node.js 版では重複キーと循環エイリアスをエラーにする。
全YAML構文・全Markdown・全カスタム正規表現の同値性を保証しない。`kind_rules.pattern` はJavaScriptのRegExpで評価するため、Python専用正規表現構文は移植が必要。
Node.js版はシンボリックリンクを含む出力先が対象範囲外なら書き込みを拒否する。PowerShell単独の実装ではなく、Node.js CLIをPowerShellから実行する。

HTML の Backlog 進捗一覧は Python 版と同じ読み取り専用表示で、設定ディレクトリ・状態別件数・本文リンクを扱う。手順は [Backlog の進捗表示](/render/backlog-progress.md) を参照。

HTML の階層ナビ・元ファイル表示も Python 版と同じ構造を生成する。確認状況の選択欄がある場合、両 CLI で共有する JavaScript が履歴から復元された条件に一覧と件数を合わせる。[階層ナビの手順](/render/navigation.md) を参照。

`init` は shared 層の履歴をバンドルルートの `log.md` に作成し、生成設定の `log.paths.shared` と一致させる。層をまたぐ本文の配置先 `project/` とは分離され、`log --layer shared --write` はこの既存ファイルへ追記する。既存プロジェクトの `project/log.md` は自動移動・削除しない。

Backlogの閲覧は状態別の折り畳みリストを既定とし、同じ項目を任意のカンバン表示へ切り替える。専用検索は表示のみを変更し、元Markdownとcleanupの安全契約は保持する。Python/Nodeは同じHTMLと共通アセットを利用する。

## GitHub 配布と AI による導入

`package.json` は `private: true`。本体は GitHub から取得し、依存パッケージは npm から取得する。導入後は選んだ版の CLI を直接起動する。初期化、エージェント設定、導入したパッケージの復旧は、それぞれ必要に応じて実施する。[導入ガイド](/agents/install-okf.md)
