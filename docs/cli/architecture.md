---
type: Architecture
title: CLI の処理構造
description: 設定と Markdown を読み込み各コマンドへ渡す Python CLI の構造。
tags: [cli, implementation]
status: stable
layer: cli
generated:
  by: process:codex
  at: "2026-12-30T01:55:28Z"
code_globs:
  - src/okf_devkit/backlog_workspace.py
  - src/okf_devkit/commands/check.py
  - src/okf_devkit/compat.py
  - src/okf_devkit/parser.py
  - tests/test_cli_facade.py
  - src/okf_devkit/commands/stale.py
  - src/okf_devkit/resource_history.py
  - src/okf_devkit/resource_impact.py
  - src/okf_devkit/affected_v1.py
  - src/okf_devkit/commands/affected.py
  - src/okf_devkit/source_sync.py
  - src/okf_devkit/commands/new.py
  - src/okf_devkit/commands/status.py
  - src/okf_devkit/commands/render.py
  - src/okf_devkit/commands/sync.py
  - src/okf_devkit/commands/init.py
  - src/okf_devkit/commands/setup_checks.py
  - tests/test_commands_b.py
  - src/okf_devkit/commands/__init__.py
  - src/okf_devkit/commands/index.py
  - src/okf_devkit/commands/log.py
  - src/okf_devkit/commands/lint.py
  - tests/test_commands_context.py
  - src/okf_devkit/gitutil.py
  - tests/test_gitutil.py
  - tests/test_config.py
  - tests/test_doc.py
  - src/okf_devkit/config.py
  - src/okf_devkit/doc.py
  - src/okf_devkit/cli.py
  - src/okf_devkit/yamlio.py
  - src/okf_devkit/errors.py
  - src/okf_devkit/fsutil.py
  - tests/test_cli_context.py
  - tests/test_fsutil.py
related:
  - /cli/commands.md
  - /cli/module-migration.md
  - /cli/node-runtime.md
---

# CLI の処理構造

`cli.py` は引数解析を `parser.py` に委ね、プロジェクトルートを決めて `commands/` の各処理を呼ぶ。`compat.py` は旧 API を提供する。共通の例外は `errors.py`、ファイル・日付・glob の処理は `fsutil.py` にある。Issue #12 でこれらの処理を分割した際の経緯は移行記録を参照する。[モジュール分割の記録](/cli/module-migration.md)

コミット履歴や変更パス、ファイルの更新時刻を調べる処理は `gitutil.py` にある。ローカルでは Git の diff と log は `--relative` で取得し、status の移動元・移動先はそれぞれ `--show-prefix` の範囲に絞って接頭辞を除く。呼び出し元がプロジェクトルートを渡し、`CommitTimesCache` を管理する。`main()` を再度呼ぶと Git の時刻キャッシュを初期化するため、同じリポジトリでも新しいコミットを参照できる。

Python のエントリーポイントは `run()` → `main()`。`build_parser()` が引数を解釈し、`resolve_root()` がプロジェクトルートを決める。`--version` はルート探索前に終了する。`init` は Bundle を作る前に処理し、`doctor` は設定や Bundle の不備も診断する。両コマンドは hook の配置を検査する。リンク先がプロジェクト内でも別の出力先を選び得るため、`.okf` と `.okf/hooks` はリンクを解決する前に各ディレクトリを調べる。また、POSIX ではルート名のバックスラッシュを PowerShell が区切りと解釈するため、両コマンドがこの配置を警告する。他のコマンドは Bundle を確認して `cmd_*` に振り分ける。

`--help` と各サブコマンドのhelpは引数・用途・実行例を表示し、設定読取やBundle構築より前に終了する。`new --help` はkind一覧、`new doc --help` / `new backlog --help` は各操作の引数を示す。`backlog set --help` は ID と編集項目を示し、`backlog migrate --help` は一件ずつ移行する引数を示す。Python/Nodeのhelpと非書込みを共通入力で検証する。

## 設定と文書モデル

YAML の読み書きは `yamlio.py` に集約している。通常のDoc/frontmatterとBundle/configは `yamlio.parse_yaml` を呼び、現在の `yamlio._pyyaml` がbackendを決める。旧 `cli.parse_yaml` は旧 `cli._pyyaml` を明示backendとして渡す互換アダプターなので、直接呼出しの差替えと通常経路の所有者を区別する。例外・serializer・内蔵parserの旧cli名前は同じ実装を再exportする。

`--root`、`--config` の親、自動探索の順でルートを決める。自動探索は最も近い `okf.yml` を優先し、Git のトップディレクトリへフォールバックする。Git の出力からはレコードの終端だけを除き、ディレクトリ名の末尾の空白や改行を残す。`Bundle` は `_read_configs()` で同梱設定とプロジェクト設定を別々に読み、`merge_config()` で合成する。明示されたテンプレートの欠落と既定値の未配置を区別できる。旧入口の `load_merged_config()` は合成済みの辞書を返す。辞書は再帰マージし、リストとスカラーは置き換える。

`config.py` の `Bundle` は設定を読み込み、バンドルの Markdown を列挙する。`.repo_root` はプロジェクトルート、`.root` は文書ルートを指す。`doc.py` の `Doc` は frontmatter と本文を読み込む。`index.md`、`log.md`、除外ディレクトリを列挙に含めるかどうかは、各コマンドが指定する。OKF 0.3 かどうかの判定には、バンドルルートの `index.md` の版宣言を使う。

