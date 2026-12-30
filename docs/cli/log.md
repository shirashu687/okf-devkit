# 変更履歴 — cli

<!-- `okf log --write` が git 履歴からここに追記する。書式は /CONVENTIONS.md §7 を参照。 -->

## 2026-12-30
- **Creation** affected --format json v1 に実効 SHA・全一致根拠・比較診断を追加。 ([#134](https://github.com/shirashu687/okf-devkit/issues/134), `97851ad`)

## 2026-12-29
- **Update** gitlink 配下の属性照会と sparse checkout での誤判定を防止。 ([#131](https://github.com/shirashu687/okf-devkit/issues/131), `4c08163`)
- **Update** affected --json で比較範囲、候補、未検証理由を出力。 ([#131](https://github.com/shirashu687/okf-devkit/issues/131), `28cee67`)
- **Update** 選択した外部 Git の出典に対応し、未調査のソースを案内。 ([#131](https://github.com/shirashu687/okf-devkit/issues/131), `d3c52cd`)
- **Update** OKF 0.3 の出典変更をローカルで逆引き。 ([#131](https://github.com/shirashu687/okf-devkit/issues/131), `6657dd1`)
- **Update** 一覧と status --ready の一致、検索・進捗・ラベルの組み合わせを試験。 ([#115](https://github.com/shirashu687/okf-devkit/issues/115), `08a1676`)

## 2026-12-27
- **Update** 文書だけの PR は両 CLI の出力比較を Ubuntu に集約し、配布 README と原稿を照合する。 ([#149](https://github.com/shirashu687/okf-devkit/issues/149), `6ae32b3`)

## 2026-12-26
- **Update** 本体の hook で実装と描画資産のリンクや、ルートの依存より先に見つかる同名パッケージを検出する。 ([#146](https://github.com/shirashu687/okf-devkit/pull/146), `b98cb2b`)
- **Update** 本体の終了 hook と文書 CI で作業中の checkout を使い、別 worktree や導入版との競合を検査する。 ([#144](https://github.com/shirashu687/okf-devkit/issues/144), `9b03125`)
- **Update** 共有 JS の検索試験で、操作イベントなしに条件が復元された場合の件数と表示を検査する。 ([#142](https://github.com/shirashu687/okf-devkit/pull/142), `2a0f825`)
- **Creation** 両 CLI で概念の確認状況と個別バッジの一致、検索との併用、旧版の互換性を検査する。 ([#130](https://github.com/shirashu687/okf-devkit/issues/130), `37ca7fb`)
- **Update** 文字列以外の status で注意が出ず、既存のリンクとバッジを保つことを両 CLI で検査する。 ([#140](https://github.com/shirashu687/okf-devkit/pull/140), `916ad1a`)
- **Creation** 後継参照の注意表示と、従来の警告件数・終了値の維持を両 CLI で検査する。 ([#133](https://github.com/shirashu687/okf-devkit/issues/133), `ab2ebe1`)
- **Creation** 両 CLI でバンドル概要の表示対象、H1 の重複回避、エスケープを検査する。 ([#135](https://github.com/shirashu687/okf-devkit/issues/135), `9c03d80`)
- **Update** 空白付きの索引終端で手書き部分を消さないようにし、YAML 文書終端と単独 CR の扱いを両 CLI で揃えた。 ([#138](https://github.com/shirashu687/okf-devkit/pull/138), `ad1879e`)
- **Update** 曖昧な索引の区切りを拒否し、複数行マーカーの増殖を防ぐ。 ([#135](https://github.com/shirashu687/okf-devkit/issues/135), `b4131a5`)
- **Update** 索引の自動生成マーカーを本文だけで判定し、YAML の原文を保護する。 ([#135](https://github.com/shirashu687/okf-devkit/issues/135), `73b0343`)

## 2026-12-23
- **Update** Node.js と Python の配布版を 0.3.2 に揃え、[サブディレクトリと Windows の修正、更新・復旧の案内](/project/releases/v0.3.2.md)を収録した。 (`b7c7a45`)

## 2026-12-22
- **Update** sh のファイル名起動でシンボリックリンクを拒否する理由を標準エラーに表示する。 ([#127](https://github.com/shirashu687/okf-devkit/issues/127), `a8d7542`)
- **Update** Git Bash で Git と Node のディレクトリだけを PATH に残した起動と、hooks 内でのファイル名起動を両 CLI で検査する。 ([#127](https://github.com/shirashu687/okf-devkit/issues/127), `1ef54cc`)
- **Update** Windows 形式の絶対・相対パスを直接渡した sh ラッパーで、対象のプロジェクトに HTML を生成できるようにした。 ([#127](https://github.com/shirashu687/okf-devkit/issues/127), `5b9445f`)
- **Update** 通常 CI でも配布時と同じ Node 依存を導入して実ラッパーの起動を検査する。 ([#127](https://github.com/shirashu687/okf-devkit/issues/127), `34c719a`)
- **Update** Node.js と Python の配布版を 0.3.1 に揃え、[Git ルートより下のプロジェクトの変更検知と終了 hook の修正](/project/releases/v0.3.1.md)を収録した。 ([#125](https://github.com/shirashu687/okf-devkit/pull/125), `b00946f`)
- **Update** POSIX でバックスラッシュを含むプロジェクトの PowerShell の制約を init と doctor が警告するようにした。 ([#124](https://github.com/shirashu687/okf-devkit/issues/124), `05d476d`)
- **Update** 初回 init の自動探索で Git ルート名の末尾の空白や改行を保持するようにした。 ([#124](https://github.com/shirashu687/okf-devkit/issues/124), `15aa010`)
- **Update** init と doctor が改行やリンクを含む危険な hook 配置を警告し、内部リンク経由の初期化を中止するようにした。 ([#124](https://github.com/shirashu687/okf-devkit/issues/124), `5d5207b`)
- **Update** Python 版でコミット後も全角空白だけのファイル名を検出するようにした。 ([#123](https://github.com/shirashu687/okf-devkit/issues/123), `be8948a`)
- **Update** init と upgrade で同じプロジェクト相対位置から終了 hook を組み立て、旧ラッパーの混在を検出するようにした。 ([#124](https://github.com/shirashu687/okf-devkit/issues/124), `394eca8`)
- **Update** Git ルートより下のプロジェクトで、変更候補・履歴・鮮度・sync の判定範囲を揃えた。 ([#123](https://github.com/shirashu687/okf-devkit/issues/123), `daa5a25`)

## 2026-12-12
- **Update** 開発版と公開版の区別、雛形の選択順と移行・復旧手順を明記した。 ([#113](https://github.com/shirashu687/okf-devkit/issues/113))

## 2026-12-11
- **Update** 読み取り点検 check を追加し、変更候補・未カバー・規約・目次・HTML・鮮度をまとめて確認できるようにした。 ([#111](https://github.com/shirashu687/okf-devkit/issues/111))

## 2026-11-29
- **Creation** ファイル型 Backlog の依存先、親、ラベルを扱い、着手可能一覧と既存表記の移行を追加した。 ([Issue #78](https://github.com/shirashu687/okf-devkit/issues/78), `487e588`)
- **Creation** Python・Node.js の `backlog set` で進捗と完了日を変更し、明示的な `--index` で索引も更新できるようにした。 ([Issue #78](https://github.com/shirashu687/okf-devkit/issues/78), `75ec18c`)
- **Update** 外部コードソースの Git 履歴を stale と log で使う。 (`907277f`)

## 2026-10-29
- **Update** Node本体をsrc/nodeへ集約し、node/cli.mjsの互換入口と配布時の資産参照を保持した。Release guardテストをtests/nodeへ移し、構成ガイドを追加した。 ([#58](https://github.com/shirashu687/okf-devkit/issues/58), `2e2fe55`)
- **Update** 初期化時に終了hookを用意し、既存の設定とignoreを保持する（#48、`9299ac6`）。

## 2026-10-04
- **Update** refactor: split parser and live compatibility facade from CLI entry。 (`f8b08d9`)

- **Update** 更新済み親のmain案内とGit/model/YAMLを保持して残る7コマンドを統合し、全10コマンドの所有元分離と履歴を保持した。 (`b933cca`)
- **Update** refactor: extract init command with explicit scaffold ownership。 (`32499d7`)
- **Update** refactor(cli): extract sync with explicit gate state and legacy callbacks。 (`855b9be`)
- **Update** refactor(cli): extract render while retaining cleanup and factory owners。 (`8a1c814`)
- **Update** refactor(cli): extract status with explicit document factory root。 (`fa07d1d`)
- **Update** refactor(cli): extract safe new document and backlog command。 (`51e8d95`)
- **Update** refactor(cli): extract affected with explicit-root Git lookup。 (`c70eb7b`)
- **Update** refactor(cli): extract stale with invocation-owned Git cache。 (`17e090c`)
- **Update** 更新済みGit/model/YAML親とmainのhelp・AI案内へindex/log/lintの3コマンド分離を統合し、明示root・旧callback・Finding・テスト・両履歴を保持した。 (`4f38b74`)
- **Update** refactor(cli): extract lint command with bundle-owned paths。 (`60b9b89`)
- **Update** refactor(cli): extract log command with explicit Git root。 (`e21a724`)
- **Update** refactor(cli): extract index command with explicit project root。 (`25a9a05`)
- **Update** 更新済みモデル/YAML親とmainのhelp・AI案内を通常mergeし、Git分離・root/cache・旧runner契約と両側の既存テストを保持。 (`7171733`)
- **Update** refactor: extract explicit-root Git helpers with legacy adapters。 (`d1fd3c9`)
- **Update** 更新済みmain・YAML親と明示rootのDoc/configモデルを統合し、AI案内・help・既存constructor・型・root別cache・両変更履歴を保持した。 (`b0f350b`)
- **Update** Doc/frontmatterとBundle/configを明示repo_rootのモデルへ分離。旧CLI constructor・Doc型・root別cache・YAML所有者と同梱defaultsを保持した。 (`0fd9627`)
- **Update** Integrated the updated pure-helper parent and AI operation/help guidance with YAML ownership extraction; retained normal-owner/legacy-adapter tests and all historical records. (`92f7870`)
- **Update** mainのAI操作案内・helpとCLI共通helper分離を統合し、双方の仕様・テスト・生成案内・変更履歴を保持した。 (`b0d938c`)
- **Update** Python/Nodeのコマンド別helpを揃え、newのhelpを副作用なく利用可能にし、日常の書込・診断判定を既存仕様へ接続した。 (`33b2311`)
- **Update** YAML解析・内蔵subset・serializerをyamlioへ分離し、通常Doc/configの実ownerと旧CLI直接呼出しadapterを区別した。backend差替え・実PyYAML不在・例外identityの回帰を維持する（Issue #12 stage2、`e27a64d`）。
- **Update** Extracted pure CLI helpers with stable exception/exports and fixed root/repeated-main Git cache boundaries; updated affected implementation references. (`8981af1`)
- **Update** 本体の npm 公開を抑止し、指定版導入と実 tgz 検証・同一配布物の PR CI を追加。CLI 実装と既存テストは保持（Issue #34、`a043c6c2`）。
- **Update** CLI分割設計のmain本文・docs CIとadvisory終了hookの所有境界を補足した。 (`e5ec5a0`)
- **Update** CLI分割設計に、mainの状態別Backlog表示とcleanupの所有境界を補足した。 (`8c5085e`)
- **Update** repo終了hookの実shell起動、入力非実行、実HTML連続生成と不正設定のstrict/advisory終了値を検証する5テストを追加した（Issue #9、`4f2663a`）。
- **Update** Backlogを状態別リスト中心にし、任意カンバンと表示検索・検索前の開閉復元・設定済み補助情報を追加。 (`9e49dba`)

## 2026-10-03
- **Update** CLI分割設計の初回調査SHAを明示し、mainの出力整理module・安全条件・cleanup検証との接続を補足した。 (`b6baac0`)
- **Update** CLI分割の可変状態・互換interfaceと段階的移行を調査した。 ([Issue #12](https://github.com/shirashu687/okf-devkit/issues/12), `2c6eeea`)
- **Update** new doc の4必須型、複数の --code-globs、生成後の本文補完と index → lint の手順を現行仕様へ合わせた。 (`189eae4`)
- **Creation** 自リポジトリの実装根拠を持つ本文ドキュメントを追加。 (#4, `036d60a`)
- **Creation** feat(render): add hierarchical navigation and source metadata。 (`9162553`)
- **Creation** feat(render): show read-only backlog progress overview。 ([#21](https://github.com/shirashu687/okf-devkit/issues/21), `831bb59`)


- **Update** Windowsの旧新出力別名・曖昧パスとmanifest重複を整理前に拒否し、正規化前検査を追加。 (`8359662`)
- **Update** render --cleanup-fromの計画表示・明示整理とhook拒否をPython/Nodeで追加。 (`59a0bb5`)
- **Update** render CLI の既定出力を_siteへ変更し、--outputで従来配置を選べるようにした。check/hook/openとinitのignore案内を新既定に合わせた。 (`bde6d3e`)

- **Creation** render --open を追加。生成先のトップページを開き、check / hook 時は起動しない。 (`a731462`)

- **Creation** new doc に根拠コードの --code-globs 指定を追加し、必須型の生成に要求。relatedを空で生成し、H1直後の空行を保持。 (`be22026`)


## 2026-09-10
- **Creation** feat: add Python-free Node.js CLI。 (`41f58f1`)

## 2026-09-07
- **Update** 共通ハーネスを導入し、固定配布版へ移行。 ([#2](https://github.com/shirashu687/okf-devkit/pull/2), `c14025a`)

## 2026-08-25
- **Creation** feat: OKF v0.2 バンドル運用CLIとして初期実装。 (`1faf59d`)
