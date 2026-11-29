# 作業記録: Issue #78

## メタデータ

| 項目 | 値 |
| --- | --- |
| 課題ID / 作業名 | Issue #78 / ファイル型 Backlog の操作とフィールド |
| 状態 | 進行中（仕様合意済み、実装） |
| 作業場所 | okf-devkit |
| ブランチ | `codex/issue-78-backlog-state`（調査開始時は `work`） |
| 開始日時 / 最終更新日時 | 2026-11-29 08:02 UTC / 2026-11-29 08:08 UTC |
| 調査開始SHA | `7d5b1d8cd015f3b823ce19526dfb23a82e0ce34b` |
| 実装比較点 / 最新HEAD | `c3d85046ec7f8965b404af3a8371ad0978b47cee`（最新 main から専用ブランチを作成） |
| 作業者 / 製品 | Codex |
| 証拠の保存先 | [Issue #78](https://github.com/shirashu687/okf-devkit/issues/78)、[トリアージ](https://github.com/shirashu687/okf-devkit/issues/78#issuecomment-7215179751) |

## 目的・範囲

[Issue #78](https://github.com/shirashu687/okf-devkit/issues/78) の実装範囲と振る舞いを合意し、仕様を同 Issue に投稿してから実装し、PR を作成する。リポジトリの課題管理先は GitHub Issues。利用先のファイル型 Backlog を対象にする。

## 開始時の状態

- `git status --porcelain` は空。
- 今回の変更は Python・Node.js の CLI、比較テスト、利用者向け文書、作業記録および変更宣言。

## 判断と根拠

- [Issue #15](https://github.com/shirashu687/okf-devkit/issues/15) にファイル型 Backlog の維持範囲について判断が残っている。[Issue #21](https://github.com/shirashu687/okf-devkit/issues/21) は閲覧機能を提供済み。
- 現行の規約は `state: done` に妥当な `done_at` を要求する。両ランタイムに `new backlog` と `status` がある。
- 利用者は Python・Node.js 両版の状態更新を先行すると回答した。依存・親子・ラベルと着手可能一覧は #78 の後続範囲。状態、完了日、対象識別の案を利用者が選択した。索引は今回から明示的な `--index` を提供する。明示指定時は索引を再生成し、失敗時は Markdown を保持する契約を利用者が承認した。仕様の正本は [Issue #78 のコメント](https://github.com/shirashu687/okf-devkit/issues/78#issuecomment-7252915935)。状態ラベルを `ready-for-agent` に更新した。
- 合意後に Issue #78 へ仕様コメントを投稿し、仕様化スキルの手順とラベル規約に従って triage 状態を更新する。合意した実装を作業ブランチに記録し、GitHub の同リポジトリへ push して PR を作成する。

## 摩擦観測とretroゲート

台帳を確認。試行中、期限超過、採用済みの見直し対象はない。依頼、現行文書、Issue、状態記録を照合した。設計確認は予定どおり。最新 main の既存依存を導入し直し、Node の子プロセス起動差と比較テストの実行パスを切り分けて既存テストを再実行した。作業環境の既存の実行方法で解消し、製品差分や新規台帳項目はない。実装の差分・検証・review は再開後の対象。

## 検証

| 識別子 | 適用 | 結果 | 対象版・範囲 | コマンド / 確認方法 | 証拠・限界 |
| --- | --- | --- | --- | --- | --- |
| project-required | はい | 成功 | 開始SHAと作業記録 | `.venv/bin/python tests/run_all.py` | 終了0、273件、失敗0、エラー0、スキップ5。最新 main での検証はこれから |
| main-baseline-first | はい | 失敗 | `c3d8504` | `.venv/bin/python tests/run_all.py` | 273件、失敗3。先行版の Node.js 依存に markdown-it-footnote がなかった |
| main-baseline-retry | はい | 成功 | `c3d8504` | `npm ci`、`.venv/bin/python -m pip install -e .` の後に `.venv/bin/python tests/run_all.py` | 終了0、273件、失敗0、エラー0、スキップ5 |
| node-baseline | はい | 成功 | `c3d8504` | サンドボックス外で `npm test` | 通常サンドボックスでは子プロセスから失敗。再試行は30件成功、失敗0、スキップ2 |
| compat-baseline | はい | 成功 | `c3d8504` | サンドボックス外で環境変数を付けず `npm run test:compat` | 通常サンドボックスと相対 Python パスでの試行は失敗。既定の絶対パスで再試行し、44件成功 |
| OKF 検査 | いいえ | — | 作業記録 | — | OKF バンドル外 |
| 実装後の検証 | はい | 未実行 | これからの実装 | — | 仕様確定と実装後に実行 |

## review

- 仕様軸: Issue 本文、関連課題、トリアージを照合し、未決の実装範囲を特定した。実装の review はコミット後に行う。
- 標準軸: 開始SHAからの追加はバンドル外の作業記録のみ。実装の review はコミット後に行う。

## 残作業・妨げ・再開前提

- 妨げなし。検証境界は Python・Node.js の公開 CLI。指定された `grill-with-docs` の合意後に `to-spec` と `implement` に進む。
- 再開時は最新の Issue コメント、現行の HEAD と作業ツリーを照合する。GitHub の最新 main は `c3d85046ec7f8965b404af3a8371ad0978b47cee`。通常の Git 接続はプロキシに届かず、サンドボックス外で取得できた。

## 次の一手

実装差分をコミットし、仕様とリポジトリ標準を比較点からレビューする。
