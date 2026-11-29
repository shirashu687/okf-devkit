# 作業記録: Issue #78

## メタデータ

| 項目 | 値 |
| --- | --- |
| 課題ID / 作業名 | Issue #78 / ファイル型 Backlog の操作とフィールド |
| 状態 | 完了（PR 作成済み） |
| 作業場所 | okf-devkit |
| ブランチ | `codex/issue-78-backlog-state`（調査開始時は `work`） |
| 開始日時 / 最終更新日時 | 2026-11-29 08:02 UTC / 2026-11-29 08:22 UTC |
| 調査開始SHA | `7d5b1d8cd015f3b823ce19526dfb23a82e0ce34b` |
| 実装比較点 | `c3d85046ec7f8965b404af3a8371ad0978b47cee`（最新 main） |
| 検証対象 | `75ec18c` にレビュー指摘を反映した `50070a5` |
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
- 仕様コメントと状態ラベルの更新を確認した。利用者が許可した外部操作は、対象ブランチの GitHub push と main への PR 作成まで。Issue #78 の後続項目を追跡するため PR からは `Refs #78` で関連付ける。

## 摩擦観測とretroゲート

依頼、合意仕様、差分、既存テストの失敗と再試行、二軸レビューを確認。既存 CLI が PyYAML 不在で起動しない回帰と、両ランタイムで改行・YAML の解釈が分かれる事象は [IMP-0005](../../ledger.md#imp-0005) に記録した。既存の PyYAML 不在テストと新しい CLI 比較で修正を確認した。台帳に試行・見直し対象はなく、新規試行・恒久採用は行っていない。


## 検証

| 識別子 | 適用 | 結果 | 対象版・範囲 | コマンド / 確認方法 | 証拠・限界 |
| --- | --- | --- | --- | --- | --- |
| project-required | はい | 成功 | 開始SHAと作業記録 | `.venv/bin/python tests/run_all.py` | 終了0、273件、失敗0、エラー0、スキップ5（調査開始版） |
| main-baseline-first | はい | 失敗 | `c3d8504` | `.venv/bin/python tests/run_all.py` | 273件、失敗3。先行版の Node.js 依存に markdown-it-footnote がなかった |
| main-baseline-retry | はい | 成功 | `c3d8504` | `npm ci`、`.venv/bin/python -m pip install -e .` の後に `.venv/bin/python tests/run_all.py` | 終了0、273件、失敗0、エラー0、スキップ5 |
| node-baseline | はい | 成功 | `c3d8504` | サンドボックス外で `npm test` | 通常サンドボックスでは子プロセスから失敗。再試行は30件成功、失敗0、スキップ2 |
| compat-baseline | はい | 成功 | `c3d8504` | サンドボックス外で環境変数を付けず `npm run test:compat` | 通常サンドボックスと相対 Python パスでの試行は失敗。既定の絶対パスで再試行し、44件成功 |
| 実装初回 Python | はい | 失敗 | `75ec18c` | `.venv/bin/python tests/run_all.py` | PyYAML 不在時の既存起動テスト1件が失敗 |
| 最終 Python | はい | 成功 | レビュー反映後 | `.venv/bin/python tests/run_all.py` | 273件、失敗0、エラー0、スキップ5 |
| 最終 Node.js | はい | 成功 | レビュー反映後 | `npm test` | 30件成功、失敗0、Windows 専用2件スキップ |
| 最終比較 | はい | 成功 | レビュー反映後 | `npm run test:compat` | 50件成功、失敗0。状態更新の新規比較は6件 |
| OKF 索引・規約 | はい | 成功 | レビュー反映後 | `index --write`、`lint`、`index --check` | 全索引が最新、error 0、warn 0 |
| OKF 影響確認 | はい | 成功 | `c3d8504` からの差分 | `affected --base c3d8504` | コマンド仕様、構造、日常操作、Node 対応表と CLI 履歴を更新。ほかの候補の導入・閲覧・配布契約は差分と照合 |
| 変更宣言 | はい | 成功 | `c3d8504` からの差分 | `check_changes.py` の task / pull-request scope | 終了0、互換テストの保護対象パスを宣言 |
| パッケージ内容 | はい | 成功 | レビュー反映後 | `npm pack --dry-run --json --cache /tmp/okf-78-npm-cache` | 既定キャッシュでは書き込み不可。再試行で Node.js の新モジュールを確認 |
| CI test / smoke | はい | 未実行 | PR の CI | GitHub Actions | PR 作成時点で CI は待機中。実行結果は GitHub 側で判定 |

## review

- 仕様軸: `c3d8504` との比較で段階実装と索引失敗時の契約を確認した。ブロックスカラー内の区切り、YAML タグ、隣接コメント、CR 改行、年 0000 の扱いを修正し、両 CLI で検証した。
- 標準軸: 同じ比較点で PyYAML 不在時の起動、プロジェクト内への書き込み、lint と整合する型・状態の正規化、重複キー、POSIX モードの保持を確認した。CLI 層の履歴を追記し、保護対象変更を両 scope で宣言した。
- GitHub の main は push 前に確認した。保護・ruleset の GitHub API は Forbidden を返し、設定の詳細は未確認。

## 完了要約

検証済みの `codex/issue-78-backlog-state` を push し、[PR #108](https://github.com/shirashu687/okf-devkit/pull/108) を作成した。#78 は後続要望のため open。
PR #108 のレビューで、フロー形式の YAML にカンマを含む設定済み状態名を保存できない問題を修正。Python・Node の互換テストに qa,review を追加。利用者依頼に基づきこの PR に push し、CI 成功後に merge する。
