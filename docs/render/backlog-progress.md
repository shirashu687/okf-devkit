---
type: How-To
title: Backlog の進捗を HTML で確認する
description: 読み取り専用の Backlog 状態一覧と件数を既存 HTML で閲覧する手順。
tags: [render, backlog]
status: stable
layer: render
generated:
  by: process:codex
  at: "2026-12-26T16:17:09Z"
code_globs:
  - src/okf_devkit/scaffold/CONVENTIONS.md.tmpl
  - src/okf_devkit/commands/backlog_metadata.py
  - src/node/backlog-metadata.mjs
  - src/okf_devkit/renderer.py
  - src/node/renderer.mjs
  - src/okf_devkit/assets/*
  - tests/test_render.py
  - tests/node/native.test.mjs
  - tests/node/compatibility.test.mjs
related:
  - /cli/node-runtime.md
  - /project/decisions/0001-node-runtime.md
---

# Backlog の進捗を HTML で確認する

## 閲覧手順

```bash
okf index --write
okf render --output _site
```

出力先の `index.html` をブラウザーで開く。Python 版と Node.js 版は同じ一覧を生成する。トップページに[バンドル概要](/render/navigation.md)があるときは、その下に進捗が表示される。
ルートと `backlog.dir` の索引 HTML に、状態別の件数とタイトル・ID（採番を含む元ファイルのパス）・`state` の一覧が表示される。タイトルから項目の本文 HTML へ移動できる。本文の「Markdownを開く」から元ファイルを確認できる。既定は `_site` に出力する。隣接出力は `okf render --output docs`（カスタムbundle_rootならそのパス）で同じ情報を確認できる。

`todo` は未着手、`doing` は進行中、`done` は完了、`dropped` は取り下げ。色だけに頼らず文字で表示する。`status` は文書自体の状態なので、進捗の集計には使わない。文書に `status: deprecated` と文字列で指定し、[後継文書の注意](/render/navigation.md)が出た場合も、一覧の件数は変わらない。サイドナビにも Backlog Item のファイル名と状態を表示し、既存の検索欄でタイトル・ID・状態・タグを検索できる。検索はサイドナビの絞り込みであり、一覧の件数は全対象を表す。

## 設定と対象

一覧には `okf.yml` の `backlog.dir` 直下にある `Backlog Item` が載る。`state_order` の順に表示し、`states` で追加した状態も集計する。未知の状態は末尾に並び、値がない項目には「未設定」と表示される。語彙の検査は OKF 0.2 では `okf lint`、OKF 0.3 では `okf lint --project` で行う。

対象が0件の場合もルート HTML に空の一覧と状態ごとの0件を表示する。Backlog 索引が未作成でもルートで確認できる。索引も閲覧したい場合は先に `okf index --write` を実行する。

## 状態を反映する

[外部 Backlog の設定](/agents/operate-okf.md#ローカルのbacklog) を済ませた場合、モノレポで進捗を確認し、実際の ID を使って更新する。閲覧用 HTML だけは外部の文書ルートを明示する。次の例では Git の設定先と `../my-work` が同じであることを先に確認する。

```bash
okf status --ready
okf backlog set B-0001 --state done --index
okf --root "../my-work" render
```

`../my-work/_site/index.html` で完了件数を確認する。モノレポからの通常の `render` は個人のタスクを取り込まない。`status --ready` は着手可能な項目に絞るため、完了済みを含む HTML の総数とは異なる。生成・閲覧では元 Markdown を変更しない。画面からの編集・同期や別の管理データは持たない。このリポジトリ自身の課題管理は GitHub Issues を継続する。

サイドナビは [階層ナビの手順](/render/navigation.md) に従いディレクトリ階層で表示する。検索語や概念の確認状況で絞ると、一致する項目の祖先を展開する。サイドナビの絞り込みは、ブラウザが条件を復元した場合も含め、Backlog の進捗や件数、専用検索に影響しない。

## 状態別リストとカンバン

初期表示は状態別リスト。タイトルを主にし、元ファイルのIDと設定の許可値に一致する既存のpriority・effortを補助情報として表示する。doing・todoとカスタム状態は開いた状態、done・droppedは折り畳み、summaryをキーボードでも開閉できる。状態名・並び順・全対象件数は元の設定とMarkdownを基準にする。

次の作業を選ぶには「着手可能」を見る。同じ文書ルートの生成時点で `okf status --ready` が返す項目が対象。依存先はすべて `done` かつ有効な `done_at` が必要で、`dropped` では解除されない。着手できない `todo` は「対応待ち」と表示する。「要確認」のときは同コマンドの診断と ID・依存先を確認する。`doing` は「進行中」。カードの「依存」は完了済みを含む指定先すべてを示す。親とラベルは着手判定に使わない。

JavaScriptが有効なら「カンバン表示」で同じ項目を列状に切り替えられる。狭い画面では一列になる。「進捗」と「ラベル」（完全一致）を選び、専用検索にタイトル・ID・状態・依存先・親などの一部を入力すると、すべての条件に一致する項目だけが表示される。本文は検索しない。完了項目も一致すれば開く。選択を「すべて」に戻して検索を消すと元の開閉状態へ戻る。件数サマリーは全対象を表し、検索結果件数は別に読み上げる。JavaScriptが無効でも本文リンクとネイティブの折り畳みリストを利用できる。

切替・検索は表示だけを変更し、Markdown、state、生成時刻、cleanup manifestを編集しない。
