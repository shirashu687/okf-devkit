---
type: Decision Record
title: Python不要環境へNode.js実装を追加する
description: Node.jsによる独立実装と共有資産・比較テストでPython不要の導入経路を用意する。
tags: [decision, node, distribution]
status: stable
layer: shared
generated:
  by: process:codex
  at: "2026-12-12T00:04:37Z"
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

決定時は Node.js 22+ 向け独立実装を追加し、npmパッケージのbin名を `okf` とする。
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

現在の対応機能と差異は [Node.js 版の仕様](/cli/node-runtime.md) に集約する。共有する設定・雛形・閲覧用資産は両方のパッケージに含め、導入先のファイルと同梱の雛形を組み合わせる場合も比較テストの対象とする。

配布方法は [0002](/project/decisions/0002-github-node-distribution.md) で決定した。
