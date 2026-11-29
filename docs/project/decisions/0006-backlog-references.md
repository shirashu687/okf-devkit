---
type: Decision Record
title: ファイル型 Backlog の参照を Backlog ID で表す
description: 完全な Backlog ID を使って、同じバックログ内の依存先と親を参照する。
tags: [decision, backlog, cli]
status: stable
layer: shared
generated:
  by: codex/gpt-6
  at: "2026-11-29T09:34:00Z"
related:
  - /CONVENTIONS.md
  - /cli/commands.md
---

# 0006. ファイル型 Backlog の参照を Backlog ID で表す

依存先と親は、設定された Backlog ディレクトリ直下の項目を完全な Backlog ID で参照する。Markdown のパスを保存する方法ではファイル名のスラッグを変えるたびに参照先の書き換えが必要になる。ID を使えばスラッグを変更しても参照を保てる。接頭辞の変更や採番のやり直しでは参照の更新も必要になるため、欠落・重複をプロジェクトの lint で報告する。

`blocked_by` は作業の前提、`parent` は作業のまとまりを表す。関係ごとに循環を検査し、着手可能一覧は直接の依存先の完了を判定する。親の進捗とラベルは一覧の条件に含めない。[Issue #78 の合意仕様](https://github.com/shirashu687/okf-devkit/issues/78#issuecomment-7253854485)
