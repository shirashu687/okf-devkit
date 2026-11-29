# 作業記録: Issue #78 の Backlog メタデータ

## メタデータ

| 項目 | 値 |
| --- | --- |
| 状態 | 完了（後続 PR 作成済み） |
| 作業場所 | okf-devkit |
| ブランチ | `codex/issue-78-backlog-relationships` |
| 開始日時 | 2026-11-29 18:31 JST |
| 実装比較点 | `41fba365526d2aa2284a87c86ec2a73797f8d43c` |
| 作業者 / 製品 | Codex |
| 証拠の保存先 | [Issue #78](https://github.com/shirashu687/okf-devkit/issues/78)、[PR #108](https://github.com/shirashu687/okf-devkit/pull/108)、[PR #109](https://github.com/shirashu687/okf-devkit/pull/109) |

## 目的・範囲

依存関係、親子、ラベル、着手可能一覧の設計を詰め、Issue #78 への仕様コメント、実装、後続 PR 作成まで行う。

## 開始時の状態

Git 作業ツリーはクリーン。PR #108 は open で CI 成功。状態更新コマンドを拡張するため、その head から後続ブランチを作成した。

## 判断と根拠

- 着手可能一覧は `status --ready` から取得する。
- メタデータ編集は `backlog set` に追加する。依存とラベルは CLI 上で一覧を置換でき、明示的な解除を提供する。状態更新は同じ呼び出しに任意で含められる。
- 既存の本文・タグを保つ、プレビュー付きの明示的な移行を同じ後続 PR に含める。
- 同じ Backlog 内の直接依存先すべてが、有効な完了日を持つ `done` である `todo` 項目を着手可能とする。親子・ラベルは着手可能条件から独立。
- 合意した後続仕様を [Issue #78 に投稿](https://github.com/shirashu687/okf-devkit/issues/78#issuecomment-7253854485) した。既存の `ready-for-agent` を確認した。外部操作は後続ブランチの push とレビュー用 PR 作成を含む。PR #108 が open の間は、そのブランチを後続 PR の base にする。

## 摩擦観測とretroゲート

既存台帳に試行・見直し対象なし。初回レビューは仕様軸の追加確認中に実行環境が停止したため、再開後に指摘を引き継ぎ、実装、差分、公開 CLI テストを照合した。移行の複数行取り込み、Python と Node.js の既存 YAML の解釈差、除外ファイルの扱い、並行編集をレビューで検出し修正した。複数ランタイムの解釈差と並行実行の再発防止確認を [IMP-0005](../../ledger.md#imp-0005) に記録した。新規の試行や運用ルールの採用はしていない。

## 検証

| 識別子 | 適用 | 結果 | 対象版・範囲 | コマンド / 確認方法 | 証拠・限界 |
| --- | --- | --- | --- | --- | --- |
| 状態更新 PR の CI | はい | 成功 | `41fba36` | GitHub Actions | [CI run #187](https://github.com/shirashu687/okf-devkit/actions/runs/46242328463) |
| 既存 Python テスト | はい | 成功 | `41fba36` と作業記録 | `.venv/bin/python tests/run_all.py` | 273 件、失敗・エラー 0、スキップ 5 |
| CLI の重点比較 | はい | 成功 | 実装作業ツリー | `node --test --test-name-pattern=… tests/node/compatibility.test.mjs` | 11 件成功。着手可能一覧、複合編集、移行、L16 と従来コマンドを照合 |
| 最終 Python | はい | 成功 | レビュー反映後 | `.venv/bin/python tests/run_all.py` | 273 件実行、失敗・エラー 0、スキップ 5 |
| 最終 Node.js | はい | 成功 | レビュー反映後 | `npm ci`、`npm test` | 30 件成功、Windows 専用 2 件スキップ |
| 最終比較 | はい | 成功 | レビュー反映後 | `npm run test:compat` | 56 件成功 |
| OKF 索引・規約 | はい | 成功 | レビュー反映後 | `index --write`、`lint`、`index --check` | すべて最新、error 0、warn 0 |
| OKF 影響確認 | はい | 成功 | `41fba36` からの差分 | `affected --base 41fba36` | 利用手順・CLI 構造・規約を更新。その他候補の既存契約と差分を照合 |
| 保護対象・同梱確認 | はい | 成功 | `41fba36` からの差分 | `check_changes.py`、`npm pack --dry-run` | 比較テストの保護対象宣言を確認し、新しい Node.js モジュールの同梱を確認 |
| 後続 PR の CI | はい | 未実行 | 後続 PR | GitHub Actions | PR 作成後に GitHub 側で判定 |

## review

- 仕様軸: `41fba36` と合意した後続仕様を比較し、複数行の移行候補から依存先の一部を保存するケースを修正した。依存・親・ラベル、着手可能一覧と旧出力、移行範囲を CLI から再確認した。
- 標準軸: 同じ比較点で、YAML の境界・重複キー、除外、並行編集の差を確認した。参照解決を読み取りとメタデータ編集でそろえ、保存を直列化し、状態更新のみの既存 ID 選定は維持した。

## 完了要約

後続ブランチを push し、PR #108 のブランチを base とする [PR #109](https://github.com/shirashu687/okf-devkit/pull/109) を作成した。Python、Node.js、両版比較、OKF 検査はローカルで成功した。後続 PR の CI は GitHub で結果を確認する。
PR #109 のレビューで、カンマや改行を含む自由ラベルの保存を修正し、両実装の公開 CLI 比較に追加。依頼に基づきこの PR へ push し、#108 統合後の main を対象に検証して merge する。
