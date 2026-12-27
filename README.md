# okf-devkit

**コードを変えたとき、見直す文書を探せるコマンドラインツール（CLI）です。**

たとえば、送料無料になる金額を5,000円から3,000円に変えたとします。テストが通っても、利用ガイドに「5,000円以上」と残っているかもしれません。

okf-devkit では、Markdown の文書に根拠となるソースファイルを記しておきます。ファイル名を指定するか Git の差分を調べると、見直す文書の候補が分かります。

```text
docs/project/shipping.md  <- src/shipping.js
```

人や AI エージェントが実装と説明を読み比べ、コードと一緒に文書を直してレビューします。目次の更新や書式の検査、検索できる HTML の生成は CLI に任せられます。

## どんなときに使うか

API の仕様、運用手順、設計判断などをコードと同じ Git リポジトリで管理するチームや、AI と開発する個人に向いています。実装を変えたときや、プルリクエストを出す前に使います。

文書は [Open Knowledge Format（OKF）](https://github.com/open-knowledge-format/open-knowledge-format) に沿った Markdown です。冒頭にタイトルや種類などを書き、okf-devkit では `code_globs` に対応するソースを指定します。OKF 0.2 と 0.3 に対応しています。

文書が短い README だけなら、直接読み直すほうが手軽です。本文の正しさや、まだ文書に書かれていない仕様は自動判定できません。

## 自分のプロジェクトで試す

ここでは [v0.3.2 プレリリース](https://github.com/shirashu687/okf-devkit/releases/tag/v0.3.2) の Node.js 版を使います。Git、Node.js 24 以上、npm が必要です。Python 版を選ぶ場合は Python 3.11 以上と Git を使います。AI や開発用プラグインの導入は任意です。

[環境別の導入手順と Python 版](https://github.com/shirashu687/okf-devkit/blob/main/docs/agents/install-okf.md) · [AI に初期設定を頼む例](https://github.com/shirashu687/okf-devkit/blob/main/docs/agents/install-okf.md#aiへ貼り付ける依頼文) · [導入済みの方の更新と復旧](https://github.com/shirashu687/okf-devkit/blob/v0.3.2/docs/agents/upgrade-existing-okf.md)

### 1. 初めて使うリポジトリに入れる

例では `package.json` と `src/shipping.js` があり、まだ `okf.yml` や `docs/` がない npm プロジェクトを使います。そのリポジトリのルートで作業してください。既存の文書がある場合は、先に[導入ガイド](https://github.com/shirashu687/okf-devkit/blob/main/docs/agents/install-okf.md)で配置を確認してください。

1. プレリリースの配布ファイル3点を取得し、[タグと SHA-256 を照合](https://github.com/shirashu687/okf-devkit/blob/v0.3.2/docs/agents/install-okf.md#公開済み-tgz)します。確認した tgz を `vendor/` に置きます。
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
3. **目次を更新し、読み直す。** 次のコマンドで検査結果を確認し、生成された `_site/index.html` をブラウザで開きます。

```sh
npm run okf -- sync
npm run okf -- check --base HEAD
npm run okf -- render
```

`sync` は目次を更新し、設定に応じてコミット履歴を文書に追記します。未コミットの変更は履歴に入りません。書き込まずに点検するには `check` を使います。引数を付けない場合は文書全体を検査し、Git の差分は調べません。

### AI と分担する場合

コードやコマンドの出力を共有してよいか確かめてから、普段使っている AI エージェントに調査を頼めます。人が根拠を確かめて、修正する範囲を決めます。

> 送料の変更に関係する文書を調べ、更新が必要な箇所と根拠、確認できなかった点を教えてください。まだ編集はしないでください。

## もっと詳しく

- [日常の操作と個人の Backlog](https://github.com/shirashu687/okf-devkit/blob/main/docs/agents/operate-okf.md) · [コマンド一覧と外部ソース](https://github.com/shirashu687/okf-devkit/blob/v0.3.2/docs/cli/commands.md)
- [初期設定と雛形](https://github.com/shirashu687/okf-devkit/blob/v0.3.2/docs/scaffold/reference.md) · [終了時の HTML 生成](https://github.com/shirashu687/okf-devkit/blob/v0.3.2/docs/agents/completion-hooks.md) · [設計判断の検索](https://github.com/shirashu687/okf-devkit/blob/v0.3.2/docs/render/navigation.md)
- [実行環境と旧版の選び方](https://github.com/shirashu687/okf-devkit/blob/main/docs/agents/install-okf.md#node-の版を選ぶ) · [変更履歴](https://github.com/shirashu687/okf-devkit/releases) · [既存の終了設定の移行](https://github.com/shirashu687/okf-devkit/blob/v0.3.2/docs/agents/upgrade-existing-okf.md#v030-導入済みの終了-hook-を更新する)

## okf-devkit 本体を開発する方へ

開発中の `main` と公開版は、版番号が同じでも内容が異なります。本体では上の導入手順を実行せず、既存の `scripts.okf` をそのまま使います。[本体の自己利用](https://github.com/shirashu687/okf-devkit/blob/main/docs/cli/node-runtime.md#本体の自己利用) · [構成](https://github.com/shirashu687/okf-devkit/blob/main/docs/project/repository-layout.md) · [配布手順](https://github.com/shirashu687/okf-devkit/blob/main/docs/agents/release-node.md)

[MIT ライセンス](https://github.com/shirashu687/okf-devkit/blob/v0.3.2/LICENSE)
