# decisions ドキュメント

<!-- okf:auto:start -->
## Decision Record
* [GitHubでNode.js配布物を固定して配布する](./0002-github-node-distribution.md) - GitHubの固定版配布と明示的なAI導入支援を採用し公開操作を人へ分離する。
* [Python不要環境へNode.js実装を追加する](./0001-node-runtime.md) - Node.jsによる独立実装と共有資産・比較テストでPython不要の導入経路を用意する。
* [v0.2.0 で Node.js 24 を最低要件にする](./0005-node24-minimum.md) - Node.js 22 の対応を v0.1.0 の公開配布物までとし、移行と固定版の選択肢を定める。
* [ファイル型 Backlog の参照を Backlog ID で表す](./0006-backlog-references.md) - 完全な Backlog ID を使って、同じバックログ内の依存先と親を参照する。
* [外部コードソースの反映済み SHA を文書と共有する](./0004-source-sync-baseline.md) - ソースごとに確認済みのコミットを明示して記録し、文書リポジトリの Git 履歴で共有する。
* [外部コードソースを名前で参照する](./0003-external-code-sources.md) - 文書は共有するソース名で外部コードを参照し、チェックアウトの配置先は環境ごとに指定できる。
<!-- okf:auto:end -->
