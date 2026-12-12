---
type: Architecture
title: CLI 分割の移行設計
description: Python CLI の分割順序と旧 API の互換性を確かめる方法を記録する。
tags: [cli, migration]
status: stable
layer: cli
generated:
  by: codex/gpt-6
  at: 2026-12-11T23:27:00Z
code_globs:
  - src/okf_devkit/compat.py
  - tests/test_cli_facade.py
  - tests/test_commands_context.py
related:
  - /cli/node-runtime.md
---

# CLI 分割の移行設計

[Issue #12](https://github.com/shirashu687/okf-devkit/issues/12) で Python の CLI を分割したときの記録。現在の依存関係は [処理構造](/cli/architecture.md)、機能と終了状態は [コマンド仕様](/cli/commands.md) を参照する。

## 分割の順序と理由

1. 共通の例外とファイル操作を切り出し、YAML の読み書きをまとめた。旧 API から差し替えるテストも同じ実装を通す。
2. 文書モデル、設定、Git 履歴の処理にリポジトリルートを明示的に渡した。別プロジェクトや連続実行で履歴キャッシュを使い回さないようにした。
3. コマンドの処理を `commands/`、引数解析を `parser.py` に移し、旧 API の受け渡しを `compat.py` に分けた。コマンド本体から旧 CLI を参照しない。

## 互換性の確認

旧入口で設定したルートや差し替えが実際の呼出先に届くことを `tests/test_cli_facade.py`、明示したルートで処理されることを `tests/test_commands_context.py` で確認する。新しいコマンドに旧 API の互換層を追加する必要はない。

各段階の比較元、統合順、当時の検証記録は [分割時の記録](https://github.com/shirashu687/okf-devkit/blob/e746572adce24f3c9f252e9ecdfdd54dc6ba9b32/docs/cli/module-migration.md) に残っている。
