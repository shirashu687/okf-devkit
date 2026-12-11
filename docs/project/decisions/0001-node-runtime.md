---
type: Decision Record
title: Python不要環境へNode.js実装を追加する
description: Node.jsによる独立実装と共有資産・比較テストでPython不要の導入経路を用意する。
tags: [decision, node, distribution]
status: stable
layer: shared
generated:
  by: codex/gpt-6
  at: 2026-10-04T07:26:56Z
code_globs:
  - package.json
  - node/cli.mjs
  - src/node/runtime.mjs
  - tests/node/compatibility.test.mjs
related:
  - /cli/node-runtime.md
---

# 0001. Python不要環境へNode.js実装を追加する

- **決定日**: 2026-09-10
- **状態**: 採用

## 背景

Pythonのない環境で同等のCLIを使いたいという依頼があり、利用者はNode.js版の追加を選択した。
[従来のB-0007](https://github.com/shirashu687/okf-devkit/issues/10)ではバイナリ配布を本命とし、二重実装の維持費を理由に移植を避ける方向だった。

## 選択肢

| 案 | 利点 | 負担 |
| --- | --- | --- |
| Pythonを含む単体バイナリ | 実装を一つに保てる | OS・CPUごとのビルドと大きな配布物 |
| Node.js実装 | 既存Node環境でPythonなしに実行できる | 二つの実装の互換性維持 |
| PowerShell実装 | Windows環境との親和性 | YAML・Markdown処理と他OS対応の負担 |

## 決定

Node.js 22+向け独立実装を追加し、npmパッケージのbin名を `okf` とする。
v0.2.0 以降の最低要件は [0005](/project/decisions/0005-node24-minimum.md) で Node.js 24 に変更した。
当初は `node/` に配置した。Issue #58の構成整理で本体を `src/node/` へ移し、`node/cli.mjs` を互換入口として維持する。
配置と共有資産の詳細は[構成ガイド](/project/repository-layout.md)を参照する。
Python本体のダウンロード・起動には依存しない。Python版も継続して利用できる。

## 理由

利用者のNode.js環境に合わせられ、同じ実装をWindows・Linux・macOSで利用する構成にできる。
`defaults.yml`、scaffold、HTMLアセットをPython版と共用し、Node単独テストとPython比較テストを分ける。
YAML 1.1の解釈には `yaml`、HTML変換にはPython側と同系統の `markdown-it` を使う。

## 影響

二つの実装を保守する。共通仕様変更時は両方へ反映し、索引・履歴・HTMLの生成内容を比較する。
全入力に対するバイト一致を保証するものではなく、診断文・厳格な入力拒否・コンソール改行に差がある。
新しいhookはローカルnpmパッケージも探索する。既存hookは手順に従いコピーして更新する。
npm公開は別作業であり、この変更の成果はチェックアウトと `npm pack` によるローカル配布である。

Backlog の HTML 進捗表示も両実装で同じ設定・一覧・件数を扱い、比較テストで主要表示の一致を確認する。共通アセットは引き続き共有する。

HTML ナビのディレクトリ階層・設定層順・現在位置・元ファイル表示も両実装へ同時に反映し、生成セクションの互換性を比較する。

`render --open` も両実装で提供し、check / hook 時にはブラウザを起動しない。Node.js 版は標準の child_process でOSのブラウザ起動コマンドへfile URLを引数として渡し、shell評価を行わない。

CLIのrender既定出力先は両実装でプロジェクトルートの_siteへ変更する。--outputで従来配置を選べ、低レベルrender関数の隣接既定は保持する。

旧出力先の整理は両CLIで `--cleanup-from` の明示指定に限定する。manifestのハッシュまたは同版の生成計画との完全一致で未編集の生成物を識別し、新出力成功後に退避する。手書き・編集済み・識別不能のHTMLを推測で削除せず、低水準APIへ自動移行を追加しない。

`new doc` の必須型は両実装で `--code-globs`（複数指定可）を要求する。任意型の省略は維持し、プレースホルダのrelatedとcode_globsは空リストへ置換する。

`init` は shared 層の履歴をバンドルルートの `log.md` に作成し、生成設定の `log.paths.shared` と一致させる。層をまたぐ本文の配置先 `project/` とは分離され、`log --layer shared --write` はこの既存ファイルへ追記する。既存プロジェクトの `project/log.md` は自動移動・削除しない。

Backlogの閲覧は状態別の折り畳みリストを既定とし、同じ項目を任意のカンバン表示へ切り替える。専用検索は表示のみを変更し、元Markdownとcleanupの安全契約は保持する。Python/Nodeは同じHTMLと共通アセットを利用する。

配布方法と AI による導入・更新の判断は [0002](/project/decisions/0002-github-node-distribution.md) で追加した。Node/Python の実装と互換性の方針は継続し、本体の npm 公開は行わない。GitHub Release の作成・公開はこの実装の検証では実行していない。
