# 変更履歴 — scaffold

<!-- `okf log --write` が git 履歴からここに追記する。書式は /CONVENTIONS.md §7 を参照。 -->

## 2026-12-29
- **Update** 生成する操作ガイドに出典の調査・未確認範囲の報告を追加。 ([#131](https://github.com/shirashu687/okf-devkit/issues/131), `28cee67`)

## 2026-12-22
- **Update** sh のファイル名起動でシンボリックリンクを拒否する理由を標準エラーに表示する。 ([#127](https://github.com/shirashu687/okf-devkit/issues/127), `a8d7542`)
- **Update** Git Bash の標準パスから変換ツールを呼び出し、対象の .okf/hooks 内ではファイル名だけの手動起動にも対応した。 ([#127](https://github.com/shirashu687/okf-devkit/issues/127), `a41b7d8`)
- **Update** Git と Node だけの PATH でも sh の OS 判定に必要な uname を標準検索パスから呼べるようにした。 ([#127](https://github.com/shirashu687/okf-devkit/issues/127), `57f564d`)
- **Update** Git Bash で記号を含むパスが誤ったディレクトリとして解釈されないよう、CLI に渡すパスにドライブを明示した。 ([#127](https://github.com/shirashu687/okf-devkit/issues/127), `db321b0`)
- **Update** Windows 形式の絶対・相対パスを直接渡した sh ラッパーで、対象のプロジェクトに HTML を生成できるようにした。 ([#127](https://github.com/shirashu687/okf-devkit/issues/127), `5b9445f`)
- **Update** PowerShell が Git ルート末尾の CR や POSIX のバックスラッシュを誤解釈した際に別プロジェクトへの出力を防いだ。 ([#124](https://github.com/shirashu687/okf-devkit/issues/124), `05d476d`)
- **Update** 終了 hook と手動ラッパーで改行やリンクによる別プロジェクトへの HTML 出力を防いだ。 ([#124](https://github.com/shirashu687/okf-devkit/issues/124), `5d5207b`)
- **Update** プロジェクトの位置に合わせて終了 hook を生成し、現在の worktree の該当プロジェクトに HTML を書き込むようにした。 ([#124](https://github.com/shirashu687/okf-devkit/issues/124), `394eca8`)
- **Update** 配布する執筆規約で、ローカルのパスはプロジェクトルートを起点にすると明記した。 ([#123](https://github.com/shirashu687/okf-devkit/issues/123), `daa5a25`)

## 2026-12-12
- **Update** 初期配置を Backlog 用の雛形に絞り、通常文書には同梱雛形を使用。全展開は --templates で選択できる。 ([#113](https://github.com/shirashu687/okf-devkit/issues/113))

## 2026-12-11
- **Update** エージェント登録を明示選択にし、概要の初期状態を draft に変更した。 ([#111](https://github.com/shirashu687/okf-devkit/issues/111))

## 2026-10-29
- **Update** Nodeの初期化実装をsrc/nodeへ移し、共有雛形と既存hookの起動パスを維持した。 ([#58](https://github.com/shirashu687/okf-devkit/issues/58), `2e2fe55`)
- **Update** 初期設定と自己完結する操作案内を簡潔にした（#49、`2487f78`）。

## 2026-10-04
- **Update** 更新済み親の目的別AI案内を保持し、Git helper分離とinit/scaffoldの生成契約を統合。 (`7171733`)
- **Update** Git helper分離後もinit/scaffold生成入口を維持する記録を更新。 (`d1fd3c9`)
- **Update** mainのAI操作案内・helpとCLI共通helper分離を統合し、双方の仕様・テスト・生成案内・変更履歴を保持した。 (`b0d938c`)
- **Update** 生成するAI向け入口を目的別の短い案内へ整理し、未カバー文書とsync/logの診断、既存ファイル保持を明記した。 (`33b2311`)
- **Update** Extracted pure CLI helpers with stable exception/exports and fixed root/repeated-main Git cache boundaries; updated affected implementation references. (`8981af1`)

## 2026-10-03
- **Creation** 自リポジトリの実装根拠を持つ本文ドキュメントを追加。 (#4, `036d60a`)
- **Update** AI向けに旧HTML整理の計画確認・未知生成物保持・退避復元とignore設定を案内。 (`59a0bb5`)
- **Update** render CLI の既定出力を_siteへ変更し、--outputで従来配置を選べるようにした。check/hook/openとinitのignore案内を新既定に合わせた。 (`bde6d3e`)

- **Creation** new doc に根拠コードの --code-globs 指定を追加し、必須型の生成に要求。relatedを空で生成し、H1直後の空行を保持。 (`be22026`)

- **Update** fix: align init shared log with configured path。 ([#6](https://github.com/shirashu687/okf-devkit/issues/6), `4c951ec`)

## 2026-09-10
- **Update** Merge pull request #3 from shirashu687/codex/node-runtime。 (`2139a79`)
- **Creation** feat: add Python-free Node.js CLI。 (`41f58f1`)

## 2026-09-07
- **Update** 共通ハーネスを導入し、固定配布版へ移行。 ([#2](https://github.com/shirashu687/okf-devkit/pull/2), `c14025a`)

## 2026-08-25
- **Creation** feat: OKF v0.2 バンドル運用CLIとして初期実装。 (`1faf59d`)
