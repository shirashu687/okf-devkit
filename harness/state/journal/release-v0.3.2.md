# v0.3.2 配布準備

2026-12-23 04:41 UTC、Codex。shirashu687/okf-devkit の main `58854e24293b545bc43da09bfa88cfae69e25c11` と [CI](https://github.com/shirashu687/okf-devkit/actions/runs/51247998890) 全10ジョブの成功を照合し、別 worktree で `prepare/v0.3.2` を開始。開始時の差分なし。#128 の最終レビュー対象と同一ツリー。既存の作業ツリーは保持した。

依頼範囲は #123・#124・#127 を含む候補の版同期、案内と利用先 AI 向けの依頼文、検証、push と日本語 Draft PR。公開済みの v0.3.0 のタグ・Release・資産3件の ID、サイズ、ダイジェストを以前の記録と照合した。v0.3.1 のタグは `221cfe3e29cb24145888ad9e30a68225ae9522a9` にあり、Release はない。既存タグや配布物の変更、マージ、タグ作成、配布実行と公開は行わない。

## 差分と検証

- 仕様側では導入例と未公開版の扱い、v0.3.0 の独自設定を残す再登録・復旧手順、v0.2 系の参照先を確認。公開前は依頼文で変更を止める。実イベントは未実行。移行・復旧の実証はリリースノートから #125・#128 を参照。
- 標準側では保護対象の package.json・lockfile・pyproject.toml と Python フォールバックの版だけを更新したことを機械比較。依存・CLI 動作・hook・テスト・CI・配布方式を維持した。通常 CI と配布検査で Node 24.24.0 と Windows / Ubuntu × Python 3.11 / 3.13 の npm 依存導入後の実ラッパー検査が共通。配布専用のタグと main 祖先の検査は未実行。
- 手元の Linux で開始時の tgz を再現し main CI と SHA-256 が一致。候補の tgz 46ファイルは README と package.json、wheel の okf_devkit 配下57ファイルはフォールバック版だけに差分。両方の導入と 0.3.2 表示が成功。
- 隔離した入れ子の Git リポジトリで両 CLI の doctor、upgrade --check、affected、log、stale、sync --gate、render と生成した Claude 用コマンドを直接実行。親側に HTML を生成せず、子だけに再生成した。check は未カバーの src/a.js、生成物の除外漏れや鮮度指摘で終了値1、検証用の文書と除外設定を整えた後は両 CLI で成功。
- 初回 lint の説明文の警告を修正。両 CLI で索引・lint・HTML 44ページ・log 残件0を確認。追加の check --base は鮮度要確認64件で終了値1、未カバーなし。無関係な履歴・検証日は更新しない。最終 head のパッケージと全 CI の結果は PR に記録する。

## 第1回レビュー後の手順修正

2026-12-23 05:04 UTC、開始 head `9c49d43a654576fedd608dce81d2a08473466128`、作業ツリー差分なし。[P2・P3](https://github.com/shirashu687/okf-devkit/pull/129#issuecomment-7980176688) に対応し、退避・照合を対象登録の停止より前に移し、doctor と upgrade の指定を分けた。未公開版の記録にあった同じ順序も訂正した。CLI・hook・依存・CI の変更なし。

Linux の隔離リポジトリで両 CLI の v0.3.0 が作った未追跡の Codex 設定を使った。対象を外す前に7ファイルを作業ツリー外に退避・照合。v0.3.2 の起動コマンド2つを反映し、timeout 117、独立した Stop 登録、独自キーとラッパー追記を保持。7件とも原本とバイト単位で一致する復元に成功。両 CLI で doctor、upgrade --check の3製品指定と Codex 単独指定に成功。最終 CI・固定参照・パッケージの照合結果は PR に追記する。
