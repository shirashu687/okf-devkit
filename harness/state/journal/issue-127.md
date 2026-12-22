# #127 Windows の sh 直接起動と通常 CI の検証

2026-12-22 15:43 UTC 開始。Codex、shirashu687/okf-devkit、fix/windows-sh-hook-127。開始時の main は `221cfe3e29cb24145888ad9e30a68225ae9522a9`。新しい worktree の git status は差分なし。台帳は評価中10件、試行なし。対象と完了条件は [#127](https://github.com/shirashu687/okf-devkit/issues/127)。版、タグ、公開資産、配布実行は対象外。

[配布 CI](https://github.com/shirashu687/okf-devkit/actions/runs/51098002319) の Windows 3.11 と 3.13 で実ラッパーの sh 起動が失敗。Python の str(Path) は Windows の区切りを使う。通常 CI の Python ジョブは npm 依存がなく、このテストがスキップされる。通常 CI にも同じ依存導入を加え、既存の絶対パスによる再実行と厳格・advisory の失敗検査を残す。両 CLI の入れ子と worktree でも正しい HTML だけが生成されることを確認する。
