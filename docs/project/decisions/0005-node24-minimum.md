---
type: Decision Record
title: v0.2.0 で Node.js 24 を最低要件にする
description: Node.js 22 の対応を v0.1.0 の公開配布物までとし、移行と固定版の選択肢を定める。
tags: [decision, node, distribution]
status: stable
layer: shared
generated:
  by: process:codex
  at: "2026-12-12T00:04:37Z"
code_globs:
  - package.json
  - package-lock.json
  - node/cli.mjs
  - src/node/runtime.mjs
  - .github/workflows/*.yml
related:
  - /project/decisions/0001-node-runtime.md
  - /project/decisions/0002-github-node-distribution.md
  - /agents/install-okf.md
  - /project/releases/v0.2.0.md
---

# 0005. v0.2.0 で Node.js 24 を最低要件にする

## 背景

Node.js 22 は 2027年4月30日、Node.js 24 は 2028年4月30日に公式サポート終了予定。両方を検証してきたが、次の公開版を準備するにあたり、利用先の開発環境、CI、終了 hook に必要な移行を確認した。[Node.js 公式日程](https://github.com/nodejs/Release#release-schedule) · [合意した仕様](https://github.com/shirashu687/okf-devkit/issues/96#issuecomment-7249363708)

## 決定

v0.2.0 で Node.js 24 以上に切り替え、通常の CI と配布検証を Node.js 24 に揃える。Node.js 22 で v0.2.0 の CLI を起動すると、移行と固定版の案内を表示して終了する。Python 版の最低要件は従来どおり Python 3.11。

## 理由と影響

Node.js 22 の終了日まで併用すれば利用者は更新を遅らせられる一方、配布検証を2系列で維持する必要がある。v0.1.x を追加配布すれば OKF 0.3 などを Node.js 22 で利用できるが、別の配布工程が必要になる。既存の公開 tgz と固定 Git SHA で継続利用できるため、v0.2.0 を切り替えの境界にする。

Node.js 22 を更新できない利用者には v0.1.0 の公開 tgz を案内する。OKF 0.3 などが必要なら、Node.js 22 で確認済みの開発版 SHA を選べる。切り替える利用者は、CLI を実行する CI と hook の PATH も確認する。v0.2.0 公開後の開発版を使う場合は、Node の要件と CLI の機能を別々に確認する。例えば `node --version` だけでは `check` の有無は分からないため、対象 CLI で `check --help` を実行する。[導入ガイド](/agents/install-okf.md) · [更新ガイド](/agents/upgrade-existing-okf.md)
