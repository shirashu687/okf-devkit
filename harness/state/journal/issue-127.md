# #127 Windows の sh 直接起動と通常 CI の検証

2026-12-22 15:43 UTC 開始。Codex、shirashu687/okf-devkit、fix/windows-sh-hook-127。開始時の main は `221cfe3e29cb24145888ad9e30a68225ae9522a9`。新しい worktree の git status は差分なし。台帳は評価中10件、試行なし。対象と完了条件は [#127](https://github.com/shirashu687/okf-devkit/issues/127)。版、タグ、公開資産、配布実行は対象外。

[配布 CI](https://github.com/shirashu687/okf-devkit/actions/runs/51098002319) の Windows 3.11 と 3.13 で実ラッパーの sh 起動が失敗。Python の str(Path) は Windows の区切りを使う。通常 CI の Python ジョブは npm 依存がなく、このテストがスキップされる。通常 CI にも同じ依存導入を加え、既存の絶対パスによる再実行と厳格・advisory の失敗検査を残す。両 CLI の入れ子と worktree でも正しい HTML だけが生成されることを確認する。

## 原因と変更

Windows から sh に引数で渡すネイティブ形式は有効だが、ラッパーは最後のスラッシュからファイル名を取り除くため、バックスラッシュだけの絶対パスではファイル自体に cd していた。生成設定が Git から得るスラッシュ区切りのパスや PowerShell の経路と区別する。リポジトリと両 CLI 用の雛形で、uname で MSYS / MinGW / Cygwin を判別し、ディレクトリを取り出す前に区切りを揃える。パスの再評価や Git ルートへのフォールバックは行わない。

- 仕様の確認では、元の Windows 絶対パスでの2回の生成と不正な設定時の失敗、相対指定、入れ子、linked worktree、別プロジェクトの無変更、リンク拒否を対象とした。POSIX での同名ディレクトリの混同を避け、既存の改行・引用・PowerShell の検査を維持する。
- 標準の確認では、通常 CI の Python ジョブに配布時と同じ npm 依存導入を加え、個別結果を表示する。Actions で依存やシェルが欠ければ失敗する。ローカルの Python 単独開発は維持する。保護対象3ファイルを宣言。変更検査は宣言の照合であり、人による承認の代替にはならない。
- 終了 hook 手順、CI 説明、CLI と scaffold 層の履歴を更新。導入・移行の手順や CLI 引数、ADR、構成、描画仕様の変更はない。既存の履歴を保持し、log の dry-run に対応する5件を手動反映した。

## 検証

- [テスト先行の CI](https://github.com/shirashu687/okf-devkit/actions/runs/51099882599) で Windows 3.11 と 3.13 がともに修正前の 12 行目で失敗。依存なしの隔離検査でも GITHUB_ACTIONS=true でスキップせず失敗した。
- Linux で sh の引数と uname の応答を模した切り分けでは、絶対・相対とも修正前に終了値1、修正後は対象の HTML を生成して終了値0。Windows 実機の検証は PR CI で行う。
- Linux の実ラッパー Python 5件、対象互換14件が成功。Node.js 24.24.0、Python 3.12 の既存仮想環境、pwsh 7.4.13 を使用。npm ci --ignore-scripts の後、Python 全276件中4件、Node 全33件中2件スキップ、release 14件、package 3件、いずれも失敗0。
- 隔離した npm pack と wheel 導入先で雛形が一致。両 CLI の生成した sh と PowerShell で通常と linked worktree の HTML を確認。公開 v0.3.0 からの手動移行と復旧も両 CLI で成功。検査用の版は変更していない。実製品のイベント発火は未実行。
- 両 CLI で lint 0/0、index、HTML 43ページ、log 残件0。追加の check --base は鮮度要確認で終了値1、未カバーなし。最終件数・最終 head・Windows の結果は [PR #128](https://github.com/shirashu687/okf-devkit/pull/128) に記録する。
- 手元の初回 test:compat は既存仮想環境の旧メタデータで Python が 0.1.0 を返し、版の照合1件が失敗。この作業ツリーで wheel を作成して生成した 0.3.1 のメタデータと src を参照し、対象1件の再実行が成功。テスト・依存指定・共有仮想環境はこのために変更していない。全件の再確認結果は PR に記録する。

retro では配布と通常 CI の依存差による見落としを確認。既存の IMP-0005 に関連し、今回の通常 CI で実行条件を揃えた。恒久規約や台帳の変更はない。次は独立レビュー。版更新と配布は別工程。


## Windows の追加検証

[最初の修正後の CI](https://github.com/shirashu687/okf-devkit/actions/runs/51101341811) では Python 4ジョブの実ラッパー検査がすべて成功。Linux 互換102件と Windows のジャンクション拒否も成功したが、Windows の入れ子に追加した sh の直接実行で両 CLI が失敗した。記号を含むパスで Git Bash の /c/Users/... が C:\c\Users\... と解釈され、Node は CLI、Python は --root を見つけられなかった。リンク検査の後に Windows 上で対象と主 worktree の両方を cygpath -m でドライブ付きの表記に変換する。テストの入力と期待は変更しない。


Linux の Node 単独検査で、Git と Node のディレクトリだけを PATH に入れた場合に uname を見つけられず失敗した。POSIX の command -p で標準の検索パスから取得し、同じ検査で成功した。依存やテスト条件は変更していない。

## 第1回レビュー後の検証

2026-12-22 20:14 UTC、[レビューの2件](https://github.com/shirashu687/okf-devkit/pull/128#issuecomment-7966058075) に対応。開始 head は `bccd9ec2116ee5fc638e4f55cffd0bd05e808be5`、作業ツリー差分なし。PR 全体の比較点は変更なし。台帳は試行なし。版・配布処理・タグは対象外。

- 仕様側では Git Bash 起動後に PATH を Git・Node のディレクトリに絞り、tr と cygpath が通常の PATH にないことを検査してから /usr/bin/sh を直接起動。絶対・相対・スラッシュ区切りの指定、子と linked worktree、両 CLI と他サイトの無変更を確認する。変換は uname と同じ command -p で行い、失敗時は別のパスへ切り替えない。
- ファイル名だけの起動は .okf/hooks 内の通常ファイルに限定し、別の場所のコピーで親を選択しないことも検査する。Linux では変更前に両 CLI で cd の失敗を再現。修正後は sh と bash の両方でファイル名と ./ 指定が成功。Linux で Windows 分岐を模した切り分けでも旧版の tr 探索失敗、修正後に tr または cygpath を失敗させると HTML を生成せずに終了値1になることを確認。
- 標準側では実ラッパーと雛形の一致、既存検査の維持、検査追加の宣言、手順と log の更新を確認。対象互換14件成功。Windows 実行・全件と最終 head の結果は PR に記録する。今回の2件に伴う台帳や恒久ルールの変更はない。

## 第2回レビュー後の診断改善

[第2回の P3](https://github.com/shirashu687/okf-devkit/pull/128#issuecomment-7966757134) に対応。開始時の head は `8f109467cabf985c1b36ee58a727caff92b7e37a`、差分なし。Linux で linked worktree のファイルを主側の同じ sh へのリンクにし、両 CLI で終了値1・4か所の HTML 未生成・標準エラーだけ空を再現。拒否条件は維持し、両ラッパーに同じ診断を追加して対象2件成功。起動前に元のパスが失われる制約を手順に追記。既存テストの条件は変更せず、保護対象の宣言を更新。全件結果は PR に記録する。
