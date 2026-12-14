# v0.3.0 プレリリースの準備

2026-12-14 10:59 UTC、作業差分のない main `becf049888b7c5cda980d2a9facab897efa3670b` から `codex/v0.3.0-release-prep` を作成。[main CI](https://github.com/shirashu687/okf-devkit/actions/runs/49268287515) は成功。作業前に同名 PR・タグ・Release がないことを確認した。

## 変更の確認

- #112・#117・#118 の統合後に、配布版と導入案内を変更。依存・ランタイム要件・配布 workflow・OKF 仕様宣言は維持。Python は importlib.metadata の取得失敗時の版も合わせた。
- v0.2.0 以前のノートは履歴として保持した。関連する ADR と構成文書は配布方式・要件・配置の変更がないため更新しない。今回は利用側のコード変更や層別ログの追記を行わない。
- 保護対象は上記の版番号と lockfile のルート2箇所だけ。テストや CI の判定条件は変更していない。

## 合成環境での移行・復旧

Linux、Python 3.12.14、Node.js 24.19.0。利用者のリポジトリやタスクは使用していない。

1. [公開 v0.2.0](https://github.com/shirashu687/okf-devkit/releases/tag/v0.2.0) の3資産を取得し、`sha256sum -c SHA256SUMS` で tgz と manifest の一致を確認。タグの対象は `e746572adce24f3c9f252e9ecdfdd54dc6ba9b32`、tgz は84,833バイト、SHA-256 は `4fd544e0926cd22357a8a06e5334549dcc9d66bd9aaaddfe1c6ac16a1caed6dd`。
2. `pip wheel --no-deps` と `npm pack` で候補を作り、ソース外の新しい仮想環境と npm プロジェクトに導入。両方で `--version` が 0.3.0。初期化、索引生成と検査、厳格な lint、check、HTML 出力が成功。
3. Git 内部を除く初期配置は旧版の既定20ファイル、新版の既定8ファイル。新版の `init --templates --agent all` は両言語で旧版と同じ20パス。ファイル内容には差があり、同梱の Project Overview は draft、旧ローカル雛形を残した環境では stable。通常の比較で対象外の Codex 設定を `upgrade --check --agent all` で確認した。
4. 旧版で別々に初期化した共有・個人の各1件に本文と雛形の手編集を追加。利用側で npm の旧版から候補へ更新し、両 CLI で登録前後の `status --format json` と `status --ready` を照合。外部への登録は空白と日本語を含む相対パスを使用した。共有の索引検査と HTML 検査に成功。
5. ローカル登録を解除し、旧 package.json と lockfile を戻して `npm ci --ignore-scripts`。0.2.0 に復帰し、個人用は `--root` で選択。共有25ファイル・個人23ファイルの相対パスと SHA-256、状態集計・着手可能な ID が更新前と一致した。別途、新版で共有 HTML に個人の件名が入らないことを確認。
6. 新版の最小構成では、別の空フォルダーで全展開した雛形のうち不足7点だけを補い、既存ファイルを維持したまま旧版で文書作成と HTML 検査に成功。

## テストと未実施項目

- 成功。Python 270件、Node 31件、比較77件、配布保護14件、パッケージ導入3件。失敗0、Python 5件と Node 2件はスキップ。索引を再生成し、lint、index --check、render --check（42ページ）に成功。
- `check --base becf049` は作業中に鮮度の要確認があり終了値1。コミット時刻で件数が変わるため、確定した head の結果を PR に記載する。警告を消すための一括日時更新は行わない。
- 未実施。実際のエージェント終了イベント、タグ用 CI、Draft の資産照合、公開後の再取得。候補の wheel はローカル検証用。GitHub での配布予定は Node tgz、manifest、SHA256SUMS の3点。
