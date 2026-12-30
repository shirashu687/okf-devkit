---
type: Reference
title: 初期化と同梱雛形
description: init が配置するファイルと既定設定の合成ルール。
tags: [scaffold, implementation]
status: stable
layer: scaffold
generated:
  by: process:codex
  at: "2026-12-22T10:15:13Z"
code_globs:
  - tests/test_init.py
  - src/okf_devkit/compat.py
  - src/okf_devkit/parser.py
  - tests/test_cli_facade.py
  - src/okf_devkit/commands/init.py
  - src/okf_devkit/commands/setup_checks.py
  - src/okf_devkit/commands/new.py
  - tests/test_commands_b.py
  - src/okf_devkit/gitutil.py
  - tests/test_gitutil.py
  - src/okf_devkit/scaffold/**
  - src/okf_devkit/defaults.yml
  - src/okf_devkit/cli.py
  - src/okf_devkit/yamlio.py
  - src/node/scaffold.mjs
  - src/node/setup-checks.mjs
related:
  - /cli/commands.md
---

# 初期化と同梱雛形

Python の scaffold 配置は `commands/init.py` が明示した project root に対して行い、素材はインストール済みパッケージ内の `scaffold/` を参照する。文書の新規作成は `commands/new.py` が Bundle の root 内に限定する。旧CLIの素材 reader・設定 renderer・writer の差し替えは `compat.py` のadapter経由で維持する。

第4段階ではGit helperを `gitutil.py` に分離したが、initと同梱scaffold生成は従来入口に残る。生成したプロジェクトのGit呼出しはproject rootを明示して処理し、文書rootをGitのcwdには使わない。
Doc/config分離後もdefaultsはパッケージ内の `defaults.yml`、scaffoldは同梱の `scaffold/` を参照する。利用先のCWDや文書rootから配布素材を探さない。


CLIの純粋helpers分離後も、initの配置物・設定と同梱素材の解決位置は維持する。素材位置はパッケージから解決し、現在のCWDや利用者rootへ移さない。

Python の `cmd_init()` は `src/okf_devkit/scaffold/` の素材からプロジェクトへファイルを配置する。Node の対応処理は `src/node/scaffold.mjs` にある。雛形素材と `defaults.yml` は両ランタイムが共有する。

## 配置物

| 素材・生成処理 | 出力 |
|---|---|
| okf.yml.tmpl と設定生成処理 | ルートの `okf.yml` |
| AGENTS.md.tmpl / CONVENTIONS.md.tmpl | バンドル内の作業入口と執筆規約 |
| templates/*.md | 既定では `_templates/backlog-item.md` のみ。`init --templates` は全8種類を配置 |
| hooks/*、agent-hooks/* | `.okf/hooks/` のラッパーとエージェント設定 |
| 初期ignore設定 | `.gitignore` がない場合に生成HTMLと退避領域を除外。ルートに `package.json` と `node_modules/` が揃う場合は依存も除外 |
| 層定義と empty_log | 各層の log と shared 用 log |

`--bundle-root` は既定 docs で、プロジェクト内の相対パスへ制限する。`--site-name` の既定はルート名。`--layer NAME=GLOB[:DIR]` を複数指定して層・コード配置・文書配置を対応させる。例えば `appclient=src/appClient/**:appClient` のように小文字の層名と実際のディレクトリ名を指定できる。既存ファイルは通常スキップする。`--force` は多くの生成物を置き換えるが、既存のエージェント設定と `.gitignore` は保持する。

`--agent codex,copilot` のように終了 hook の登録先を選べる。既定は `--agent none` でエージェント設定を生成しない。全製品を選ぶ場合は `--agent all`。起動コマンドは Git の作業ツリー内のプロジェクト位置を使って生成し、`upgrade --check` も同じ位置で比較する。Git で位置を確認できないとき、パスに改行があるとき、サブディレクトリで旧ラッパーを保持するときは、新規登録を省いて警告する。`.okf` または `.okf/hooks` がリンクやジャンクションなら、`--force` でも書き込み前に初期化を中止する。POSIX のパスにバックスラッシュがある場合は警告して設定の生成を続け、起動時に PowerShell 経路を拒否する。既存設定へ追加する方法は [終了 hook の手順](/agents/completion-hooks.md) を参照する。

概要文書（Project Overview）の初期状態は `draft`。本文と `code_globs` を補完し、実コードを `check --paths` に渡して対応を確かめる。文書専用の構成ではパス指定を省略できる。

初期化後は語彙と `layer_map` を確認する。`okf new doc` で作った文書の本文を補い、`okf index --write` と `okf lint` を実行する。初回の目次生成は既定で OKF 0.2。0.3 のバンドルを作る場合は初回生成前に版を指定し、プロジェクト固有の規約も検査する場合は `lint --project` を使う。[バンドルの版指定](/cli/commands.md)

`--runner "npm run okf --"` のように生成ガイドと初期化後の案内で使う起動方法を指定できる。先に実際の起動方法を導入先で確認する。`upgrade --check` は生成設定・文書・hook などを現行 scaffold と読み取り専用で比較する。

## 雛形を選ぶ

空の Git リポジトリで追加の層を指定しなければ、標準の初期配置は8ファイル。設定、Git 除外、作業案内、規約、共有履歴、Backlog 雛形、HTML 生成スクリプト2本である。目次は別途生成する。

通常文書6種類は、同梱の雛形を直接読める。既存のローカル雛形は編集内容を優先する。`upgrade --check` は配置済みの任意雛形を比較し、未配置のものを不足として扱わない。Backlog はローカルの雛形を使い、作成時の起動表記を保持する。全展開時は文書6種類に Backlog と履歴の雛形を加える。

## 配布する日常操作案内

生成するAGENTSでは [OKF 0.3 の出典比較](/cli/commands.md#出典の再確認候補) で未調査の外部 Git を個別に確認し、更新不要の根拠と未確認範囲も報告するよう案内する。生成するAGENTSはコード変更後・新規文書・読み取り点検・閲覧・backlogの操作を案内する。執筆規約は生成したバンドル内、コマンドの詳細は導入済みCLIのhelpを参照するため、別リポジトリのharnessを必要としない。`affected`未カバーとバンドル外文書の影響、syncの書き込み/logスキップ、stale/gateの終了0の限界を明示する。ローカルNodeの実CLIを優先し、利用者の既存案内は通常initで保持する。

## 既定設定

`defaults.yml` は type/status、backlog の語彙、目次マーカー、commit kind 等の共通規則を持つ。引数なしのinitは `docs` と `shared` を使い、そのまま利用できる。生成する `log.layers` は空なのでsyncは履歴を自動追記しない。`log.baseline` の既定値は空文字。ハッシュのない手書き履歴がある場合、重複防止のため対応する移行済みコミットの SHA を設定してから書き込む。プロジェクトの okf.yml は辞書を再帰的に上書きし、リスト・スカラーを丸ごと置換する。語彙変更時は CONVENTIONS.md と一致させる。

shared のログ出力先は設定の `log.paths.shared` で決まる。生成雛形の配置を変更する場合は、この設定と実際の配置が一致するかを確認する。

隣接するツール専用文書を索引から除きたい場合はバンドル外、バンドル内の `_agents/` など、またはバンドル相対の `exclude` を使う。`docs/agents/` を除外する例は `agents` と `agents/**`。設計判断と用語集を OKF で管理する場合は `Decision Record` と `Glossary` を使い、外部ツールが必要とするファイルから参照する。

## YAML serializerの所有者

newのfrontmatterに埋め込むscalar/flow値は `yamlio.py` のserializerを使い、旧cli関数名は同じ実装の再exportとして残す。引用・改行拒否・空配列などの生成結果とscaffold素材はこの移動で変えない。生成後のDoc/config解析も通常はyamlio backend ownerを使う。
