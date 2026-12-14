---
type: Convention
title: Domain docs
description: single-context のドメイン文書を読む場所と順序を定義する。
tags: [agents, domain]
status: stable
layer: shared
generated:
  by: process:codex
  at: "2026-12-14T05:10:00Z"
related:
  - /CONVENTIONS.md
  - /AGENTS.md
  - /render/navigation.md
---

# Domain docs

このリポジトリは single-context 構成で扱う。

## 読む場所と順序

1. ルートの CONTEXT.md
2. 関係する docs/project/decisions/ の Decision Record
3. ルートの AGENTS.md
4. docs/AGENTS.md と docs/CONVENTIONS.md

CONTEXT.md や Decision Record が存在しない場合は、先に作成を要求せず、そのまま進める。新しい用語や後戻りしにくい判断が必要になったときだけ、既存の配置へ追加する。空の用語集や ADR は作らない。

## 利用規約

- issue、仕様、テスト名で使うドメイン語は CONTEXT.md の表現を優先する。
- 既存の判断と矛盾する場合は、該当する Decision Record を明示して再検討を提案する。
- docs/adr/ ではなく docs/project/decisions/ を Decision Record の配置先とする。

## 後から探せる判断の残し方

レビューや Issue の完了時、別の機能でも迷いそうな判断だけを残す。同じ判断があれば、その記録を更新する。作業ログを転記したり、検索用のタグを重ねて付けたりする必要はない。

[0006](/project/decisions/0006-backlog-references.md) を既存の見出しに沿って短く書くなら、次のようになる。

- 背景：ファイル名のスラッグを変えるたびに依存先のパスを書き直す必要がある。
- 決定：依存先と親は完全な Backlog ID で参照する。
- 理由：改名しても ID が同じなら参照を維持できる。[Issue #78 の合意](https://github.com/shirashu687/okf-devkit/issues/78#issuecomment-7253854485)

判断が変わったら旧記録から後継の判断へリンクする。共有できないタスク名や作業ログの本文は書かない。探す側は [HTML の検索欄](/render/navigation.md) で「スラッグ」のような困りごとの言葉を試し、該当する判断の本文で条件や根拠を確かめる。
