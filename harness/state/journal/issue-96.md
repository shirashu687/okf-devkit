# 作業記録 Issue #96

| 項目 | 値 |
| --- | --- |
| 状態 | 進行中 |
| 作業場所 | okf-devkit の隔離チェックアウト |
| ブランチ | codex/issue-96-node24 |
| 開始・更新日 | 2026-11-29 |
| 開始SHA・HEAD | `cee6f0558aa4a3cfb07857f0351def80ab1496a4` |
| 作業者 | Codex |
| 参照 | [Issue #96](https://github.com/shirashu687/okf-devkit/issues/96) |

## 目的・範囲

Node.js 24 を最低サポート版にする時期と移行手順を整理する。合意後に Issue #96 へ仕様を投稿し、実装と検証を経て PR を作成する。完了条件は Issue 本文と合意後の仕様コメントを参照する。タグ作成や配布物の公開は PR 作成後の別工程。

## 開始時の状態

隔離チェックアウトの開始時点で `git status --short` は空。現在の差分は Issue #96 の実装、文書と作業記録。

## 判断と根拠

- Node.js 22 の公式サポート終了予定は2027年4月30日。公開済みの Node.js 22 対応配布物は v0.1.0 プレリリース。OKF 0.3 や `doctor` を使う場合の固定候補は上記 SHA。v0.2.0 で切り替えることに合意。固定先と検証条件は [仕様コメント](https://github.com/shirashu687/okf-devkit/issues/96#issuecomment-7249363708) に記録。
- [Issue #14](https://github.com/shirashu687/okf-devkit/issues/14) に別プロジェクトの Node.js 版利用が記録されている。現在の利用バージョンは確認できていない。確認できた scheLiveApp は CI・hook ともに Python 版を使用。
- okf-devkit の CI と配布 workflow は Node.js 22 を使用。hook は実行プロセスの PATH から見つかる Node.js で互換入口を起動する。

## 検証

| 識別子 | 適用 | 結果 | 対象・確認方法 | 証拠・限界 |
| --- | --- | --- | --- | --- |
| npm-ci-baseline-first | はい | 失敗 | 開始SHA、Linux、Node 24.19.0、`npm ci --ignore-scripts` | 既定キャッシュを作成できず ENOENT |
| npm-ci-baseline-retry | はい | 成功 | 同じSHA、書き込み可能な一時キャッシュで再実行 | 終了0、依存9件 |
| node24-baseline | はい | 成功 | 開始SHA、Linux、Node 24.19.0、`npm test` | 30成功、失敗0、Windows専用2スキップ |
| node22-baseline | はい | 成功 | 開始SHA、Linux、実Node 22.23.5、既存Nodeテスト | 30成功、失敗0、Windows専用2スキップ。CLIの `--version` と `doctor --help` も終了0 |
| node22-diagnostic-red | はい | 失敗 | 実装前、実 Node 22.23.5 の起動検証 | 依存不足のエラーになり、移行案内なし |
| node22-diagnostic-green | はい | 成功 | 実装後、同検証 | 1成功、CLI の終了コード1と案内を確認 |
| python-tests | はい | 成功 | 実装差分、Linux、Python 3.12.14、`.venv/bin/python tests/run_all.py` | 273件、失敗0、エラー0、スキップ5 |
| node-tests | はい | 成功 | 実装差分、Linux、Node 24.19.0、`npm test` | 30成功、失敗0、Windows専用2スキップ |
| compatibility | はい | 成功 | Linux、Node 24.19.0・Python 3.12.14、`npm run test:compat` | 39成功、失敗0 |
| release-guards | はい | 成功 | Linux、Node 24.19.0、`npm run test:release` | 14成功、GitHub 書き込みなし |
| package-tests | はい | 成功 | レビュー修正後、Linux、`npm run test:package` | 3成功、ローカル・一時 global prefix |
| rollback-source | はい | 成功 | レビュー修正後、Linux、前述の完全SHAから pack し、v0.2.0 から復旧を確認 | ローカルの manifest・lockfile 復旧と一時 global prefix で成功 |
| ci-package-linux | はい | 成功 | Linux、Node 24.19.0、実装コミット `9e04330` の CI 配布物 prepare・smoke | 一回 pack した同じ tgz を導入できた |
| versions | はい | 成功 | レビュー修正後、Node CLI とインストール済み Python CLI の `--version` | 両方 0.2.0 |
| change-guard | はい | 成功 | 開始SHA から保護対象変更の宣言を検査 | 宣言漏れなし |
| docs | はい | 成功 | 実装差分、`index --write`、`lint`、`index --check`、`render --check` | 索引2件更新、lintとrenderの警告0 |
| github-ci | はい | 未実行 | PR の Ubuntu・Windows CI | PR 作成後に確認 |
| release-workflow | はい | 未実行 | タグ用 GitHub Actions | タグ作成は別工程 |

## Review・振り返り

開始SHAと実装コミット `9e04330` の差分を、未追跡がない状態で二軸レビューした。

- 仕様軸では README が新しい版の導入コマンドを示すように直し、Guide では選んだリリースの manifest と SHA-256 を使うことを明記した。
- 標準軸では ADR の番号重複を 0005 へ修正し、GitHub と生成 HTML で同じ断片リンクを使う見出しに直した。追加ランタイムファイルの検査を現行配布物に適用し、旧開発版から実際に作った tgz が復旧に使えることを再確認した。
- `affected` のうち v0.1.0 ノートは対象版の履歴、日常操作ガイドと出力整理はコマンド操作のため、今回の変更による本文更新は不要。保護対象の宣言、索引、lint、render を再検査した。
- 振り返りゲートでは依頼、検証再試行、二軸レビューを照合。旧 tgz を過剰検査した事例はレビュー後に確認し修正した。修正は現行配布物と復旧用配布物の検査条件を呼び出し側で指定するもの。恒久ルール追加なし。

## 次の一手

PR を作成し、対象 head の CI で Ubuntu と Windows の配布 smoke を確認する。タグ用 workflow は公開工程で確認する。
