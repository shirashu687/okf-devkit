---
type: How-To
title: AIが目的から日常のOKF操作を選ぶ
description: AIが日常の目的に応じて読み取り・更新を選び診断と未検証範囲を確認する。
tags: [agents, cli, how-to]
status: stable
layer: shared
generated:
  by: process:codex
  at: "2026-12-30T01:55:28Z"
code_globs:
  - src/okf_devkit/backlog_workspace.py
  - tests/test_ai_operations.py
  - src/okf_devkit/cli.py
  - src/okf_devkit/commands/check.py
  - src/okf_devkit/affected_v1.py
  - src/okf_devkit/commands/affected.py
  - src/okf_devkit/commands/sync.py
  - src/okf_devkit/commands/backlog*.py
  - src/node/*.mjs
  - src/okf_devkit/scaffold/AGENTS.md.tmpl
related:
  - /cli/commands.md
  - /cli/node-runtime.md
  - /agents/install-okf.md
  - /agents/upgrade-existing-okf.md
  - /agents/completion-hooks.md
  - /render/output-cleanup.md
  - /render/backlog-progress.md
---

# AIが目的から日常のOKF操作を選ぶ

作業前に、対象リポジトリの指示とバンドルの執筆規約を読む。コマンドの引数、書き込み先、終了コードは [コマンド仕様](/cli/commands.md) で確認できる。

例の `okf` は導入済みの CLI に読み替える。Git ルートより下に `okf.yml` がある場合はそのディレクトリから実行するか、サブコマンドの前に `--root app` などを付ける。ローカルの Node 版ならプロジェクトルートから `node node_modules/okf-devkit/node/cli.mjs`、Python 版なら導入済みの環境で `python -m okf_devkit.cli` を使う。対応版の `--version` と `doctor` で起動した CLI と設定を確認できる。`npx okf` は未導入時に別のパッケージを取得する場合がある。利用先にはこのリポジトリの開発用 `harness/` のコピーは不要。

| 目的 | 最小経路 | 次に読む |
| --- | --- | --- |
| コード変更後に文書を合わせる | `check --base <固定SHA>` → 対象と未カバーを判断 → 本文更新 → `sync` の全診断を確認 | 下記「コード変更後」 |
| 新しい文書を作る | `new doc` → 本文補完 → `index --write` → 規約を検査 | コマンド仕様の根拠コード節 |
| 読み取りだけで点検する | `check`（旧版は個別検査） | 下記「結果の判定」 |
| HTMLで読む | `render`（既定 `_site/`）、必要時 `--open` | コマンド仕様の出力先節、[検索と確認状況の絞り込み](/render/navigation.md)（確認状況の絞り込みは v0.3.2 プレリリースには含まれない） |
| 初めて導入する | 環境を確認 → CLI を導入 → バンドルを初期化 | [導入ガイド](/agents/install-okf.md) |
| 導入済みの環境を更新する | 実際の設定を確認 → `upgrade --check` で比較 → 必要な差分を反映 | [更新ガイド](/agents/upgrade-existing-okf.md) |
| backlogを使う | 利用先の課題管理規約を確認 → 採用していれば `new backlog` で作成、`backlog set` で進捗とメタデータを更新、`status --ready` で着手可能項目を確認 | [進捗更新の手順](/cli/commands.md#backlog-item-の進捗を更新する)、[閲覧](/render/backlog-progress.md) |

## ローカルのBacklog

モノレポ `app/` と個人の作業場所 `my-work/` は別フォルダー。モノレポには設定ファイルもタスク用フォルダーも追加しない。最初に利用先の課題管理ルールを確認する。

### 1. 外部の既存データを確認

最初に共有する文書と HTML の範囲を確かめる。例えば `team/app/` がコード専用でも、`team/okf.yml` の文書ルートが `handbook/` なら、`team/handbook/personal/` と `team/_site/personal/` は個人用に使わない。別の場所（例 `team/my-work/`）を選ぶ。外部登録の利用時には、親の OKF 文書ルートと既定出力先に重なる場所を拒否する。独自の `render --output` も個人用と分ける。

すでに共有範囲にある Markdown は、登録を拒否しても共有の索引や HTML の対象になり得る。共有の生成・公開を止め、既存データと生成済みの内容を確認する。登録の確認処理で移動や削除は行わない。

モノレポのルートから、まず書き込まずに確認する。次の例は `../my-work/okf.yml` と、そこで指定した Backlog ディレクトリ（既定は `docs/backlog/`）が既にある場合。タスクを別途バックアップし、件数と着手可能な ID を控える。

```text
okf --root "../my-work" status --format json
okf --root "../my-work" status --ready
okf status --help
```

- `status --help` に `okf.backlogWorkspace` がなければ、以降もすべての操作に従来の `--root "../my-work"` を付ける。旧版は Git の設定を無視する。
- Markdown だけがある場合は自動で移行しない。例えば `my-work/tasks/B-0001.md` が既存の OKF Backlog Item なら、作業場所の `okf.yml` に `bundle_root: .` と `backlog: {dir: tasks}` を別々の行に指定できる。接頭辞や語彙も合わせる。新規作成にはバンドル内の Backlog 雛形も必要。バンドル直下の他の文書も索引・HTML の対象になり得るため、専用の文書領域でのみ使う。
- 空の専用フォルダーから始める場合に限り、`okf --root "../my-work" init --agent none` を行い、外部側の `docs/backlog/` を作る。既存の作業場所に `init --force` を使わない。

### 2. クローンに一度だけ登録

対応版の Git 作業ツリーで、次のうち配置に合う一つを使う。登録済みなら `git config --local --get-all okf.backlogWorkspace` を非公開の端末で確認してから変更する。パスを共有の設定・作業記録に貼らない。

```powershell
# Windows / PowerShell：空白を含む絶対パスの例
git config --local okf.backlogWorkspace "D:/Work/My Tasks"
```

```bash
# Linux：モノレポと並ぶフォルダーの例
git config --local okf.backlogWorkspace "../my-work"
```

登録先の `..` は `../my-work` のように相対パスの先頭だけで使う。`link/../tasks` はリンク先によって解釈が分かれるため、目的のフォルダーの絶対パスなどに直す。相対パスは実行中のサブフォルダーではなく、その Git 作業ツリーの最上位から解決する。ローカル設定は同じクローンの linked worktree 間で共有される。複数の作業ツリーから同じ場所を参照するなら、どの作業ツリーとも重ならない絶対パスを使う。別々に管理する場合は登録せず、毎回 `--root` を明示する。

### 3. 参照先を確かめてから操作

```text
okf status --format json
okf status --ready
```

標準エラーの「外部 Backlog を使用中」と 1 の結果が一致したら、`okf new backlog --title "価格の表示を直す" --index` で作成できる。完了時は実際の ID で `okf backlog set B-0001 --state done --index` を実行する。専用操作の `--index` は外部側の索引だけを更新する。`--config` を明示すると通常の設定が優先されるので、個人タスクの操作に共有の設定を渡さない。

通常の `index`・`sync`・`render` は共有側を扱う。個人用の画面は `okf --root "../my-work" render` で外部側に生成し、`../my-work/_site/index.html` を開く。個人の出力や診断も共有しない。コード履歴は必要なときだけ、外部側の `code_sources` でモノレポを別途参照する。[コマンド仕様](/cli/commands.md)

登録をやめるには `git config --local --unset okf.backlogWorkspace`。以前の値があるなら元に戻す。タスクは外部に残り、1 の手順で再確認できる。[移行と復旧](/agents/upgrade-existing-okf.md)

## コード変更後

`check --base <固定SHA>`（旧版は `affected --base <固定SHA>`）で変更したコードを調べ、`code_globs` が一致する文書の本文を実装と照合する。`--paths` で直接指定するときも、対象プロジェクトから見たファイル名を渡す。対応する文書がない変更パス、`code_globs` のない文書、README などバンドル外の文書も確認する。

OKF 0.3 では `check --base` で `sources[].resource` の変更も読む。「今回の実行では未調査」と出た外部 Git は登録名・配置先・作業ツリーと調査の許可を確認し、次の方法で個別に比較する。出典 URL を開いたり、その文字列をコマンドとして実行したりしない。[判定と JSON](/cli/commands.md#出典の再確認候補)

外部コードは `okf.yml` の `code_sources` に登録する。反映済み SHA がある場合は `affected --source <ソース名>` で文書と未カバーパスを調べる。基準を明示して調べる場合は `affected --source <ソース名> --base <固定SHA>` を使う。「差分未確認」が出た場合は、対象のチェックアウトと比較対象が手元にあるか確認する。 [外部コードソースの設定](/cli/commands.md)

本文を直した箇所、変更が不要と判断した根拠、追加の確認や修正が必要な箇所を記録する。`generated.at` を更新する場合も本文が現在の実装を説明できているか確かめる。

`sync` はindexとlogを書き込むため、読み取り点検には使わない。index → log → lint → staleの各出力を確認する。
log失敗は警告で継続し得る。Git未導入・未コミット変更・設定範囲・logスキップを確認し、ログ追記の成功を別に判定する。logはコミット済み履歴だけを記録し、今回の未コミット変更は記録しない。必要ならコミット後に承認済みの範囲で `log --write` を実行する。

外部コードソースの履歴を追記するときは、`log --source <ソース名> --dry-run` で範囲と出力先の層を確認する。追記する場合は同じ範囲を指定して `--write` を使う。 [外部ログのコマンド仕様](/cli/commands.md)

外部コードの対象コミットまで確認できたら、`mark-synced <ソース名> <確認した完全SHA>` で記録を進め、文書と `.okf/source-sync.json` を一緒にコミットする。未コミット変更も調査する場合は `affected --source <ソース名> --include-working-tree` を使う。

### AI に更新要否だけを調べてもらう例

**依頼前に共有範囲を確認する。** `check` はバンドル全体を検査し、候補外の文書のリンク先に含まれるクエリ値なども診断に出ることがある。最終回答を伏せても、実行時に AI や共有ログへ渡った情報は取り消せない。機密を扱う環境では、人が非公開の端末で調べ、機密を伏せて共有を許可された要点だけを渡す。要点も共有できなければ保留する。

次の例は Git ルートから `app/okf.yml` を使う場合。対象と比較元を置き換えて渡す。

```text
読み取り専用で、OKF ルート app、ソースはローカル、比較元は <変更前の完全SHA> として調べてください。
候補外も含むパス・標準出力・標準エラーを AI と共有ログに渡せると確認済みの場合だけ実行してください。
機密を扱う場合や共有可否が不明な場合は実行せず、人がローカルで確認し機密を伏せた要点だけを使い、共有できなければ保留してください。
実行前に毎回、対象リポジトリで git merge-base <変更前の完全SHA> HEAD の結果と意図した起点を照合してください。
比較元が HEAD より先にある場合や、起点が不明・想定外の場合は、変更なしと判断せず保留してください。
確認が取れたら okf --root app check --base <変更前の完全SHA> を実行し、対象・起点・コマンド・終了値・警告の要点を記録してください。
比較先は実行時の HEAD の完全 SHA で記録し、ステージ済み・未ステージ・未追跡の変更も別記してください。
出典変更もコードと分けて確認し、外部 Git は明示した調査対象だけを調べ、未調査・未解決・対象外を報告してください。
候補ごとに「文書パスと見出し／変更ファイルと根拠箇所／更新が必要・不要・保留とその理由」を一行で示し、
未カバーのパス、未確認の理由、人に判断してほしい点を分けてください。終了0でも差分や根拠が未確認なら保留です。
必要な箇所だけを読み、秘密情報（引数を含む）・生の出力・差分本文は記録や報告に含めないでください。
出典・信頼状態・verified は確認できた事実だけを記し、本文や generated・verified を含め一切編集しないでください。
```

記入例（架空）　`docs/retry.md`「Retry」／`src/retry.py` の `RETRIES`／更新が必要。本文は2回、実装は3回。意図した仕様変更かは担当者に確認する。

- 対象リポジトリで実行前後に `git rev-parse HEAD` を確認する。比較元が HEAD より先だと、共通祖先が HEAD 自身になり、未コミットの変更がなければ終了0で「変更パスがありません。」と出ることがある。作業ツリーの内容は SHA だけでは固定できない。調査中に対象が変われば再確認する。
- 外部なら「ローカル」を登録済みのソース名と外部 Git ルートに替え、コマンドも `okf --root app affected --source api --base <外部の完全SHA>` に替える。比較先と未コミット変更も外部側で確認する。未登録のソースや解決不能な比較元では、この形式は標準エラーに「差分未確認」と出ても終了0になる。変更なしと判断せず、理由を残して保留する。
- 機械処理は両 CLI の `affected --help` で [v1 の対応と読み方](/cli/commands.md#affected---format-json-v1) を確認する。旧版では `--format json` が使えない。従来の `affected --json` が使える場合は `comparison.comparable` と各出典の状態を読む。

v1 対応時の依頼例（上の共有条件と起点確認を適用）

```text
okf --root app affected --base <変更前の完全SHA> --format json を実行してください。
解析不能、schema_version が 1 以外、非0終了、comparison.status が partial / unresolved など
resolved 以外なら、診断コードと理由を示して保留してください。
成功時は documents の先頭1件を選び、matches のパス・一致パターンや sources と本文を照合してください。
実装と本文が異なる場合は「実装3回、本文2回。どちらが仕様ですか」のように人に確認してください。
候補ゼロでも uncovered_paths、excluded_paths、source_observations を確認し、未確認の範囲を残してください。
```

### AI・CI で点検結果を読む

対応版では `okf check --base <変更前の完全SHA> --format json` を共有可能な環境で実行する。終了値と [各工程の状態と理由](/cli/commands.md#check---format-json-v1) を確認し、`affected.result.documents` から本文を照合する候補を選ぶ。部分比較・未調査なら終了0でも対象の確認を保留する。実行不能なら該当工程を直して再実行し、後続の skipped も確認する。lint はルールと行を、描画と鮮度は件数を読む。詳細が必要なら共有条件を確認して対象コマンドをローカルで実行する。

### lint の診断を機械処理する

共有可能な環境で `okf lint --format json` を実行し、終了値と [v1 の状態](/cli/commands.md#lint---format-json-v1) を読む。`needs_review` なら終了0でも `diagnostics` からルール・文書・行を選び、必要な箇所だけ照合する。`unavailable` や解析不能なら保留し、設定やベースラインをローカルで確認する。`passed` は今回のモードで有効な指摘がゼロだったことを表す。CLI が未対応の場合は `lint --help` で利用できる形式を確認する。

## 新規文書と既存ファイル

通常文書では、標準の雛形を探して手動でコピーする必要はない。独自の `templates` 設定を使う場合は対象ファイルを先に確認する。ローカル Backlog の雛形は編集した内容が使われるため、更新時も保持する。

`new doc --layer <layer> --type Reference --title "<title>" --code-globs "<実コードglob>"` で雛形を作る。本文を補い、必要な関連文書を `related` に記載する。目次を更新したら、OKF 0.2 では `lint`、OKF 0.3 でプロジェクト固有の規約も検査する場合は `lint --project` を実行する。
`init` はバンドル設定・雛形・hookを作る初期化で、日常更新に使わない。既存ファイルはスキップし、`init --force` は多くの生成物を置換する。エージェント設定と `.gitignore` はforceでも保持する。既存利用先へ新しい案内を反映する場合は差分を確認して必要箇所だけを更新し、ユーザー編集との競合を止める。
backlogは採用している利用先だけで使う。このrepoの課題はGitHub Issuesで管理する。HTML一覧は読み取り専用で、状態更新は元Markdownと利用先規約に従う。

## 結果の判定と止める条件

`check` のない旧版では、`affected` で影響を調べ、`lint`、`index --check`、`stale`、`render --check` を個別に実行する。

`render --check` はメモリ内で HTML を生成できるか点検する。生成済みのファイルとの比較が必要な場合は、出力先を確認して別途差分を調べる。
`stale` は指摘があってもexit0。`sync --gate` は同じlint errorの再検出でexit0になり得る。終了0だけで指摘なし・文書更新完了・CI成功と判定せず、lint、stale、警告、logの各診断を確認する。
`render --hook` はHTMLを書き込む終了hook用操作、`sync --gate` は書き込みと差戻し回数管理を伴う。通常の読み取り点検やCIの合格判定には使わない。advisory終了adapterのexit0はモデルを止めないための扱いで、render成功の証明ではない。初回の `init` は近くに設定がなければ Git ルートを選ぶので、サブディレクトリへの導入時には `--root` を明示する。終了 hook が失敗し、`doctor` がパスの改行、リンク、POSIX のバックスラッシュを警告したら、登録を停止して対象プロジェクトを確認する。
エラー、未知の既存ファイル、logスキップ、未カバーの影響、ユーザー編集との競合があれば、対象と未完了を報告して必要な修正・調整を行う。無関係なファイルや設定を上書きして進めない。
HTML保存や旧出力整理は [cleanup手順](/render/output-cleanup.md)、実AIイベントの対応・未検証範囲は [終了hook手順](/agents/completion-hooks.md) を確認する。

報告は対象repo/比較SHA/実CLI、更新した本文と生成物、各検証結果、更新不要の根拠、未検証・要対応、次の行動を短く記す。課題の受け入れとcloseは利用先の運用・許可に従い、PR作成だけを完了と呼ばない。