ファイル型 Backlog の操作では、`backlog_workspace.py` と Node.js の `backlog-workspace.mjs` が選択した Git のローカル設定を照合する。外部指定がある場合のみ別の Bundle を構築し、コマンド本体へ直接渡す。明示した `--root` または実行ディレクトリから登録を確認する。親の文書も探索する Python の互換入口の `REPO_ROOT` は、登録先の選択には使わない（`--root` 省略時）。外部側の Bundle で同じ Git 設定を再探索しない。Git の境界を越えて見つかる共有文書を考慮し、親の OKF 設定から文書ルートと既定の HTML 出力先を確認してから、外部側に処理を渡す。[適用コマンドと境界](/cli/commands.md)

## 更新と検査

| 処理 | 入口と根拠 |
|---|---|
| check | `commands/check.py` が必要に応じて変更パスを照合し、目次検査を含む lint、書き込みなしの render、鮮度検査の順で実行する。更新時期の指摘は同じ文書単位で集計する |
| index | `commands/index.py` の `_plan_index()` が各索引の原文で区切りと本文のマーカーを確認する。字下げした区切り候補や YAML 文書終端を含む場合は複製の改行だけを LF に揃えて YAML を検査し、旧版の `...` では版も確認する。境界が曖昧な場合は全索引の書き込み前に停止する |
| log | `commands/log.py` が文書リポジトリまたは選択された外部コードソースの Git 履歴を集め、層ごとの記録済みコミットと照合する |
| lint | `commands/lint.py` の `run_lint()` が Finding を集め、`cmd_lint()` が終了値を決める |
| backlog / status --ready | `commands/backlog_metadata.py` が Backlog の参照を解決し、編集・移行と着手可能一覧、プロジェクト lint が同じ検査を使う |
| affected | Git で取得した変更パスまたは明示パスを `compute_affected()` へ渡し、ソース名が一致する `code_globs` と照合する |
| mark-synced | 外部ソースのコミットを解決し、ソースごとの反映済み SHA を共有状態へ記録する |
| stale | `run_stale()` が期日、検証情報、ローカルと外部のコードの最終コミット日時を調べる。外部ソースの Git 履歴は実行ごとに読み込み、文書間で共有する |
| render | `commands/render.py` が renderer/cleanup を遅延 import し、同じ project root に束縛した Doc factory を渡す |

[出典の再確認候補](/cli/commands.md#出典の再確認候補) はコードのカバーと独立する。`resource_history.py` は選択済みの Git のファイル記録と各段階の変更を取得する。`resource_impact.py` は現在の文書の出典をメモリ上で照合し、コードの根拠と文書単位でまとめる。Node 版は `resource-history.mjs` と `resource-impact.mjs` が対応する。出典文字列で Git やファイル探索の対象を決めない。

`affected --format json` は比較中に解決した SHA、層の除外、全一致パターンを記録し、従来の調査結果と合わせて `affected_v1.py` / `affected-v1.mjs` で整形する。テキストの解析や別の差分調査は行わない。従来の `--json` と `check` の出力は維持する。

ローカルの `affected` は `layer_map` で変更パスを絞り、接頭辞なしの `code_globs` と照合する。`--source` と `--base` を選ぶと、そのソースの共通祖先からの変更と作業ツリーの変更を集める。`--source` だけの場合は、反映済み SHA と固定した外部 HEAD を直接比較する。前者の比較不能は警告を表示し、後者の比較不能は非ゼロで終了する。Git 履歴を参照する `log` とローカルコードの `stale` 判定も履歴の深さに依存する。 [外部コードソースの利用方法](/cli/commands.md)

## エラーと hook

通常の `OkfError` は標準エラーへ表示し exit 1。`sync --gate` は初回のlint errorでexit 2、同じerror集合の再検出ではexit 0になり得る。終了値だけをlint合格判定にしない。gate の状態はGit の `okf-gate` 配下で worktree とプロジェクトごとに分け（Git の保存先を取得できない場合は一時領域）、セッション識別子と指摘の fingerprint を使う。生成した終了 hook は Git の作業ツリー内の相対位置で起動先を選び、ラッパーからプロジェクトを `--root` で渡す。HTML の Stop hook 入口は `render --hook` で、成功時は空の JSON を返す。

Node の独立実装と対応範囲は [Node ランタイム](/cli/node-runtime.md) を参照する。

## 旧APIの互換入口

`compat.install_legacy_exports(ns)` は型と引数形を保った名前付きadapterをnamespaceへ登録する。root、YAML backend、Git cache、gate TTL、素材の場所、writerやDoc factoryは呼び出し時にnamespaceを読む。cacheの更新も同じnamespaceへ戻し、別のnamespaceを登録しても状態を混ぜない。通常のmodels/Git/commandsは明示rootを受け、旧CLIを参照しない。

DocとBundleはCLIのトップレベルclassとして残し、旧import名とpickleのlookupを維持する。adapterのmodule/nameも登録先に合わせる。型注釈は登録時の実際のDoc/Bundle等で解決し、`typing.get_type_hints` の意味を保つ。従来のfuture annotation文字列は型objectへ解決されるため、注釈そのものの表示形式は変わるが、引数名・順序・default・kindと解決後の型は維持する。parserはproject stateや書き込みに依存せず、`build_parser`、`main`、`run` は旧入口として利用できる。
