---
type: Architecture
title: HTML レンダリングの処理構造
description: Markdown から閲覧用ページと静的アセットを生成する流れ。
tags: [render, implementation]
status: stable
layer: render
generated:
  by: process:codex
  at: "2026-12-26T16:17:09Z"
code_globs:
  - src/node/check.mjs
  - src/okf_devkit/commands/check.py
  - src/okf_devkit/renderer.py
  - src/okf_devkit/assets/**
  - src/node/renderer.mjs
related:
  - /cli/commands.md
  - /render/output-cleanup.md
---

# HTML レンダリングの処理構造

CLI の既定出力先は `_site/` で、低レベル `render_bundle()` の既定隣接配置は維持する。明示的な `--cleanup-from` だけが旧生成物の整理を計画・実行し、通常実行と hook は整理しない。安全境界と退避・復元の契約は [生成済みHTMLの整理](/render/output-cleanup.md) を参照する。

`render_bundle()` は Bundle、Doc factory、任意の出力先、write フラグを受け取り `RenderReport` を返す。Python は markdown-it-py を利用する。Node 実装は `src/node/renderer.mjs` にあり、同じ同梱ページ・CSS・JavaScript アセットを使う。

## 生成の流れ

1. index/log を含むバンドルの Markdown を列挙し、各ソースに対応する `.html` の Page を作る。
2. Markdown のトークンと見出しを準備し、内部 Markdown リンクを HTML リンクへ変換する。
3. related と本文リンクから outbound 情報を集め、目次、ナビゲーション、パンくず、信頼度表示、被リンクを組み立てる。
4. `assets/page.html` のトークンへ内容を埋め込み、`_assets/docs.css` と `docs.js` を計画する。
5. write が有効なら変更された生成物だけを atomic write し、不要になった所有マーカー付き HTML を削除する。

HTML の frontmatter 表示は本文の信頼度・状態を補助する。ソースの SHA-256 の短縮値と元 Markdown へのリンクもページに含める。未解決の内部リンクは警告として報告する。

ルートの `index.md` だけで、既存の `okf03` 判定に従ってバンドル概要を組み立てる。`"0.10"` と未知の版名もこの処理に入り、0.2 と版未宣言は従来の表示になる。版表示は引き続きヘッダーに置く。

`Doc.title` の補完を使わず、frontmatter の文字列を HTML エスケープする。タイトルが本文の H1 の Markdown または表示テキストと一致する場合は概要側のタイトルを省く。概要が空なら要素を作らない。本文と概要は別々にテンプレートへ渡し、目次やリンク解析の対象に概要を加えない。

## サイドナビの確認状況

既存の `okf03` 判定（`"0.10"` と未知の版名を含む）で、予約ファイルを除く概念だけに、ページごとに一度求めた現在の信頼ラベルを保持する。Node は `Doc.currentTrust()`、Python は `Doc.current_trust()` の結果を本文のバッジとナビで共有する。ナビには分類と表示名だけを追加し、確認者や日時は転記しない。

共有 JS はキーワードに一致した概念を `data-trust` ごとに数えてから、選択された条件で表示を絞る。選択欄が有効なページでは、`pageshow` で検索語か選択値が前回の表示時と異なる場合にも同じ処理を行う。条件が変わらなければ手動の開閉状態を維持する。過去の確認履歴、`stale_after`、`stale` の通知やその抑止設定を分類に使わない。バンドルへの書き込みは行わない。

## 後継文書の参照

0.3 以降の廃止済み概念で `superseded_by` が別の概念または自身に解決した場合、リンク作成時に得たバンドル内のパスを使って参照を記録する。クエリやフラグメントはリンクに残し、循環の判定には使わない。本文リンク、`related`、`resource` などは後継の経路に含めない。

注意の判定では、元の `status` が文字列で、前後の空白を除くと `deprecated` になる概念からの参照だけをたどる。たとえば A → B → A で B の `status` が配列 `[deprecated]` の場合は B で探索を止め、どちらにも注意を出さない。既存のリンクとバッジの表示条件は変えない。

各経路を順にたどり、終点か、すでに確認した文書に到達したところで探索を止める。循環に入る経路も含めて結果を記録する。解決できない指定は、その指定があるページにだけ注意を表示する。注意は静的 HTML の一部であり、レンダラーの警告には加えない。

## 出力と検査の境界

CLI の `--output` はリポジトリ内に限定する。アセットは出力ルートの `_assets/` に配置し、各ページから相対参照する。

`okf render --check` は write を無効にして同じ生成計画を走らせる。ファイル作成・削除も既存 HTML の差分比較も行わない。依存やアセット不足などの RenderError は CLI の運用エラーになる。警告だけなら終了値は 0。v0.3.0 の `okf check` も書き込みやブラウザー起動をせずに生成を検査し、未解決リンクなどの警告があれば終了値 1 を返す。

`_templates/` 等の除外ディレクトリは閲覧ページに含めない。不要 HTML の削除は所有マーカーを持つ生成物に限定し、手書き HTML を保存する。
