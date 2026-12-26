# 改善台帳

このファイルは、`harness/core/procedures/retrospective.md` に従って、作業中に観測した摩擦と改善試行の状態を記録する正本である。Markdown + Gitを正本とし、演習用の入力・出力、会話全文、架空の承認や改善効果はここへ入れない。

状態・上限・採否の境界は `HARNESS_SPEC.md` §7.3 / §7.3.1 に従う。評価中（観測・候補・試行）は最大10件、同時試行は最大3件、採用済みは別枠で管理する。台帳の内容を変更するときは、同じ作業のworklogへ対象版、根拠、検証結果、判断待ちを参照として残す。

## 運用状態

- 評価中件数: 10 / 10
- 試行中件数: 0 / 3
- 採用済み件数: 0
- 最終確認日: 2026-12-26
- 次回確認: 各作業の開始・再開時、および台帳更新時。定時自動確認は設置していない。

## 評価中（観測・候補・試行）

| ID | 状態 | 初回 | 回数 | 分類 | 重要度 | 症状 | 対処案 | 適用範囲 | 確認方法 | 期限 | 結果・反映先 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| IMP-0013 | 観測 | 2026-10-03 | 1 | coding standards / review | 低 | Issue16全件検証中にsource URI修正を加え開始版test期待と完了版実装が混在した。 | 編集完了後に検証対象を固定する候補 | worktree全件検証 | 後続対象変更があれば最終全件を再実行し版と結果を記録 | 未定（観測のみ） | [Issue16 worklog](state/journal/issue-16-viewer-navigation.md)。最終Python/Node/compat成功、恒久採用なし。 |
| IMP-0010 | 観測 | 2026-10-03 | 1 | automated checks | 低 | Issue #9のshared log追記で新しい日付を末尾に置き、lint L8 warn1を検出した。 | 既存日付の降順を追記前に確認する候補 | OKF logの手動更新 | lintのL8と新規日付の位置を照合 | 未定（試行未開始） | 日付を先頭へ移して再lint error0/warn0。[Issue #9記録](state/journal/issue-9-repo-stop-hook.md)。恒久採用は未判断。 |
| IMP-0012 | 観測 | 2026-10-03 | 2 | automated checks | 低 | Issue21の新規比較fixtureにroot indexがなく失敗し、新規文書Actor語彙にlint警告が出た。 | fixture前提と既存テストscript対象を明示する候補 | 新規HTML表示テスト・OKF文書 | npm test/compatで追加名と件数、lint error0/warn0を確認 | 未定（試行なし） | [Issue21 worklog](state/journal/issue-21-backlog-progress.md)と[Issue #9記録](state/journal/issue-9-repo-stop-hook.md)。2026-10-04に実HTML hook fixtureの必須config不足を追加観測。修正確認済み、恒久採用なし。 |
| IMP-0001 | 観測 | 2026-09-06 | 1 | automated checks | 中 | T-0004の作業記録に、検査スクリプトの期待文言不一致による初回2回の失敗と、期待条件修正後の再実行成功が記録されている。 | 未定（期待条件を対象文書と同期する方法と、失敗履歴を保持する負担を次回同形式の検証で確認） | okf-devkitの文書契約・検証プローブ | 同形式の検証で、期待条件の不一致と再試行を対象版・出力つきで比較する | 未定（試行未開始） | T-0004 worklogから得た実作業の観測要約と根拠参照のみ。演習の入力・出力は保存していない。試行・改善効果・採用承認なし。 |
| IMP-0005 | 観測 | 2026-09-10 | 10 | automated checks | 中 | Node追加の初回検証でPowerShell文字コード・symlink起動を検出し、レビューでPythonのみ導入済みのhook優先順位回帰を検出した。 | 導入状態ごとの起動経路を互換テストへ含める候補 | 複数ランタイムのCLI/hookの実行環境 | Pythonのみ・Nodeのみ・開発checkoutとnpm依存の有無を分けて成功と終了値を確認 | 未定（改善試行は未開始） | [B-0007 worklog](state/journal/B-0007-node-runtime.md)。Issue #34 と #61 では、意図した実行先が継承された環境変数に左右されるケースを修正。恒久ルール採用・改善効果は未判定。 |
| IMP-0004 | 観測 | 2026-09-07 | 3 | automated checks | 中 | タスク単位の変更宣言を含む統合PRで、異なる比較元・重複・PR全体の未宣言によりCIがテスト前に停止した。 | 未定（今回のCI修正後、同様の統合で保持と検査を再確認する） | okf-devkitのタスク履歴を含むPR変更検査 | 同じPR base/headで宣言範囲・全対象・CI結果を比較する | 未定（改善試行は未開始） | 根拠: [PR #2 CI修正worklog](state/journal/PR-0002-ci-declarations.md)。本件修正と別プロジェクトへの改善効果・採用は区別する。Issue #58で保護対象へのrename旧名宣言漏れを検出・修正（[記録](state/journal/issue-58-layout.md)）。 |
| IMP-0003 | 観測 | 2026-09-06 | 1 | information access | 中 | 指定された `.venv\Scripts\python.exe` が通常権限ではプロセス起動に失敗し、同じ既存テストを昇格環境で再試行する必要があった。 | 未定（開始時の起動可否確認、実行不能の記録、許可された再試行の負担を次回Windows作業で比較） | okf-devkit Windowsローカルの既存テスト実行 | 通常権限と許可された再試行の対象版・終了状態・負担を記録して比較する。権限設定は変更しない | 未定（試行未開始） | 初回は実行不能、同じコマンドの昇格再試行は成功。環境改善効果・採用承認なし。根拠: 本worklogの `project-required` と再試行履歴。 |
| IMP-0009 | 観測 | 2026-10-03 | 4 | coding standards / review | 低 | Issue #11の独立reviewでlog接頭辞・commit参照不足とNode起動検知範囲の説明差を検出した。 | log書式とAPI保証範囲をreview時に現物照合する候補 | CLI変更の利用者文書・層別log | 独立二軸reviewと最終diffで文書契約を照合 | 未定（試行未開始） | Issue #83 と #102 で CLI の振る舞いと文書の差を追加観測。根拠と対処は詳細を参照。 |
| IMP-0014 | 観測 | 2026-10-03 | 1 | coding standards / review | 高 | 旧生成物退避の独立reviewで復元hash・receipt原子的保存とpartialcopy識別の不足を検出した。 | 障害境界ごとの復旧証拠を実装と注入テストで照合する候補 | Python/Node render cleanup | copy/unlink/receipt/restore各失敗で原本保持と記録を照合 | 未定（試行未開始） | [cleanup worklog](state/journal/issue-17-output-cleanup.md)。公開前に本件修正、恒久採用なし。 |
| IMP-0015 | 観測 | 2026-10-03 | 4 | automated checks | 高 | Windows の別表記で、文字列比較と実ディレクトリの同一性が食い違った。 | OS のパス別名と実体の同一性を CLI で照合する候補 | render cleanup、外部コードソース、終了 hook のルート境界 | 同じ実体を指す別表記と、別のディレクトリを指すパスを用意して CLI の判定を確認 | 未定（試行未開始） | [cleanup worklog](state/journal/issue-17-output-cleanup.md)・[Issue #61 worklog](state/journal/issue-61.md)。個別に修正し、恒久採用なし。 |

## 採用済み

次の条件を満たす採用済み項目はまだない。採用承認や改善効果をこのタスクの設置だけで作らない。

| ID | 状態 | 初回 | 回数 | 分類 | 重要度 | 症状 | 対処案 | 適用範囲 | 確認方法 | 期限 | 結果・反映先 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |

## 却下・廃止の履歴

却下・廃止したIDも再利用せず、後日同じ症状が再発した場合は元IDの詳細へ追記する。

| ID | 状態 | 初回 | 回数 | 分類 | 重要度 | 症状 | 対処案 | 適用範囲 | 確認方法 | 期限 | 結果・反映先 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| IMP-0019 | 却下 | 2026-12-26 | 1 | automated checks | 中 | 履歴から選択値だけが戻り一覧と食い違った。 | 全フォームの履歴遷移試験 | HTML の入力欄 | 戻る前後の値と一覧を比較 | 未定（試行なし） | [#130 記録](state/journal/130.md)。ナビに限定して回帰検査。 |
| IMP-0020 | 却下 | 2026-12-26 | 1 | coding standards / review | 低 | 深い階層の確認ラベルが横にはみ出した。 | 全画面で深い階層を検査 | HTML の階層表示 | 複数幅で横超過を実測 | 未定（試行なし） | [#130 記録](state/journal/130.md)。階層ナビの実画面で確認。 |
| IMP-0018 | 却下 | 2026-12-26 | 1 | automated checks | 中 | 配列の status が Node で文字列に変換され、別の文書にも循環の注意が出た。 | YAML の型を変えて比較する汎用検査 | 両 CLI の HTML | 注意の有無と既存リンクを実ファイルで比較 | 未定（試行なし） | [#133 作業記録](state/journal/133.md)。後継参照に絞って検査し、汎用化は見送る。 |
| IMP-0017 | 却下 | 2026-12-26 | 2 | automated checks | 高 | 索引の区切りと改行の組み合わせで原文消失や生成区間の重複を見逃した。 | 原文と更新後の差分を複数の表記で検証する共通検査 | 両 CLI の索引更新 | 一時ファイルで拒否時の全件不変と連続実行時の一致を確認 | 未定（試行なし） | [#135 作業記録](state/journal/135.md)。個別の回帰検査で対処し、汎用検査の追加は見送る。 |
| IMP-0016 | 却下 | 2026-11-29 | 1 | information access | 低 | Cloud の隔離演習で Codex CLI がモデルへの接続を拒否され、明示起動の実機結果を取得できなかった。 | 許可済みの環境で模擬 Issue 操作を使った実機演習を再確認する候補 | 開発用スキルの実機演習 | 明示起動と模擬ツールの呼び出し結果を照合 | 未定（試行未開始） | [Issue #98 作業記録](state/journal/issue-98.md)。評価枠 10 件は既存観測を優先し、環境に限られた単発の観測として記録。再発時に再評価する。 |
| IMP-0011 | 却下 | 2026-10-03 | 1 | automated checks | 低 | 自リポジトリdocs追加の手書きログで日付順warnとhashなしによるlog追記拒否を検出した。 | 最終確認にlintと対象範囲log実行を含める候補 | docs/ の変更履歴更新 | lint warn0とlog --writeの終了値・対象版を照合 | 未定（試行未開始） | [Issues 4 / 5 worklog](state/journal/issues-4-5-self-docs.md)。修正済み、恒久採用なし。  Priority rejection 2026-10-04: low one-off log ordering/hash omission corrected before completion, no recurrence/trial/adoption. Retain source and reevaluate this ID on recurrence; prioritize current viewer/hook and cleanup safety observations. |
| IMP-0002 | 却下 | 2026-09-06 | 1 | agent instructions | 低 | T-0004から引き継いだ `verify-report.md` の完了報告欄に、T-0006で解消すべき「retro手順が未設置なら」という古い分岐が残っていた。静的確認で検出し、完了前に現行手順への参照へ修正した。 | 未定（入口・config・verify-report・CONTEXTの状態文言を接続変更時に照合する方法を次回同種作業で確認） | okf-devkitのハーネス入口と手順文書 | 同種の接続変更で古い未設置分岐の残存を対象版・diff・参照検査で比較する | 未定（試行未開始） | 本タスクの必須修正として反映済み。再発防止効果・採用承認なし。根拠: 本worklogの静的確認と `verify-report.md`。 |
| IMP-0008 | 却下 | 2026-10-03 | 1 | automated checks | 低 | Issue #6の新規回帰テストが既存API引数とhelperのbundle固定に合わず初回検証で失敗した。 | 追加テストの呼出引数とcustom bundle対応を既存helperと照合する候補 | init shared log回帰テスト | default/custom bundleをPython/Nodeで検証 | 未定（試行未開始） | [Issue #6 worklog](state/journal/issue-6-shared-log.md)。テスト修正後Python170/Node12/互換7成功、恒久採用なし。 |


## 詳細

### IMP-0019 / IMP-0020

- [PR #142 の第1回レビュー](https://github.com/shirashu687/okf-devkit/pull/142#issuecomment-8097425553)で異なる2事象を初観測。操作イベントを伴わない履歴復元と、階層で幅が狭くなる場合を初回の画面確認から漏らしたと考えられる。
- IMP-0019 は未検証の項目が人間確認済みの一覧に混じるため中。IMP-0020 は狭い表示での読みづらさに限られるため低。いずれも両 CLI で修正前後を比較した。フォームごとに履歴の扱いが異なり、深さの影響も階層表示に限られるため、一律の検査を課す案はそれぞれ却下。評価中10件を維持、試行・採用なし。再発時は該当 ID で再評価する。

### IMP-0018

- [PR #140 の第1回レビュー](https://github.com/shirashu687/okf-devkit/pull/140#issuecomment-8088397908)で確認。既存の表示判定を流用し、変換前の型を検査しなかったと考えられる。通常の参照元にも誤表示が及ぶが原文は変わらないため重要度は中。
- 既存の索引更新とは別の事象。配列での誤判定を再現し、文字列に直した場合と旧版を含めて両 CLI で検査した。評価枠10件を維持し、表示項目ごとに許容する型が異なるため、この1件を根拠に共通検査を設ける案は却下。試行・採用なし。再発時は同じ ID で再評価する。

### IMP-0017

- [PR #138 の独立レビュー](https://github.com/shirashu687/okf-devkit/pull/138#issuecomment-8080134873)で判明した索引の境界検証不足を1件として記録。原因仮説は、字下げや版宣言の位置、特殊な空白、複数行設定と原文の改行差を別々に確認し、組み合わせを外していたこと。手書きの原文を失い得るため重要度は高。
- 初回 2026-12-26。パスの同一性や復旧処理とは別の事象。実ファイル更新で拒否時の全索引と連続更新後のバイト列を照合する回帰検査を追加した。評価枠10件は既存観測を維持。具体例を通常 CI で検査でき、共通検査を別に設ける根拠はこの1件に限られるため試行を見送り、再発時に同じ ID で再評価する。恒久採用なし。
- 2026-12-26 [第2回レビュー](https://github.com/shirashu687/okf-devkit/pull/138#issuecomment-8080688140)で再発。完全一致しない終端と手書きの水平線、既存 CR と追加 LF の連結を取りこぼした。曖昧な終端で事前停止し、両 CLI の実ファイル検査を組み合わせ表に拡張。索引関連74件が成功した。原文消失の影響は高く、今後も独立レビューで境界の解釈差を確認する。索引固有の原文・設定の組み合わせが対象のため、全コマンド共通の検査は引き続き見送る。


### IMP-0005

- 2026-12-26、独立事象10。[PR #146 のレビュー](https://github.com/shirashu687/okf-devkit/pull/146#issuecomment-8104042588)で本体 hook が別配置を読む事象を検出。入口とルートの依存だけを検査し、実際のソース・資産のリンクとより近い依存を考慮しなかったためと考えられる。正常終了でも旧版が混ざるため重要度は中。両シェルで生成前の拒否と出力保持を検査し、[作業記録](state/journal/144.md)に結果を残した。同じ実行経路の検証漏れとして1回加算し、観測を継続。試行・恒久採用なし。

- 2026-12-22、独立事象9。PR #125 のレビューで Git 差分の全角空白名を Python だけが除外した。NUL 区切り要素の空白除去が原因。未追跡時とコミット後の両 CLI の `check` 終了値・未カバー表示を実 Git で比較した。根拠は [#123 / #124 作業記録](state/journal/issue-123-124.md)。観測を継続。

- 2026-11-29、独立事象8: Issue #78 後続のレビューで、重複した `blocked_by` を Node.js 版は拒否し、Python 版は後の値を使うため、着手可能一覧が一致しなかった。後続機能の YAML 読み取りで重複キーを拒否し、比較テストに追加した。同レビューで判明した並行編集の循環は、両 CLI で同じロックを使って検証から保存まで直列化し、同時実行を比較テストに含めた。既存の検証境界を使い、恒久ルールや試行は追加しない。根拠は [Issue #78 後続 worklog](state/journal/issue-78-backlog-relationships.md)。

- 2026-11-29、独立事象7: Issue #78 のレビューで、Node.js 版が CR 改行の既存 Backlog Item を解析できず、Python 版の既存 CLI は PyYAML なしで起動できない回帰を検出した。Node.js は解析用の文字列だけを正規化し、Python は新コマンドを実行する場合にだけ依存を要求する。既存の実 CLI テストと、改行・完了日を両 CLI で照合する比較テストで確認する。既存の検証境界を使い、恒久ルールや試行は追加しない。根拠は [Issue #78 worklog](state/journal/issue-78-backlog.md)。

- 2026-11-29、独立事象6: Issue #62 の反映済み SHA の調査で、Git の NUL 区切りパスに含まれる CR を Python 版だけが改行に変換した。仕様・標準のレビューで検出し、両 CLI を実際の Git ツリーと照合して再現した。原因は Git 出力をテキストモードで読み取る際の改行変換。今回の対応は固定スナップショットの読み取りに限り元の改行を保持し、CLI 互換テストに同じパスを含めること。試行・恒久採用は行わない。根拠は [Issue #62 worklog](state/journal/issue-62.md)。

- 2026-11-28、独立事象5: 外部 Git の差分調査で、呼出し元のインデックス指定が選択済みリポジトリの状態取得にも渡ることを仕様reviewで検出。Issue #34 と同じく、継承した設定が別の実行先に作用した。文書側のインデックスを指定すると外部の `affected` が差分未確認を返すことを CLI で再現し、外部 Git の起動時にリポジトリ固有の環境変数を除いて修正した。複数実装の既存 CLI 比較に呼出し元の設定を含め、同じ外部差分が出ることを確認する。恒久ルールの採用判断なし。根拠は [Issue #61 worklog](state/journal/issue-61.md)。

- 2026-10-29、独立事象4: 導入先の終了hook実装で、adapter自体の起動前にGitルート取得やスクリプト起動が失敗すると終了コードが非ブロッキング契約から外れる可能性を統合前reviewで検出。launcher側の失敗処理を追加し、Gitなし・adapter欠落を検証した。複数製品のhook起動環境という元の適用範囲であり、前回のPowerShell/OS経路とは別作業の再発として1回加算する。原因は未確定。実イベントとWindowsは未検証。試行・恒久採用は行わず、候補は起動前後の失敗境界をOS別に検証する方法。根拠: [導入簡略化worklog](state/journal/issue-48-hooks-split.md)。

- Issue #34 observation (2026-10-04): independent review identified inherited npm configuration overriding fixture installation scope. This is a third independent environment-initialization boundary observation. Case-insensitive environment isolation and explicit temporary local/global prefixes were verified by a hostile-prefix sentinel; no real user-global modification occurred. No trial or permanent-rule adoption. Evidence: [worklog](state/journal/issue-34-github-distribution.md).

- 状態: 観測。初回2026-09-10、初回登録時は独立発生1回（現在は再発を含め6回）。B-0007の再試行は別回数に数えない。
- 事実・根拠: [B-0007 worklog](state/journal/B-0007-node-runtime.md)のnative初回失敗、互換比較、二軸reviewと修正確認。PowerShell 5.1によるBOMなしUTF-8の解釈、npm symlink経由のentry判定、Pythonのみ導入済みcheckoutの探索順に問題があった。
- 原因仮説: コマンド機能の移植に加えて導入状態の組合せも検証する必要があった。全環境を網羅できたとは扱わない。
- 分類・重要度: automated checks / 中。既存Python利用者のhookが失敗する回帰をレビューで検出した。
- 対処案・確認方法: 今回はASCIIのps1、realpathによるentry判定、開発Node候補の後順位化と回帰テストを追加。別のCLI拡張でも導入状態別テストが回帰を検出するか比較する候補。
- 試行・期限・判断: 改善試行は未開始で期限未定。恒久ルールの採用承認なし。CI全環境・他製品での効果は未確認。
- 結果: 本件の不具合を修正し、指摘の再レビューは解消。実行結果の正本はworklog。通常の開発依存取得で発生したネットワーク制限は許可済みの再試行で解消し、製品権限や制約は変更していない。

- 2026-10-04、独立事象2:PR #25 CI run37174713815のUbuntu Python3.11/3.13で、pwsh検出をWindows登録経路選択と同一視し、commandWindows内のpowershell起動が見つからずfixtureが失敗。Windowsローカルfocused成功では見つからないOS/runtime組合せ。登録テストをLinux POSIX/Windows PowerShell+cmdに分け、独立したpwsh adapterテストは維持。根拠は[Issue #9記録](state/journal/issue-9-repo-stop-hook.md)。複数runtime CLI/hookの導入状態・shell経路という元IDの範囲に一致し回数1→2。恒久ルール採用・試行・再発予防効果は未判定。評価10/10・試行0/3を維持。

### IMP-0001

- 状態: `観測`
- 初回 / 回数: `2026-09-06` / `1`
- 分類: `automated checks`
- 重要度: `中`。再試行を生じたが、成果物の誤報・回帰はこの観測から確認されていない。
- 事実: T-0004の作業記録に、検査スクリプトの初回2回がアサーション文言の不一致で失敗し、文書の実際の文言に合わせて修正した後の再実行で成功したことが残っている。これは一つの作業記録から得た一件の観測であり、別の権限差・並行変更の記録とは合算していない。
- 根拠: `harness/state/journal/T-0004-workflow-and-completion-contract.md` の「検証」「演習」「full retrospective（retro）判定」。台帳へ移したのは事実の短い要約と根拠参照だけで、T-0004や本タスクの演習入力・出力は保存していない。
- 原因: 期待条件のアサーションが対象文書の現行文言と同期していなかった可能性。原因は未確定であり、事実として扱わない。
- 対処案: 次回同形式の検証で、開始時に対象文書の期待条件を照合し、初回失敗と再試行を保持したまま負担と再発を確認する。具体的なファイル変更、期限、巻戻し方法は試行開始前に決める。
- 試行: 未開始。対象版、具体的差分、比較方法、期限、巻戻し条件が未定のため、試行へ進めていない。
- 判断: 人による採用承認なし。恒久ルール、上流スキル、必須制約、CIの変更へ直接反映しない。
- 結果・反映先: 実観測を評価中の台帳へ登録しただけ。改善効果、採用、撤去の実績はない。


### IMP-0002

- 状態: `却下`
- 初回 / 回数: `2026-09-06` / `1`
- 分類: `agent instructions`
- 重要度: `低`。完了前に検出・修正でき、影響範囲を確認できたため。
- 事実: T-0004から引き継いだ `verify-report.md` に、retro手順を未設置として扱う古い分岐が一箇所残っていた。T-0006の参照/scope静的確認で検出し、現行の `retrospective.md` への参照へ修正した。
- 根拠: 本worklogの初回 `stale-retro-wording` 確認と修正後の再確認。対象版は開始SHAからの作業ツリー。
- 原因: 先行タスクの接続文言が後続設置時に更新される境界を、既存手順全体の静的確認へ含めていなかった可能性。原因は未確定。
- 対処案: 次回同種作業で、入口・config・verify-report・CONTEXTの状態文言を同じ対象版で照合する。具体的な恒久ルールや自動化は試行前に決める。
- 試行: 未開始。今回の修正はT-0006の実装であり、効果を比較する期限付き試行ではない。
- 判断: 人による採用承認なし。今回の修正を恒久改善の効果として扱わない。
- 結果・反映先: 現行手順への参照を反映。再発防止効果は未確認。

- 2026-10-04: 優先順位による却下。T-0006で修正済みの低重要度・単発の古い分岐で、記録上の再発・試行・採用なし。cleanup安全境界IMP-0014/0015、ランタイム・文書検証観測IMP-0010/0012を優先する。元の根拠・初回・回数は保持し、同症状が再発したら元IDを再評価する。恒久ルールの採用・撤去ではない。

### IMP-0003

- 状態: `観測`
- 初回 / 回数: `2026-09-06` / `1`
- 分類: `information access`
- 重要度: `中`。必須テストの通常実行を阻害したが、既存権限内の許可された再試行で検証を完了できたため。
- 事実: 対象config指定の `.venv\Scripts\python.exe tests\run_all.py` は通常権限ではプロセス起動に失敗した。同じコマンドを許可された昇格環境で再試行し、155件・失敗0・エラー0で完了した。
- 根拠: 本worklogの `project-required` の初回実行不能、再試行、終了コード0の出力。設定や権限は変更していない。
- 原因: 実行環境の権限差の可能性。原因と恒久対処は未確定。
- 対処案: 次回Windows作業の開始時に指定venvの通常権限起動可否を確認し、不能なら4値で実行不能を記録したうえで、許可された再試行の条件と負担を比較する。
- 試行: 未開始。権限設定、CI、製品権限の変更は行わない。
- 判断: 人による採用承認なし。昇格再試行の成功を環境改善効果とは扱わない。
- 結果・反映先: 初回の実行不能と再試行成功を履歴へ保持。台帳は観測状態のまま。

### IMP-0004

- 状態: `観測`。初回 `2026-09-07`、回数 `1`。同じPRの再実行・再読は加算しない。
- 分類・重要度: `automated checks` / 中。CIの4環境でテスト本体へ到達できなかったため。
- 症状・根拠: [PR #2 CI修正worklog](state/journal/PR-0002-ci-declarations.md) のoriginal-ci/original-local。タスクごとのbaseを持つ宣言とPR全体の比較が混在し、base不一致・重複・未宣言を検出した。
- 原因: 固定SHAのCLI再現と複数タスクの一時Git再現で、比較用途の混同とPR全体宣言の不足を確認。なぜ初期設計時に統合確認が不足したかは未確定。
- 対処案・確認方法: 今回の利用者依頼に従ってタスク/PRのscopeを明示し、全差分の宣言を確認する。追加回帰・既存suite・実CIを同じ対象版で照合し、過去の記録を保持できることを確認する。
- 試行・期限: 改善試行は未開始。別作業での再発防止効果・比較対象・期限は未定であり、今回の修正成功を恒久改善の効果とは扱わない。
- 判断・結果: 本件の修正は利用者のCI不具合対応依頼による。改善候補の採用承認や別プロジェクトへ広げる承認はなく、観測状態に留める。結果は上記worklogを参照する。

## IMP-0010: logの日付順

- 症状・根拠: Issue #9で `docs/log.md` の2026-10-03節を末尾へ追加し、L8 warn1を検出した。既存2026-09-07節より前へ移し再lintはerror0/warn0。
- 原因仮説: 新規節の追記を末尾へ行い、docs規約の降順を適用していなかった。
- 分類・重要度: automated checks / 低。生成機能・公開物の変更には波及していない。
- 対処案・確認方法: 手動更新前に既存日付順を確認し、更新後lintのL8を照合する候補。今回の修正以外の試行・恒久規則は未開始。
- 状態: 観測1件。期限は試行未開始のため未定。判断待ちの採用・権限変更はない。

## 台帳更新の注意

- 同じ症状・適用範囲の独立した発生だけを `回数` に加算し、再読・再報告は加算しない。
- 期限、見直し日、採用可否が未定のときは理由と次の確認を残す。無回答や定時処理の不在を承認・処理済みとみなさない。
- 評価中10件または試行3件に達した場合、新規項目を黙って捨てず、重複統合・優先順位付け・根拠のある却下を行い、その履歴を残す。
- 実際の作業観測と演習データを混ぜない。演習はworklogに入力・期待結果・実際の出力・対象版を要約し、採否の回答が演習用ならその旨を明記する。

### IMP-0012

- 症状・根拠: [Issue21 worklog](state/journal/issue-21-backlog-progress.md)の検証履歴。新規compat fixtureがroot indexなしでENOENT、Actor machine:codexでwarn1。既存native scriptが単一file指定のため新規testを既存fileへ統合した。
- 原因仮説: initだけではroot indexを生成しない前提とActor表記をfixture/文書作成時に見落とした。成果物の回帰や誤った成功報告は確認されていない。
- 分類・重要度: automated checks / 低。テスト自身の不足と文書警告を実装完了前に解消。
- 対処案・確認方法: 必要なroot indexを明示しnpm test/compatで新規test名・pass数、lint error0/warn0を確認。恒久ルールの採用や試行は実施しない。期限未定（観測のみ）。

- 2026-10-04、独立事象2: Issue #9の新規実HTML hook fixtureにokf.ymlを用意せず、実CLIが設定なしを拒否してsh/ps1双方で失敗。組込みdefaults.ymlの初期コピーと不正YAML検査後の復元で修正し、focused5を作者・独立reviewer双方が成功確認した。entrypoint guard、Windows診断のUTF-8、Node依存の準備も同fixtureで修正。根拠は[Issue #9記録](state/journal/issue-9-repo-stop-hook.md)。
- 原因仮説:新規HTML fixtureの必須入力前提を設計時に列挙しなかった可能性。新規HTML表示テスト・OKF文書の前提不足という元IDの症状・適用範囲に一致するため統合。改善候補はfixture前提の明示（automated checks / 低）、確認方法はnpm ci後の実runtime生成・失敗fixtureとfocused/fullsuiteの照合。今回修正は確認済みだが、恒久ルール採用・改善試行・再発予防効果は未判定。観測の回数のみ1→2、評価10/10・試行0/3を維持。

### IMP-0009

- 症状: Issue #11の独立reviewで新規logにCreationとcommit参照がなく、Nodeがspawn以降の失敗を検知しないのにREADMEで起動失敗を広く説明していた。
- 根拠: Issue #11 worklogの二軸レビューと修正後確認。起動範囲の説明と実commit参照を修正。
- 原因仮説: lintがlog接頭辞・出典を強制せず、APIの開始とブラウザ表示を説明上混同した可能性。発生回数は今回の独立事象1回。
- 候補: coding standards / review、重要度低。log書式と起動API保証範囲を現物照合する。今回の独立レビューは不一致を検出し、誤った完了報告前に修正した。
- 状態: 観測、試行未開始、期限未定。恒久ルール追加や採用承認なし。

### 2026-10-04 導入案内での独立再発

- 根拠: [導入案内修正worklog](state/journal/release-install-guidance.md)。source e80fbc0のSpec reviewで、READMEのnpm ci復旧がglobalへも適用できる説明と、現在の文書が固定archive内READMEへ反映されない事実の利用者向け説明不足を検出した。
- 初回Issue #11の文書/API保証範囲不一致と同じcoding standards/reviewの対象として独立発生を1回加算し、合計2回。二つの指摘を一つのtask境界照合の事象として扱い、同じreviewの読み直しを再計数しない。初回の証拠と原因仮説はそのまま保持する。
- 修正: local/globalの復旧手段を区別し、immutable tgz内README旧版の制約をREADME/guideへ明記した。今回の修正成功を恒久改善の採用や効果と呼ばない。状態観測/試行未開始/期限未定は維持。

### 2026-11-28 sync の行番号での独立再発

- 根拠は [Issue #83 作業記録](state/journal/issue-83.md)。PR #100 の初回 head `057d9e5` で、引用符付きの `code_globs` を使うと、両実装の `sync` が行番号なしの L10 を表示した。仕様軸と標準軸で同じ現象を検出したため、1件として数える。
- 通常のキーで行番号を確認した時点で、有効な別表記の行番号を回帰テストに含めていなかった可能性がある。分類は coding standards / review、影響は修正する行の特定に限られるため重要度は低。ドラフトのレビューで合意仕様との差を特定した。
- 今回は両 CLI の出力を確認するテストを追加し、`sync` で引用符付きキーの行番号を取得できるようにする。観測は計3件。試行や恒久ルールの採用は行っていない。

### 2026-11-29 外部履歴に対する既存規約の適用での独立再発

- [Issue #102 作業記録](state/journal/issue-102-external-history.md) の初回実装 `907277f` では、外部 `stale` がワイルドカードでビルド出力を拾い、`doctor` がソース名付き `layer_map` を文書リポジトリのパスとして検査した。仕様軸と標準軸の指摘は、外部履歴に既存の CLI 契約を適用するときの照合漏れとして1件にまとめる。
- 既存の走査規則と設定の参照先について、初回の互換テストで両方を照合していなかった可能性がある。分類は coding standards / review、重要度は低。候補は新たな入力形式を追加する際に、同じ設定を読むコマンドの出力を実 CLI で検査すること。今回は両ランタイムの回帰テストを追加して修正した。評価枠と観測状態を維持し、試行期限は未定。

### IMP-0008

- 初回2026-10-03、回数1。同一作業のPython/Node追加テストを一つのAPI前提照合漏れとして記録する。
- 症状・根拠: [Issue #6 worklog](state/journal/issue-6-shared-log.md)の初回テスト失敗、修正、再試行。
- 原因: range引数とsnapshotのdocs固定を新規テストへ反映しなかった。
- 対処候補: helperと呼出契約を照合しdefault/custom bundle両方を実行。分類automated checks、重要度低（製品実装の回帰ではない）。
- 結果: 今回の不備修正後に既存suite成功。改善試行・恒久採用・効果は未判定。番号6/7は未統合npm作業の観測番号との衝突を避け予約扱いで飛ばした。

- 2026-10-04: 評価11件の統合時に優先順位で却下。元Issue #6のfixture API引数/helper bundle前提不一致は修正済みの低重要度・独立1回で、同scope再発の根拠がない。現行nav検証版混在IMP-0013、hook OS/runtime再発IMP-0005、HTML fixture再発IMP-0012、cleanup安全境界と中重要度観測を優先する。元ID/行/症状/初回/回数1/根拠/詳細は保持し、元IDへの再発追記・再評価を妨げない。恒久ルール採用や改善効果の証明ではない。評価10/10・試行0/3、却下履歴IMP-0002/0008。

### IMP-0014

- 初回2026-10-03、独立発生1回。複数レビュー指摘と同一作業の再確認を一つの復旧境界照合不足として記録する。main・未統合npm・他PRの番号との衝突を避けた。
- 症状・根拠: [cleanup worklog](state/journal/issue-17-output-cleanup.md)の独立review。復元前後hash確認とreceipt更新失敗/partialcopy後の識別が当初不足していた。実ユーザー生成物には実行せず、公開前に修正した。
- 原因仮説: 正常な退避と個別失敗のテストに対し、復旧中の二次故障と記録破損の境界が初期設計で不足した可能性。発生回数や恒久効果へ推測を転記しない。
- 候補: coding standards / review、重要度高。原本をunlinkする処理で復旧証拠が失われ得るため。copy/unlink/receipt/restore失敗を順序ごとに注入し、原本・hash・記録を両実装で照合する方法を候補とする。
- 結果: 今回は安全欠陥の修正を優先し、hash検証・全対象の事前planned記録・atomic receipt保存を実装。最終結果はworklog参照。これは期限付き改善試行の効果ではない。
- 状態・期限・判断: 観測、試行未開始、期限未定。恒久ルール追加・採用承認なし。次の同種変更で比較可能な境界と負担を確認する。

### IMP-0015

- 2026-12-22、独立事象4。PR #125 第2回レビューで、Linux の PowerShell 独自の行末処理とパス区切りの変換により、手動または生成コマンドから隣へ出力した。第1回の sh と異なる実行経路。両 CLI の Linux 互換テストで pwsh の生成コマンド・手動実行・双方の出力先を照合し、通常配置での成功も検査する。根拠は [#123 / #124 作業記録](state/journal/issue-123-124.md)。観測を継続。

- 2026-12-22、独立事象3。PR #125 のレビューで、末尾改行が消えるコマンド置換と内部リンクの解決で別プロジェクトが出力先になった。誤書き込みのため高。生成設定と手動経路の両方で、意図した対象と取り違える対象のどちらにも書かないことを検査した。根拠は [#123 / #124 作業記録](state/journal/issue-123-124.md)。試行・恒久採用なし。

- 初回2026-10-03、独立発生4回。receipt故障のIMP-0014とは症状・適用範囲が異なるため別ID。mainと未統合npmに同IDなしを確認。
- 事実・根拠: [cleanup worklog](state/journal/issue-17-output-cleanup.md)。011ae5eのCI確認中、親の追加点検でWindowsのdocs/DOCSや末尾dot/spaceが別lexical rootでも同じ実ディレクトリを指し、新出力を旧生成物として退避し得ることを確認。独立reviewもP1と確認。
- 原因仮説: パスのlexical比較とOS実体の同一性の差が初期fixtureに含まれなかった可能性。Node拒否fixtureのsnapshotもdocsだけを既定対象としていたため、old/new生成物まで確認するよう拡大した。
- 候補・重要度: automated checks / 高。旧新の分離という安全条件に直結する。OS固有の別名、同一実体、manifestの大小文字重複をCLI check/実行双方と全fixture snapshotで検証する候補。
- 本件対応: Windows path比較、末尾dot/space拒否、実体alias/入れ子拒否、case-only manifest重複拒否、全fixture不変検証を追加。実ユーザーの生成物では実行していない。
- 2026-11-28、独立事象2: PR #99 の Windows CI で、短縮名の一時領域に置いた外部リポジトリのルートが拒否された。短縮名が Git の返す通常表記と一致しないことをローカルで再現。実体の同一性を比較する修正と、デバイスパスを使う公開 CLI の回帰テストを追加した。根拠は [Issue #61 worklog](state/journal/issue-61.md)。
- 状態・期限・判断: 観測、試行未開始、期限未定。評価9/10、試行0/3、採用0。今回の安全修正を恒久改善効果や採用承認へ読み替えない。最終検証はworklog/PRの最新SHA参照。

### IMP-0011

- Priority rejection 2026-10-04: low resolved one-off, no recorded recurrence/trial/adoption; retain all original evidence and reconsider same ID if recurring.

- 状態: 却下（2026-10-04）。2026-10-03 の1作業における同一ログ更新、再検査を独立発生として増やさない。
- 事実: sharedログの最新日付を末尾に足しlint L8 warn1。日付順を修正後warn0。各層の手書きエントリがhashなしのため、baseline未設定でlog --writeは書込を中止した。実装コミット036d60aのhashを記録後、4層すべて「追記すべき変更なし」でexit0。
- 原因仮説: 手書きログ作成時にlint規則とlogの二重追記防止契約を一緒に確認しなかった可能性。
- 候補: automated checks / 低。文書履歴に限定、通常検査で検出し修正済み。対象範囲のlog実行とlint確認を併用する候補で、恒久ルールは採用しない。
- 未確認: CIと独立reviewはworklogで別に記録する。試行なし、採用判断待ちなし。

### IMP-0004: Issue #58 の追加観測（2026-10-29）

- 症状・根拠: commit前の削除+未追跡検査は成功したが、2e2fe55/e833913後のrename検出で旧scripts/release-guards.test.mjsの宣言欠落によりtask/PR検査が失敗。Issue #58 worklogの最終検査欄を参照する。
- 原因仮説: commit前の状態を最終rename差分と同じと扱い、保護対象へ入るrenameの旧名を一覧から漏らした可能性。チェックの分類自体は維持する。
- 分類・重要度: automated checks / 中。公開・CI前の必須検査で検知できるが、宣言不備はPR検証を停止させる。同一範囲不一致の独立発生を1回加算し、再試行回数は加算しない。
- 対処案・確認方法: 最終commit差分でrename両端とtask/PR scopeを照合する候補。今回は旧名を追加して両scopeを再実行する。状態は観測、試行未開始・期限未定を維持し、恒久採用や効果を推定しない。

### IMP-0004: PR #95 の追加観測（2026-11-28）

- [PR #95 の初回CI](https://github.com/shirashu687/okf-devkit/actions/runs/46098159613) では、依存更新の保護対象2件にPR宣言がなく、Pythonの全4ジョブがテスト前に停止した。比較元更新後の宣言と検証は [作業記録](state/journal/PR-0095-markdown-it.md) を参照する。
- PR差分全体の宣言不足の独立発生として1件を加算する。対処は最終差分とPR宣言の照合。試行・採用は行っていない。
