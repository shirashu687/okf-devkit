# okf-devkit

**コードを変えたとき、見直す文書を探せるコマンドラインツール（CLI）です。**

たとえば、送料無料になる金額を5,000円から3,000円に変えたとします。テストが通っても、利用ガイドに「5,000円以上」と残っているかもしれません。

Markdown の冒頭にある `code_globs` に、文書の根拠となるソースファイルのパスを指定します。ファイル名や Git の差分から、見直す文書の候補が分かります。

```text
docs/project/shipping.md  <- src/shipping.js
```

人や AI エージェントが実装と説明を読み比べ、コードと一緒に文書を直してレビューします。目次の更新や書式の検査、検索できる HTML の生成は CLI に任せられます。

## どんなときに使うか

API の仕様、運用手順、設計判断などをコードと同じ Git リポジトリで管理するチームや、AI と開発する個人に向いています。実装を変えたときや、プルリクエストを出す前に使います。

[Open Knowledge Format（OKF）](https://github.com/open-knowledge-format/open-knowledge-format) 0.2 / 0.3 に対応し、文書の冒頭にタイトルや種類などを書きます。

文書が短い README だけなら、直接読み直すほうが手軽です。本文の正しさや、まだ文書に書かれていない仕様は自動判定できません。

## 自分のプロジェクトで試す

ここでは [v0.3.2 プレリリース](https://github.com/shirashu687/okf-devkit/releases/tag/v0.3.2) の Node.js 版（Git・Node.js 24 以上・npm）を使います。Python 版は Git と Python 3.11 以上で使えます。AI や開発用プラグインは任意です。

[環境別の導入手順と Python 版](https://github.com/shirashu687/okf-devkit/blob/main/docs/agents/install-okf.md) · [AI に初期設定を頼む例](https://github.com/shirashu687/okf-devkit/blob/main/docs/agents/install-okf.md#aiへ貼り付ける依頼文) · [導入済みの方の更新と復旧](https://github.com/shirashu687/okf-devkit/blob/v0.3.2/docs/agents/upgrade-existing-okf.md)

### 1. 初めて使うリポジトリに入れる

`package.json` と `src/shipping.js` があるリポジトリのルートで作業します。すでに `okf.yml` や `docs/` がある場合は、先に上の導入・更新手順を確認してください。

1. `okf-devkit-0.3.2.tgz`、`release-manifest.json`、`SHA256SUMS` を取得します。[照合手順](https://github.com/shirashu687/okf-devkit/blob/v0.3.2/docs/agents/install-okf.md#公開済み-tgz)に従い、タグが指すコミットが manifest の `commit` と一致するか確認します。tgz と manifest の SHA-256 を `SHA256SUMS` と照合し、一致したら tgz を `vendor/` に置きます。
2. `node_modules/`、`_site/`、`.okf/render-backups/` が `.gitignore` で除外されることを確認し、次を実行します。

```sh
npm install --save-dev --save-exact --ignore-scripts "./vendor/okf-devkit-0.3.2.tgz"
```

`package.json` の `scripts` に `"okf": "node node_modules/okf-devkit/node/cli.mjs"` を追加します。`okf`、`preokf`、`postokf` のいずれかがあれば、別の名前を選び、以下の `npm run okf` も読み替えてください。

```sh
npm run okf -- --version
npm run okf -- init --agent none --runner "npm run okf --"
```

`init` で設定ファイル `okf.yml` と文書置き場 `docs/` ができます。この例ではエージェントの終了時に実行する処理は登録しません。

### 2. 最初の文書をコードに結び付ける

`src/shipping.js` は実在するファイルに置き換えてください。`shared` は初期設定で使える共通の文書グループです。

```sh
npm run okf -- new doc --layer shared --type Reference --title "送料の計算" --slug shipping --code-globs src/shipping.js
```

生成された `docs/project/shipping.md` を開き、冒頭の `description`、`tags` と本文の記入例を実装に合わせて書き換えます。たとえば「購入額が5,000円以上なら送料無料。それ未満は一律500円」と書きます。

```sh
npm run okf -- index --write
npm run okf -- check --paths src/shipping.js
```

確認候補に `shipping.md` が出れば、対応付けは完了です。検査結果も確認し、設定・文書・依存関係の変更をレビューしてコミットします。参照先の tgz と `package-lock.json` も一緒に管理します。

## コードを変えたら

送料の条件を変更したあと、コミットする前に次を実行します。

```sh
npm run okf -- check --base HEAD
```

1. **候補を読む。** `HEAD` は直近のコミットです。コミット済みの変更も含めるなら、変更前のコミットの SHA を指定します。対応する文書がないファイルや、検査対象外の README も確認します。
2. **本文を直す。** 自動検査に合格しても、金額の違いまでは分かりません。例では、コードと文書の両方で送料無料の条件が「3,000円以上」になっているかを確かめます。
3. **目次を更新し、読み直す。** 検査結果を確認し、`_site/index.html` をブラウザで開きます。

```sh
npm run okf -- sync
npm run okf -- check --base HEAD
npm run okf -- render
```

`sync` は目次と設定済みの履歴を更新します。未コミットの変更は履歴に入りません。引数なしの `check` は文書全体を読み取り専用で点検し、Git の差分は調べません。

コードと文書を一緒にコミットしても、更新時期の警告が出ることがあります。`npm run okf -- stale` で理由を確認し、日時だけを変えずに本文と実装を照合してください。

**AI と分担するなら**、コードや出力を共有してよいか確かめてから調査を頼み、人が修正範囲を決めます。

> 送料の変更に関係する文書を調べ、更新が必要な箇所と根拠、確認できなかった点を教えてください。まだ編集はしないでください。

## もっと詳しく

- **随時更新（`main`）**　[実行環境と旧版の選び方](https://github.com/shirashu687/okf-devkit/blob/main/docs/agents/install-okf.md#node-の版を選ぶ) · [日常の操作と個人の Backlog](https://github.com/shirashu687/okf-devkit/blob/main/docs/agents/operate-okf.md)
- **公開版（`v0.3.2`）**　[コマンド一覧と外部ソース](https://github.com/shirashu687/okf-devkit/blob/v0.3.2/docs/cli/commands.md) · [初期設定と雛形](https://github.com/shirashu687/okf-devkit/blob/v0.3.2/docs/scaffold/reference.md) · [終了時の HTML 生成](https://github.com/shirashu687/okf-devkit/blob/v0.3.2/docs/agents/completion-hooks.md) · [設計判断の検索](https://github.com/shirashu687/okf-devkit/blob/v0.3.2/docs/render/navigation.md) · [既存の終了設定の移行](https://github.com/shirashu687/okf-devkit/blob/v0.3.2/docs/agents/upgrade-existing-okf.md#v030-導入済みの終了-hook-を更新する)
- [変更履歴](https://github.com/shirashu687/okf-devkit/releases)

## okf-devkit 本体を開発する方へ

開発中の `main` と公開版は同じ版番号でも内容が異なります。本体では上の導入手順を実行せず、既存の `scripts.okf` をそのまま使います。[本体の自己利用](https://github.com/shirashu687/okf-devkit/blob/main/docs/cli/node-runtime.md#本体の自己利用) · [構成](https://github.com/shirashu687/okf-devkit/blob/main/docs/project/repository-layout.md) · [配布手順](https://github.com/shirashu687/okf-devkit/blob/main/docs/agents/release-node.md)

[MIT ライセンス](https://github.com/shirashu687/okf-devkit/blob/v0.3.2/LICENSE)
