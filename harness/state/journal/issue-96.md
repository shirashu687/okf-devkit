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
| package-tests | はい | 成功 | 実装差分、`npm run test:package` | 3成功 |
| docs | はい | 成功 | 実装差分、`index --write`、`lint`、`index --check`、`render --check` | 索引2件更新、lintとrenderの警告0 |
| github-ci | はい | 未実行 | PR の Ubuntu・Windows CI | PR 作成後に確認 |
| release-workflow | はい | 未実行 | タグ用 GitHub Actions | タグ作成は別工程 |

## Review・振り返り

仕様軸・標準軸の差分レビューは実装後に実施する。依頼、調査、検証再試行と保留状態を照合した。キャッシュパスの初回エラーから一時キャッシュで回復し、成果物の手戻りは生じていない。現時点の full retrospective は不要、台帳更新なし。

## 次の一手

実装差分を開始SHAから二軸でレビューし、検証結果を集約して PR を作成する。
