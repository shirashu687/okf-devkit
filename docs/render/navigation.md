---
type: How-To
title: HTML の階層ナビと元ファイルを確認する
description: 設定した層とディレクトリ階層を辿り元 Markdown のパスを確認する手順。
tags: [render, navigation]
status: stable
layer: render
generated:
  by: process:codex
  at: "2026-12-26T01:35:22Z"
code_globs:
  - src/okf_devkit/renderer.py
  - src/node/renderer.mjs
  - src/okf_devkit/assets/*
  - tests/test_render.py
  - tests/node/native.test.mjs
  - tests/node/compatibility.test.mjs
related:
  - /render/backlog-progress.md
  - /cli/node-runtime.md
  - /agents/domain.md
---

# HTML の階層ナビと元ファイルを確認する

`okf render` を実行して出力した HTML をブラウザーで開く。v0.3.0 の `okf check` や `render --check` ではページは更新されない。隣接出力でも `--output _site` の別出力でも同じナビを使える。

## トップページで概要を確認する

OKF 0.3 の場合、バンドル直下の `index.md` の先頭に次のように記載できる。既存の frontmatter がある場合は必要なキーだけを編集する。

```yaml
---
okf_version: "0.3"
title: 海辺の生きもの図鑑
description: 潮だまりの生きものを場所や季節から調べる観察ガイドです。
license: CC BY 4.0
---
```

再生成した `index.html` を開く。上部の OKF の版表示に続き、本文エリアでバンドル名・説明・ライセンスを確認できる。本文の H1 と同じ名前は概要側で省略する。名前が未指定でも H1 やファイル名を概要に補わない。ライセンスは記載した文字列を表示するだけで、ファイルを開いたり識別子の妥当性を検査したりしない。

概要は JavaScript が無効でも表示される。子の索引や個別ページには付かない。従来のナビや検索には引き続きページ名などを使う。

## 階層をたどる

サイドナビは実際のディレクトリ階層で表示し、三角印またはディレクトリ名から開閉できる。現在のページを含む祖先は初期状態で展開され、現在の項目を強調する。階層の順序は `okf.yml` の `layers` と `layer_dirs` に合わせる。複数の層が同じ親を持つ場合は設定順の最初の層を基準にし、設定外のディレクトリも名前順で表示する。層名とディレクトリ名が異なる場合は両方を表示する。

各項目はタイトルの下に元のファイル名を表示する。Backlog の状態補助表示も保持する。検索欄はタイトル・ファイル名/パス・状態・タグを対象とし、検索結果のあるディレクトリを展開する。検索を空に戻すと現在のページの祖先を展開した状態に戻る。ページ内目次は本文の第2階層以下の見出し（h2、h3 など）が計3件以上のときに表示される。

判断の名前がわからないときは課題や制約で探す。たとえば「スラッグ」で絞ると [0006](/project/decisions/0006-backlog-references.md) に一致し、語の前後が表示される。候補の状態を確認して本文へ進み、根拠や後継の判断をたどる。OKF 0.3 の `deprecated` 文書で `superseded_by` を解決できない場合、後継文書はリンクのない文字列になる。

`Decision Record` に限り、第2階層の「背景」「課題」「制約」「課題・制約」「決定」「判断」「理由」「理由と境界」「理由と影響」の段落・箇条書きを見出し名ごとに先頭160文字まで検索する。小見出しのない旧形式は、冒頭の通常段落だけを同じ長さで扱う。引用や箇条書きの中の見出しでは節を切り替えない。名前付きリンクは表示名だけを検索し、コードブロックや Markdown の自動リンク（`<https://example.org/>`）は抜粋しない。抜粋はバンドル内の各 HTML に入るので、ローカル専用の Backlog は共有バンドルの外に置く。[判断を残す例](/agents/domain.md)

本文冒頭の `Source:` にリポジトリからの元 Markdown パスを表示し、リンクから元ファイルを開ける。スペース・`#`・`%` を含むファイル名はURLをエンコードする。元ファイルや状態の編集・同期機能は追加しない。

狭い画面では「☰」でナビを開き、タスクの ID やファイル名で絞り込む。
