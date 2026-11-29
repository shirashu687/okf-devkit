# Issue #79 警告ベースラインと生成文書の通知

- 作業場所 `/workspace/okf-devkit`
- ブランチ `codex/issue-79-diagnostic-baseline`
- 開始 SHA `cee6f0558aa4a3cfb07857f0351def80ab1496a4`
- 開始時の利用者差分なし（`git status --short`）
- 対象は Issue #79 の仕様コメント、Node.js / Python CLI、利用者向け文書、回帰検証。許可された GitHub 操作は仕様コメント投稿、作業ブランチの push、PR 作成。
- 完了条件は Issue #79 の仕様コメントを参照。検証の境界は公開 CLI の `init`、`lint`、`stale` と出力・終了コード。
- 改善台帳の開始時確認は評価中 10/10、試行中 0/3、採用済み 0。
- 仕様正本は [Issue #79 の仕様コメント](https://github.com/shirashu687/okf-devkit/issues/79#issuecomment-7241999051)。
- 既知警告の照合と生成ガイドの内容照合を Node.js / Python に実装。公開 CLI の互換テストと [コマンド仕様](../../../docs/cli/commands.md) を更新。

## 判断と根拠

- 警告を文書・診断種別・対象の複合キーで照合する。各キーを使った回数を記録し、同数の入れ替わりと重複の増加を検出する。
- 生成ガイドを初期化時のハッシュで照合し、編集後は unverified を再表示する。upgrade の設定比較は初期化固有のハッシュ値を除いて比較する。
- 影響文書は `affected --base` で確認。利用者向け契約をコマンド仕様へ記載した。インストール、hook、レイアウト、過去リリース、レンダラーの契約はこの変更の対象外。

## 検証

| 項目 | 結果 | コマンド・証拠 |
| --- | --- | --- |
| 依存の初回復元 | 失敗 | `npm ci`。実行環境の既定キャッシュを作成できず exit 254 |
| 依存の再復元 | 成功 | `npm ci --cache /tmp/okf-issue79-npm-cache` |
| Python | 成功 | `.venv/bin/python tests/run_all.py`。273件、失敗0・エラー0・スキップ5 |
| Node 配布導入 | 成功 | `npm run test:package`。3件 |
| OKF 文書 | 成功 | `index --write` / `lint` / `index --check`。エラー0、警告0 |
| 影響文書 | 成功 | `affected --base cee6f0558aa4a3cfb07857f0351def80ab1496a4` |
| Node | 成功 | `npm test`。30件成功・スキップ2 |
| CLI 互換・初回 | 失敗 | `npm run test:compat`。38件成功・3件失敗。既存の Python 仮想環境にプロジェクトの依存 `mdit-py-plugins` が未導入 |
| CLI 互換・再実行 | 成功 | `.venv/bin/python -m pip install -e .` 後、`OKF_TEST_PYTHON=/workspace/okf-devkit/.venv/bin/python npm run test:compat`。41件成功・スキップ0。Python 既存テストも同じ環境で再実行し、同じ件数・結果 |
| OKF HTML | 成功 | `render --check`。38ページ、警告0 |
| 保護対象宣言 | 成功 | `harness/project/check_changes.py`。task / pull-request の両 scope |
| GitHub Actions | 未実行 | ローカル結果のみ。PR で GitHub Actions の状態を確認する |

## Review

- 仕様軸。開始 SHA と作業ツリーを比較し、JSON の読み取り・保存、別モードの拒否、同数置換と多重度、lint エラー時の非更新、通常モードとの互換、生成時ハッシュと編集後の通知を確認した。
- 標準軸。差分と未追跡ファイルを確認し、テスト変更を宣言した。既存 CI・hook・レビュー状態への書き込み経路は維持した。Linux でのローカル検証のため Windows 固有のテストは GitHub Actions の対象。
- retro ゲート。実装、差分、検証、再開時の状態を照合した。キャッシュ先と仮想環境依存を補って再実行が成功。新しい運用ルールや台帳更新を要するトリガーなし。
