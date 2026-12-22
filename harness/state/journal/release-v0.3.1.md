# v0.3.1 プレリリースの準備

2026-12-22 10:53 UTC、Codex。shirashu687/okf-devkit の main `8934246f69766e68f303ed437c624869af9f3685` から別 worktree に `prepare/v0.3.1` を作成。開始時の差分なし。#125 の worktree は保持。v0.3.1 のリモートタグ、公開 Release、同名の open PR は見つからなかった。台帳の評価中10件、試行・採用なし。

依頼は #123・#124 を含むリリース候補の版更新、案内、検証、ブランチの push と main 宛て日本語 Draft PR。検証済みのマージ後 main へのタグ新規作成と公開は別工程。今回はマージ、タグ、dispatch、Draft Release 作成、公開、v0.3.0 の変更を行わない。

## 対象と根拠

- [#125 最終レビュー](https://github.com/shirashu687/okf-devkit/pull/125#issuecomment-7947231652) の `6c6002f970db6f3ff4c11b966f21fb5c10160932` から開始 SHA まで git diff は空。ランタイム、hook、CI、配布 workflow、検査スクリプト、既存テスト、依存、OKF 仕様宣言を維持する。
- 公開 v0.3.0 の3点を読み取り取得。タグと manifest は `4d9cd6cc5e846f54450a6347c35def35de63ee9a`、tgz は89,972バイト、SHA-256 は `1b71808ddb147d2c98fd1413dec3e3dc767da5902c438b3ea5963496d8695a3c`。sha256sum -c SHA256SUMS で tgz と manifest が一致。
- 仕様軸では前版からの変更、hook の手動移行・復旧と実イベントの未検証範囲を照合。標準軸では ADR 0002、導入・配布手順、版更新の宣言、開始版からの差分を照合する。保護対象3ファイルの版だけを同期し、Python のフォールバック版も合わせる。

## 検証と引継ぎ

2026-12-22 14:59 UTC 再開。版更新コミット `b00946fd40183898838c74b22fbd5e231e421339` と未コミットの文書・記録9件を保全。リモートに同名ブランチ・PR なし。比較元 main の [CI](https://github.com/shirashu687/okf-devkit/actions/runs/51038879646) は全10ジョブ成功。

| 対象 | 結果・根拠 | 判定 |
| --- | --- | --- |
| 版と配布内容 | #125 最終レビュー時のビルドと npm pack の46ファイルを展開比較し、README と package.json の版だけに差分。wheel 内の okf_devkit 配下57ファイルは __init__.py のフォールバック版のみ差分。hook は同一。manifest・lockfile の依存変更なし | 成功 |
| 移行・復旧 | 隔離した Linux で v0.3.0 公開 tgz とタグから作った wheel を使用。各 CLI の設定の独自キー・別のイベント要素・スクリプト注記を残して候補へ手動移行。Claude / Codex / Copilot の sh と Copilot PowerShell で、通常と linked worktree の Git ルート・子から各版16回起動。対象のサイト名と他の出力先の無変更を照合。7ファイルの退避内容をバイト単位で復元し、各版で旧登録を使わず手動 render も成功 | 成功 |
| Linux テスト | Python 3.12.14 の既存 .venv を使用し本 worktree の src と作業領域内の依存を参照。tests/run_all.py 276件中4 skip、文書更新後の -v も同じ。Node 24.19.0、npm ci、npm test 33件中2 skip、test:compat 102件、test:release 14件、test:package 3件。各 exit 0。PowerShell 7.4.13 | 成功 |
| log --write --range origin/main..HEAD | 旧履歴に SHA なしの項目があり、log.baseline 未設定のため重複防止で書き込み中止。既存設定や履歴は変更しない | 失敗 |
| ログと文書 | dry-run の1件を確認して docs/cli/log.md に手動追記し再確認で残件0。index --write で releases の索引を更新、両 CLI で lint 0/0、index --check、render --check 43ページ、各 exit 0。affected で未カバーなし。旧ノート・ADR・配置とランタイム要件は今回の変更なし | 成功 |
| check --base origin/main | 作業差分では両 CLI とも鮮度要確認78件で exit 1。日時だけの変更は行わない。最終 head で再確認し件数は PR に記載 | 失敗 |
| 宣言検査 | 開始 SHA からの task / pull-request 両 scope で保護対象3件を照合、exit 0。宣言は承認を意味しない | 成功 |
| 実エージェント | 設定発見、信頼、Stop / agentStop の発火は直接起動と区別 | 未実行 |
| PR CI と配布 | PR CI は作成後に確認。タグ用 workflow、Draft の3資産の照合、公開と再取得は後続の別工程 | 未実行 |

retro ゲートは差分・検証・引継ぎを照合。既存の履歴保護は dry-run と既定の手動更新で収束し、再開時も検証ログに欠落なし。新たな恒久ルールや台帳変更なし。次の一手は準備 PR の検証とレビュー。配布対象は統合後に main CI が成功した版更新済みの完全 SHA で確定する。
