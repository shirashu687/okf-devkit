# 作業記録 #135 バンドル概要の HTML 表示

- 2026-12-26 01:28 UTC、Codex、通常作業。shirashu687/okf-devkit、feat/bundle-summary-135 の新しい worktree。開始時に変更・未追跡なし。開始 SHA は `bff6f210ddeb5adbb4891a7dd8198b148af5b78e`。main と [push CI 10件成功](https://github.com/shirashu687/okf-devkit/actions/runs/51876786604) を確認。台帳は評価中10、試行・採用・期限超過・巻戻し競合なし。
- [#135 の方針](https://github.com/shirashu687/okf-devkit/issues/135#issuecomment-8079572025) と #138 後の実装を照合。両 CLI の root index の静的 HTML と付随する文書・検査だけを扱う。版判定、索引の更新、init、設定、ライセンス解釈、配布は対象外。許可範囲は作業ブランチの push、画像を含む日本語 Draft PR と検査まで。
- 証拠は作業領域 scratch/135/ui と PR。Linux の既存 .venv を OKF_TEST_PYTHON に設定。共有環境の版情報が 0.1.0 だったため作業中の src を優先し、この checkout のパッケージ情報を隔離先に導入した。

## 検証

| 検査 | 結果 | 対象・根拠 |
| --- | --- | --- |
| npm ci | 成功 | Node 24.19.0 |
| pip install --no-build-isolation | 失敗 | 既存 .venv で setuptools.build_meta を読み込めない |
| pip install --no-deps --target | 成功 | 通常のビルド分離を使い、既存 Python 3.12.14 で CLI 0.3.2 を確認 |
| 新規の実ファイル比較 | 失敗 | 開始 SHA と試験差分で6件すべて失敗。生成 HTML に概要なし（red） |
| 同上 | 成功 | 両 CLI の6件で版別の表示、文字列の有無、H1 重複回避、原文不変、HTML エスケープと再生成を確認。概要を Backlog より前に移し、長文と空白のケースを追加して再実行（green3） |
| file URL の直接確認 | 実行不能 | Chromium がローカルファイルの表示を制限。生成物を一時的なループバック HTTP で確認した |
| 長文表示 | 失敗 | PC のサイドナビで索引名が折り返されず横にはみ出した |
| 長文表示の再検査 | 成功 | 索引リンクに折り返しを指定。両 CLI とも Chromium 154、JS 無効、幅320・390・1360で、各項目に英字1000字を含めてもページ・ナビ・概要に横あふれなし。HTML タグを含む説明もテキスト |
