# 作業記録: Issue #78 の Backlog メタデータ

## メタデータ

| 項目 | 値 |
| --- | --- |
| 状態 | 進行中（実装済み、レビューと全件検証へ） |
| 作業場所 | okf-devkit |
| ブランチ | `codex/issue-78-backlog-relationships` |
| 開始日時 | 2026-11-29 18:31 JST |
| 実装比較点 / 最新HEAD | `41fba365526d2aa2284a87c86ec2a73797f8d43c` |
| 作業者 / 製品 | Codex |
| 証拠の保存先 | [Issue #78](https://github.com/shirashu687/okf-devkit/issues/78)、[PR #108](https://github.com/shirashu687/okf-devkit/pull/108) |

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

既存台帳は試行中0件、採用済み0件で、期限超過や見直し対象なし。現在は通常の設計確認中。実装、review、検証結果は未発生。

## 検証

| 識別子 | 適用 | 結果 | 対象版・範囲 | コマンド / 確認方法 | 証拠・限界 |
| --- | --- | --- | --- | --- | --- |
| 状態更新 PR の CI | はい | 成功 | `41fba36` | GitHub Actions | [CI run #187](https://github.com/shirashu687/okf-devkit/actions/runs/46242328463) |
| 既存 Python テスト | はい | 成功 | `41fba36` と作業記録 | `.venv/bin/python tests/run_all.py` | 273 件、失敗・エラー 0、スキップ 5 |
| CLI の重点比較 | はい | 成功 | 実装作業ツリー | `node --test --test-name-pattern=… tests/node/compatibility.test.mjs` | 11 件成功。着手可能一覧、複合編集、移行、L16 と従来コマンドを照合 |
| 後続変更の検証 | はい | 未実行 | 実装後 | Python・Node.js・互換テスト、OKF 検査 | 設計が合意できた後に実行 |

## review

- 仕様軸と標準軸の比較点は `41fba36`。実装のレビューは未実行。

## 次の一手

実装差分をコミットし、固定比較点から二軸レビューと全件検証を行う。
