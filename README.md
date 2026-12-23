# okf-devkit

`okf-devkit` は、[OKF](https://github.com/open-knowledge-format/open-knowledge-format) 0.2 / 0.3 のドキュメントをコードと一緒に保守する CLI です。変更に影響される文書の確認、目次と履歴の更新、規約の検査、HTML での閲覧を支援します。

ドキュメントは Markdown と Git で管理します。利用先に別リポジトリの harness を導入する必要はありません。

**AIの基本操作**　初回は `init`、点検は `check`、本文を直したら `sync`。ローカルのタスクは引き続き Markdown の Backlog で管理できます。

> **v0.3.2 への更新**　Git ルートより下に `okf.yml` を置く場合の変更検知と終了 hook、Windows の sh 起動を修正しました。v0.3.1 は配布検査で停止した未公開版です。v0.3.0 の登録は自動更新されません。設定原本を作業ツリー外へ退避・照合してから対象の OKF 登録だけを停止し、独自値を残してコマンドとラッパーを更新してください。[v0.3.2 の変更点](https://github.com/shirashu687/okf-devkit/blob/c2d81ebdc6978a8ee5a74a2909842c3903f6b3b5/docs/project/releases/v0.3.2.md) · [AI への更新依頼文](https://github.com/shirashu687/okf-devkit/blob/5f88f48b2007529b02a746636a242b1a0099983e/docs/agents/upgrade-existing-okf.md#ai-に渡す更新プロンプト) · [更新と復旧](https://github.com/shirashu687/okf-devkit/blob/5f88f48b2007529b02a746636a242b1a0099983e/docs/agents/upgrade-existing-okf.md#v030-導入済みの終了-hook-を更新する)

> **v0.2.0 からの更新**　新規の `init` は製品別の hook を登録せず、文書雛形は Backlog 用だけを配置します。従来の自動導入で全登録・全展開が必要なら `okf init --templates --agent all` を指定してください。既存の文書やタスクの変換は不要です。[変更点](docs/project/releases/v0.3.0.md) · [移行と復旧](docs/agents/upgrade-existing-okf.md)

## AIエージェントに導入を任せる

導入先リポジトリをCodexやClaude Codeなど、ファイル編集とコマンド実行ができるAIエージェントで開き、次の依頼文を貼り付ける。

```text
次の導入ガイドを読み、このリポジトリにokf-devkitを導入し、
初期設定と検証まで実施してください。
https://raw.githubusercontent.com/shirashu687/okf-devkit/main/docs/agents/install-okf.md

実際のソースファイルを1つ選び、対応する文書を逆引きできることも確認してください。
リポジトリの構成に合うレイヤーとソースの対応を設定し、
利用中のAIがドキュメントの規約を参照できる入口も整えてください。
既存の文書・設定・未コミット変更は保持してください。
```

エージェントはリポジトリの構成を調べ、版を固定して CLI を導入します。`okf.yml` と文書を初期配置し、エージェントの作業ガイドから参照できるようにします。最後に目次、lint、HTML 生成を確認します。認証や信頼設定など、人の操作が必要な場合はエージェントから案内があります。URL を取得できない環境では、ガイドの本文を渡してください。[導入ガイド](docs/agents/install-okf.md)

導入済みのリポジトリは、既存設定の点検と移行用の AI 依頼文を使えます。[既存リポジトリの更新ガイド](docs/agents/upgrade-existing-okf.md)

## はじめる

Node.js 版の導入には npm と Git が必要です。`node --version` で実行環境の版を確認し、GitHub のプレリリースから使う版を選びます。

**Node.js 本体の更新**　動作要件は `>=24` です。24 系では 2026 年 12 月 9 日の修正を含む **24.24.0 以降の最新パッチ版**を推奨します。tgz を更新しても端末の Node.js は更新されません。開発端末・CI・終了 hook の各環境で Node.js を更新し、`node --version` を確認してください。[Node.js 公式のセキュリティ告知](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases)

- **Node.js 24 以上**。[GitHub Releases](https://github.com/shirashu687/okf-devkit/releases) で v0.3.2 のプレリリースと配布ファイル3点を確認できたら、下の例を使います。公開前は [v0.3.0](https://github.com/shirashu687/okf-devkit/releases/tag/v0.3.0) の `okf-devkit-0.3.0.tgz` に読み替えるか、[確認済みの完全 Git SHA から導入](https://github.com/shirashu687/okf-devkit/blob/main/docs/agents/install-okf.md#開発版の-git-sha-と-python-版)してください。
- **Node.js 22 を継続する場合**。対応する最後の公開配布物は v0.1.0 です。`okf-devkit-0.1.0.tgz` を取得し、下のコマンドのファイル名を置き換えます。v0.2.0 以降に更新する場合は、開発環境・CI・終了 hook を先に Node.js 24 以上へ更新します。[v0.1.0 の Release](https://github.com/shirashu687/okf-devkit/releases/tag/v0.1.0) · [更新ガイド](https://github.com/shirashu687/okf-devkit/blob/main/docs/agents/upgrade-existing-okf.md#v020-へ更新する前に)

Release の tgz を使う場合は、同じ Release から `release-manifest.json` と `SHA256SUMS` を取得し、SHA-256 を照合します。取得した tgz を `vendor/` に置き、導入先で `node_modules/` が Git の除外対象になっていることを確認してから実行します。[配布ファイルの確認手順](https://github.com/shirashu687/okf-devkit/blob/main/docs/agents/install-okf.md#公開済み-tgz)

```bash
npm install --save-dev --save-exact --ignore-scripts "./vendor/okf-devkit-0.3.2.tgz"
```

次に、導入先の `package.json` に `okf` スクリプトを登録します。すでに `scripts.okf` がある場合は上書きされるため、内容を確認して別の名前を選んでください。

```bash
npm pkg set "scripts.okf=node node_modules/okf-devkit/node/cli.mjs"
npm run okf -- --version
npm run okf -- --help
```

以降のコマンドでは `npm run okf --` に続けて引数を渡します。スクリプトは導入済みのローカル CLI を直接起動します。Windows の PowerShell で `npm` の実行が制限される場合は `npm.cmd` を使えます。

`--version` の結果が導入した版と一致することを確認します。チームで同じ構成を使うには lockfile を管理します。Node.js 22 で OKF 0.3 や `doctor`、`upgrade --check` が必要な場合は、導入ガイドに記載した切り替え前の完全 Git SHA を使用してください。[導入ガイド](https://github.com/shirashu687/okf-devkit/blob/main/docs/agents/install-okf.md#node-の版を選ぶ)

npm 以外の管理方式、manifest のないリポジトリ、更新・復旧の場合は、[導入ガイド](docs/agents/install-okf.md)で手順を確認してください。global インストールや未導入時の `npx` は上の手順では使いません。

### 初期化と動作確認（v0.2.0 でも使える手順）

初めて使うリポジトリで、同じルートから実行します。

```bash
npm run okf -- init --agent none
npm run okf -- index --write
npm run okf -- lint
npm run okf -- render --check
```

`init` は `okf.yml`、`docs/` 内の作業ガイド・規約・テンプレートと hook 用ラッパーを生成します。既定は `docs/` と `shared` 層です。既存ファイルはスキップします。`--force` は既存の生成物を上書きするため、更新には使わないでください。`index --write` は目次を書き込み、`lint` と `render --check` は検査結果を表示します。

ソースがある場合は、実在するファイルを `code_globs` に指定した概要文書を作り、本文を補完して目次を再生成します。`npm run okf -- affected --paths src/main.js` のパスをそのファイルに置き換え、概要が候補に出ることまで確認します。

内容をブラウザで見るには `npm run okf -- render --open` を実行します。HTML は既定で `_site/` に生成されます。`_site/` と `.okf/render-backups/` を Git の管理対象から除外してください。

### Python 版

Python 3.11 以上と Git を使い、仮想環境で実行します。以下は v0.3.2 公開後の例です。公開前はタグを `v0.3.0` またはレビュー済みの完全 Git SHA に置き換えてください。

```bash
python -m pip install "git+https://github.com/shirashu687/okf-devkit.git@v0.3.2"
okf --version
okf init --agent none
okf index --write
okf lint
```

## 日常の使い方

以下の `okf` は選んだ CLI を表します。ローカル Node 版では `npm run okf --` に置き換えてください。

1. **点検**　`okf check --base <変更前のSHA>` で変更に関係する文書と未カバーのパスを調べます。ファイルを指定するなら `okf check --paths src/main.js`。引数なしでは差分を調べず、文書全体を検査します。
2. **本文の確認**　AI が実装と本文を照合して修正します。未カバーや対象外の文書も確認してください。
3. **反映**　`okf sync` で目次と設定済みの履歴を更新します。未コミットの変更は履歴に入りません。最後に同じ `check` で指摘を確認します。

`check` がない版では `affected` で影響を調べ、`lint`、`index --check`、`stale`、`render --check` を個別に実行します。[日常操作](docs/agents/operate-okf.md) · [外部ソースとコマンド仕様](docs/cli/commands.md)

**モノレポ外にある個人の Backlog**　既存の OKF ワークスペースは `okf --root ../my-work status --ready` で直接確認できます。v0.3.0 では、共有文書・HTML 出力の範囲外に置き、モノレポで一度 `git config --local okf.backlogWorkspace ../my-work` と設定すれば、以後の `okf status`・`new backlog`・`backlog set` などは外部のタスクだけを扱います。最初に [設定と復旧手順](docs/agents/operate-okf.md#ローカルのbacklog) で対応版・対象・件数を確認してください。

**判断の検索**　v0.3.0 で HTML を再生成すると、サイドバーで Decision Record の背景・課題・理由などを検索できます。[検索対象と文字数](docs/render/navigation.md)

## エージェントと設定

v0.3.0 では標準の `init` で Backlog 用の雛形だけを配置します。通常文書は同梱の雛形で作成でき、既存のローカル雛形があれば優先します。v0.2.0 と同じ構成で新規作成するには `init --templates --agent all` を指定します。既存の文書は移動不要です。

Git ルートより下の `app/` に初めて配置するときは、v0.3.2（公開前は修正を含むレビュー済みの完全 Git SHA）で `app/` に移動し、`okf --root . init --agent claude` のように作成先を指定します。公開版 v0.3.0 ではこの配置で変更を見落としたり、親の hook を呼び出したりすることがあります。[既存設定の更新と復旧](https://github.com/shirashu687/okf-devkit/blob/5f88f48b2007529b02a746636a242b1a0099983e/docs/agents/upgrade-existing-okf.md#v030-導入済みの終了-hook-を更新する) を確認してください。

初期化で生成される hook ラッパーは、作業終了時の HTML 更新に利用できます。導入版の `init --help` に `--agent` がある場合、生成するエージェント設定を選べます。製品側の信頼設定や実行環境は [終了 hook の手順](docs/agents/completion-hooks.md) を参照してください。

まず既定の `shared` 層で始められます。コードと層の対応など、プロジェクト固有の設定は `okf.yml` に置き、共通の語彙はパッケージから読み込みます。複数層や設定の詳細は [初期化と同梱雛形](docs/scaffold/reference.md) と [コマンド仕様](docs/cli/commands.md) を参照してください。

## 開発

```bash
python -m venv .venv
.venv/bin/python -m pip install -e .  # Windows: .venv/Scripts/python -m pip install -e .
.venv/bin/python tests/run_all.py
npm ci
npm test
npm run test:compat
```

Node 版の利用と比較テストについては [Node.js 版の利用手順](docs/cli/node-runtime.md)、配布の手順は [Release 手順](docs/agents/release-node.md) を参照してください。

## 開発時のフォルダ構成

| パス | 役割 |
| --- | --- |
| `src/node/` | Python不要で動くNode.js版CLI本体 |
| `src/okf_devkit/` | Python版CLIと、両実装で共有する既定設定・雛形・HTMLアセット |
| `node/cli.mjs` | 既存の直接起動・hook・npm binを維持する互換入口 |
| `scripts/` | 配布物の作成・検査とCI・Release用処理 |
| `tests/` / `tests/node/` | Pythonテスト / Node単独・互換・配布テスト |
| `docs/` | このリポジトリのOKFドキュメント |
| `harness/` | 開発エージェントの手順・プロジェクト設定・作業記録 |

`src/okf_devkit/` はPythonの標準的なsrc layoutで、配布名 `okf-devkit` に対するimport名が `okf_devkit` となる。プロジェクトを二重に格納しているわけではない。
Python版とNode.js版は同じ仕様の独立実装で、共有資産は1組だけを両方が読む。
構成の理由、互換層や雛形が似て見える理由は[構成ガイド](docs/project/repository-layout.md)を参照する。整理方針と進捗は[Issue #58](https://github.com/shirashu687/okf-devkit/issues/58)で管理する。

## ライセンス

[MIT](LICENSE)
