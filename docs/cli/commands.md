---
type: Reference
title: コマンド仕様
description: PythonとNode CLIのコマンドごとの入出力と検査モードの仕様。
tags: [cli, implementation]
status: stable
layer: cli
generated:
  by: process:codex
  at: "2026-12-30T01:55:28Z"
code_globs:
  - src/okf_devkit/backlog_workspace.py
  - src/okf_devkit/scaffold/AGENTS.md.tmpl
  - src/okf_devkit/scaffold/CONVENTIONS.md.tmpl
  - src/node/cli.mjs
  - src/okf_devkit/compat.py
  - src/okf_devkit/parser.py
  - src/okf_devkit/code_sources.py
  - src/okf_devkit/source_sync.py
  - tests/test_cli_facade.py
  - src/okf_devkit/commands/stale.py
  - src/okf_devkit/commands/check.py
  - src/okf_devkit/diagnostics.py
  - src/node/diagnostics.mjs
  - src/okf_devkit/resource_history.py
  - src/okf_devkit/resource_impact.py
  - src/node/resource-history.mjs
  - src/node/resource-impact.mjs
  - src/okf_devkit/affected_v1.py
  - src/okf_devkit/commands/affected.py
  - src/okf_devkit/commands/new.py
  - src/okf_devkit/commands/status.py
  - src/okf_devkit/commands/render.py
  - src/okf_devkit/commands/sync.py
  - src/okf_devkit/commands/init.py
  - src/okf_devkit/commands/setup_checks.py
  - tests/test_commands_b.py
  - src/okf_devkit/commands/index.py
  - src/okf_devkit/commands/log.py
  - src/okf_devkit/commands/lint.py
  - tests/test_commands_context.py
  - src/okf_devkit/gitutil.py
  - tests/test_gitutil.py
  - tests/test_config.py
  - tests/test_doc.py
  - src/okf_devkit/config.py
  - src/okf_devkit/commands/backlog.py
  - src/okf_devkit/commands/backlog_metadata.py
  - src/okf_devkit/doc.py
  - src/okf_devkit/cli.py
  - src/okf_devkit/yamlio.py
  - src/node/*.mjs
  - .github/workflows/ci.yml
  - scripts/ci_scope.py
  - tests/test_ci_scope.py
related:
  - /cli/architecture.md
  - /render/architecture.md
  - /scaffold/reference.md
  - /agents/operate-okf.md
  - /project/decisions/0003-external-code-sources.md
  - /project/decisions/0004-source-sync-baseline.md
---

# コマンド仕様

例の `okf` は導入済みの CLI に読み替える。Python 版と Node.js 版に共通する書き方は、`--root` と `--config` をサブコマンドの前に置く。引数の一覧は `okf <command> --help`、文書の新規作成は `okf new doc --help`、backlog の新規作成は `okf new backlog --help` で確認できる。[AI の日常操作](/agents/operate-okf.md)

Python 版の引数解析、コマンドへの振り分け、Git や文書モデルの処理については [CLI の処理構造](/cli/architecture.md) を参照する。

| コマンド | 入力・結果 | 書き込み条件 |
|---|---|---|
| check | 規約・目次・HTML生成可否・鮮度を点検。`--base` または `--paths` でローカルの変更を逆引き | 読み取り専用。要確認または検査失敗で exit 1 |
| init | バンドル、設定、Backlog 雛形を初期配置。`--templates` で全雛形を展開。`--agent` で hook を選び、`--runner` で案内の起動表記を選ぶ | 既存ファイルは通常スキップ。エージェント設定と `.gitignore` は `--force` でも保持 |
| --version | 実行中のパッケージの版を表示 | なし。プロジェクト設定は不要 |
| doctor | CLI の実体と版、設定、層の glob、hook 登録、Git 除外、旧 HTML 候補を表示 | なし。設定や層の定義を読めなければ exit 1 |
| upgrade --check | 現行の層・サイト名・配置を使って、配布 scaffold に対する一致・追加候補・差分を表示 | なし。差分があっても exit 0、比較できない対象があれば exit 1 |
| index | frontmatter から各階層の目次を計画 | `--write`。`--check` は差分があれば exit 1 |
| log | Git のコミットを層別履歴へ変換。外部の履歴は `--source <name>` で選択 | `--write`。`--range` / `--layer` で範囲を限定 |
| lint | OKF の書式を検査。0.3 でプロジェクト固有の規約も検査する場合は `--project` を指定 | エラーで exit 1。`--strict` は警告も対象。`--write-baseline` は警告を記録 |
| stale | 期日・コード更新・検証状態のレポート | 通常は指摘があっても exit 0。`--write-baseline` は警告を記録 |
| affected | `--base` との差分または `--paths` を文書へ逆引き。外部リポジトリは `--source <name>` で反映済み SHA を使い、`--base <ref>` で比較対象を明示できる | なし。対応文書と未カバーのパスを表示 |
| mark-synced | `mark-synced <source> <SHA>` で文書への反映を確認した外部コミットを指定 | 文書プロジェクトの `.okf/source-sync.json` に記録 |
| new doc | layer/type/title とテンプレートから文書を作る。`--code-globs` は複数指定可 | 新規 Markdown。`--index` を指定した場合は索引も更新 |
| new backlog | タイトルと優先度等から backlog 文書を作る | 新規 Markdown。`--index` を指定した場合は索引も更新 |
| backlog set | ID で指定した Backlog Item の進捗・依存・親・ラベルを更新 | 対象の Markdown。明示的な `--index` で索引も更新 |
| backlog migrate | ID 一件の既存表記から移行候補を表示 | `--write` のときだけ対象の Markdown に追記 |
| status | Backlog の進捗集計、または `--ready` で着手可能一覧 | なし。text/json 出力 |
| render | Markdown とアセットから HTML を作る。`--open` は生成先のトップページを開く | 既定は `_site/`。`--output docs` で従来の隣接配置を指定。`--check` / hook 時はブラウザを起動しない |
| sync | index → log → lint → stale をまとめて実行 | index/log 更新。log失敗は警告で継続し得る。`--gate` は差戻し判定で状態を書き込む |

`init --agent` の起動コマンドには作業ツリー内のプロジェクト位置が入る。初回の自動探索で使う Git ルート名の末尾の改行も含め、パスに改行がある場合は新規登録を省き、`.okf`・`.okf/hooks` がリンクやジャンクションの場合は初期化を中止する。`doctor` でも両方を警告する。POSIX のパスにバックスラッシュがあると両コマンドは警告し、PowerShell の hook は実行時に出力を止める。既存設定は保持されるので、移動後は同じ登録先を指定した `upgrade --check --agent all` などで差分を確認する。[終了 hook の手順](/agents/completion-hooks.md)

## 外部 Backlog の選択

- Git のローカル設定 `okf.backlogWorkspace` は、既存の外部 OKF ルート一つを指定する。絶対パスまたはその Git 作業ツリーのルートからの相対パス。親子・同一配置は不可。グローバル設定・include・別の作業場所の同名設定をたどらない。[設定例と解除方法](/agents/operate-okf.md#ローカルのbacklog)
- `--root` は操作を始めるプロジェクトを選ぶ。省略時は実行ディレクトリが属する Git の登録を確認する。作業ツリーより上の `okf.yml` があっても、その登録を優先する。登録値の `..` は相対パスの先頭でのみ使用できる。明示した `--root` は通常の `../my-work` や `sub/../my-work` を使える。リンクを経由して `..` の行き先が解釈によって変わる場合は、コマンドを実行する前に中止する。登録があれば `status`、`new backlog`、`backlog set`、`backlog migrate` と付随する `--index` だけが外部側の設定・語彙・雛形・ファイルを使う。外部側は Git 不要。単独の `index`、`render` やコードの差分確認は切り替えない。
- 実行の起点と登録先の上位にある `okf.yml` を確認する。登録パスまたはリンク解決後のパスと共有の `bundle_root`・既定の `_site` が同一または親子なら、外部 Backlog を開かない。登録先の親も一段ずつ解決するため、別名で共有文書の中に入り、そこからジャンクションで外へ出る経路も拒否する。任意の出力先や別途指定した設定による共有範囲は自動判定しない。
- 登録なし、または `--config` を明示したときは従来の設定を使う。Git 作業ツリーで登録を確認できない場合、空・重複、指定先の `okf.yml` や対象ディレクトリの欠落、外部側のバンドル境界を越える指定では中止する。自動作成や共有側への再試行はしない。新規作成には外部バンドル内の雛形が必要。タスク直下と、`--index` で巡回する場所のシンボリックリンクは使わない。
- 外部選択時はその旨を標準エラーに表示する。出力のタスクパスは外部側のプロジェクト相対。JSON の形式は同じ。対象の取り違えを防ぐため、旧版や別のクローンを使う前は参照先を再確認する。

## 結果と書き込みの境界

`affected` は対応文書に加えて未カバーパスも読む。`code_globs` がない文書とバンドル外のREADME等は自動逆引きの保証外なので、変更内容から別途確認する。

`affected` と `check` の差分照合では、パターンとパスが文字列として同じ場合も一致する。glob の `?` はスラッシュ以外の Unicode 1 コードポイントに一致する（例: `src/?.js` と `src/😀.js`）。
ローカルの変更はプロジェクトルート（通常は `okf.yml` の親）を起点にする。たとえば Git の `app/okf.yml` を使う場合、`app/src/main.js` は `src/main.js` として `layer_map` と `code_globs` に照合する。`affected --base` と `check --base` はコミット済みの差分にステージ済み・未ステージ・未追跡の変更を加える。全角空白だけのファイル名も変更として扱う。内外をまたぐ移動では内側のパスだけを調べる。`log` と `stale` の履歴もこの範囲に限定する。隣のディレクトリだけが変更されていれば `sync --gate` は書き込み前に終了する。名前付きの外部ソースは引き続きその Git ルートを基準にする。

初回コミット前は作業ツリーを調べ、`log` は追記をスキップする。`main` がない場合は実在する基準の SHA を `affected --base` へ指定するか、`affected --paths src/main.js` のように変更を渡す。
`sync` のlogはGitのコミット済み履歴だけを扱う。未コミット変更はlogに記録せず、logの警告・スキップを確認する。index更新や最終exit0からlog追記成功を推定しない。

`sync` で、同じ文書の接頭辞なし `code_globs` に一致するファイルがなく、`lint` の L10 と `stale` の orphan が重なる場合は、行番号付きの L10 を lint 欄に1件表示する。単独の `lint` と `stale` では、それぞれの診断を確認できる。名前付き外部コードソースの更新時刻が未検証の場合は stale 欄に表示する。
エイリアスやマージ経由で `code_globs` キーを指定した文書では、診断の行番号がキーの定義元、参照箇所、またはマージキーを指す。

`stale` の指摘と `sync --gate` の同じlint error再検出はexit0になり得る。gateは初回errorでexit2、同一error集合の再検出ではexit0としてループを抑える。指摘が解消したことやCI成功を意味しない。
`render --hook` はHTMLを書き込み、成功時 `{}` / exit0、失敗時exit1。モデル継続のblock判定は返さない。終了イベント用advisory adapterは失敗をstderrへ出してexit0にするため、そのexit0を生成成功の証拠にしない。
`init --force` は既存の OKF 設定、文書やhookスクリプトを置換する。エージェント設定と `.gitignore` は例外で、常に保持する。設定の部分更新や新しい案内の移行に使わず、既存ファイルとの必要な差分だけを確認して更新する。初回導入時の登録と既存設定への追加は [終了hookの手順](/agents/completion-hooks.md) を参照する。

`upgrade --check` は、生成ガイドの frontmatter の生成時刻と、その時刻を含む初期化時のハッシュ値を比較から除く。来歴が分からない差分はファイル単位で手動確認として表示する。必要な変更は配布 scaffold と照合する。hook と Git 除外の追記箇所は [終了hookの手順](/agents/completion-hooks.md) を参照する。既存の初期化で `--runner` や `--agent` を指定した場合は、比較時にも同じ値を渡せる。`doctor` の hook 診断は設定の読み取り結果で、実行環境の確認には製品側のイベント検証を使う。

## まとめて点検する

`okf check` はプロジェクト規約を含む厳格な lint（目次の検査 L13 を含む）、HTML の生成検査、鮮度の検査を実行する。OKF 0.3 でもプロジェクト規約を検査する。ファイルの生成・更新やブラウザの起動は行わない。既知の警告も含めた全体点検であり、ベースラインによる差分比較は下記の個別コマンドを使う。

- 差分の調査は任意。`okf check --base <変更前のSHA>` または `okf check --paths src/main.js` で `affected` と同じ候補と未カバーを確認できる。指定は片方だけ。両コマンドの `--paths` にはプロジェクト相対のファイルパス（例では `src/main.js`）を指定する。削除済みのパスも照合できる。末尾が `/` または `\` のディレクトリ指定は展開せず、終了値1で停止する。ローカルの `--base` 比較では移動前と移動後のパスをそれぞれ照合し、層の skip 設定を個別に適用する。外部ソースの差分には `affected --source` を使う。
- lint のエラー・警告、HTML の警告、鮮度の警告、外部履歴の未確認、未カバーのいずれかがあれば終了値1。実行エラーも失敗として扱う。更新時期の警告は同じ文書ごとにまとめ、その他の情報通知は件数で表示する。個別の根拠は `okf stale` で確認する。
- 候補があるだけでは失敗しない。終了値0でも本文の内容や人による検証は保証しない。AI は候補と実装を照合し、本文を修正してから `sync` で目次と設定済み履歴を更新し、再点検する。

### check --format json v1

Node.js と Python の `check --format json` は読み取り専用で、実行開始後の想定内失敗を含め stdout に単一 JSON を返す。不正 UTF-8 を読み取った場合も検査を停止する。起動・引数解析エラーは保証外。既定と `--format text` は同じ表示。

`schema_version` は数値 1。`checks` は affected、lint、render、stale の順で、それぞれ `status`、`reason`（固定コードまたは null）、`result`（結果または null）を持つ。`diagnostics` は実行不能の固定コード・重要度・メッセージを返す。

| 工程 | result と状態 |
| --- | --- |
| affected | #134 の [affected v1](#affected---format-json-v1)。未指定は skipped / NO_COMPARISON_REQUESTED。比較不能は unavailable / AFFECTED_UNAVAILABLE。一部調査なら needs_review / PARTIAL_COMPARISON。未カバーなら needs_review / UNCOVERED_PATHS。変更ゼロや候補だけなら passed |
| lint | [lint v1](#lint---format-json-v1) の strict・project 相当（目次も含む）。指摘は needs_review / LINT_FINDINGS |
| render | `warnings` は警告件数。警告ありは needs_review / RENDER_WARNINGS |
| stale | `pending` は警告と外部履歴未確認、`notices` はその他の通知の件数。要確認ありは needs_review / STALE_FINDINGS |

実行エラーが起きた工程は unavailable / `<工程名>_UNAVAILABLE`。その後の工程は skipped / PREVIOUS_STAGE_UNAVAILABLE。設定読込等で開始できなければ全工程を skipped とし、全体の診断は CHECK_UNAVAILABLE。 JSON モードでは、`exclude`・`reserved` などの起動時設定が所定のリストまたはマップでなければ、null も含めこれに該当する。差分を指定したときは `layer_map` のルールを affected 工程で、Backlog 語彙の型は lint 工程で、`layer_dirs` の型は描画工程で検証する。`stale` はマップ、`draft_days` は安全に表現できる整数として検査し、不正なら鮮度工程を STALE_UNAVAILABLE とする。全体の `status` は unavailable を優先し、次に needs_review、その他は passed。

有効な入力での終了値は従来の判定を維持する。未カバー、lint の指摘、描画警告、鮮度の要確認、実行不能は終了1。部分比較だけで終了1にはならない。自動化では終了値と全体・工程状態の両方を読み、比較が未指定、部分、不能であれば必要な調査を保留する。描画と鮮度は件数だけを返し、本文・URL・生エラーを含む詳細は返さない。共有前に結果の相対パスや ref の公開可否を確認する。

## 既知の警告を除いて検査する

現在の警告を確認してからベースラインを作成する。相対パスの起点はプロジェクトルート。

```sh
okf lint --write-baseline lint-baseline.json
okf stale --write-baseline stale-baseline.json
okf lint --baseline lint-baseline.json
okf stale --baseline stale-baseline.json --format json
```

比較時は、ベースラインと一致する警告を出力から除き、新規警告が1件でもあれば exit 1 になる。照合には文書のリポジトリ相対パス、診断種別、対象とその出現回数を使う。行番号が変わっても照合できる。同じ文書・同じ glob の `outdated` は、指摘が続く限り一致する。警告が解消すれば比較は成功する。警告が後で再発したときに検知したい場合は、解消時にファイルを更新する。

`lint` のエラーは常に表示され、exit 1 になる。エラーがあれば `--write-baseline` でもファイルは更新されない。警告の記録に成功した場合は `--strict` を併用していても exit 0 になる。既存の同じ検査モードのベースラインは `--write-baseline` で更新できる。CI では確認済みのベースラインを Git で管理し、`--baseline` を指定する。欠落・不正・異なるコマンドや lint モードのファイルは exit 1 になる。OKF 0.3 の `--project` を使う場合は、記録と比較の両方で指定する。

ベースラインを指定しない `lint`、`stale`、`sync` は従来の終了条件で動作する。`stale --format json` は有効なベースラインでの比較時も診断の配列を返す。情報通知は警告ベースラインの対象外。

### 未編集の生成ガイドの通知

`init` で生成した `okf.yml` の `stale.suppress_scaffold_unverified` を `true` にすると、バンドル直下の `AGENTS.md` と `CONVENTIONS.md` のうち、初期化時の内容と一致する文書の `unverified` 通知を `stale` と `sync` の出力から省く。該当文書を編集すると通知は再び出る。設定の既定値は `false`。レビュー状態とその他の診断はそのまま使う。

既存プロジェクトでは、初期化直後の内容を確認できる文書だけを `stale.scaffold_hashes` に登録できる。キーはファイル名、値は元の UTF-8 文書から BOM を除き改行を LF に揃えた SHA-256（小文字の16進数、引用符付き）を指定する。ハッシュ未登録の文書は通常どおり通知する。

### lint --format json v1

Node.js と Python の既定は `--format text`。`--format json` は検査開始後の想定内失敗を含め、標準出力に JSON を1個返す。引数解析と起動失敗は保証外。`--write-baseline` との併用は終了2で拒否し、書き込みは行わない。

| 項目 | 意味 |
| --- | --- |
| `schema_version` | 数値 1。未知の追加項目や診断コードを許容する |
| `status` | `passed` は有効な指摘ゼロ、`needs_review` は警告またはエラーあり、`unavailable` は検査を完了できない状態 |
| `scope` | `lint-0.2`、`lint-0.3`、`lint-0.3-project` のいずれか。取得不能なら null |
| `counts` | ベースライン適用後の `error` と `warning` の件数。検査不能なら null |
| `diagnostics[]` | `code`（L1 等のルール ID、実行失敗は `LINT_UNAVAILABLE` または `BASELINE_UNAVAILABLE`）、`severity`（error / warning）、プロジェクト相対の `path`、1 始まりの `line`、固定の `message` |

位置を特定できない行や、安全に表示できないパスは null。OS のパス区切りだけを `/` に揃え、ファイル名に含まれるリテラルの逆スラッシュや、デコード結果が曖昧なパスは省略する。JSON モードで無効な UTF-8 の設定・文書を読み取った場合は `unavailable` とする。診断はパス、行、コード、重要度の順で並ぶ。パスは Unicode コードポイント順、null は先頭。同じ診断が複数あれば発生件数を保持する。診断文には本文、リンク先、例外の詳細を含めない。相対ファイル名にも機密が入り得るため、共有前に確認する。

通常の警告だけなら終了0でも `needs_review`。エラー、`--strict` での警告、`--baseline` 適用後に残る警告、実行失敗は終了1。状態と終了値の両方を読む。

## 外部リポジトリのコードを参照する

文書プロジェクトの `okf.yml` に外部コードソースを登録する。`path` は作業ツリーのルートを指定する。相対パスは文書プロジェクトルートが起点。`path_env` を指定した場合は、その環境変数の空でない値を優先する。英字で始まるソース名に英数字、`_`、`-` を使える。

```yaml
code_sources:
  - name: app
    path: ../app-repo
    path_env: APP_REPO_DIR
```

文書の `code_globs` に `app:src/**` を書くと、`app` 内の `src/` を参照する。接頭辞のない `src/**` は従来どおり文書プロジェクト内を参照する。`lint` は配置を確認して根拠ファイルを照合する。ソースの未配置・未登録と、配置済みで一致するファイルがない場合は、それぞれ理由を警告する。OKF 0.3 バンドルでこのプロジェクト固有の検査を使うときは `lint --project` を指定する。

```powershell
okf affected --source app --base main
```

`--base` を明示すると、指定ソースで指定した ref と現在の HEAD が分かれた地点からの変更と、作業ツリーの未コミット変更を集める。配置先、比較対象、共通の起点を確認できない場合は「差分未確認」を警告し、終了コード `0` を返す。外部ソースの調査ではソース名が一致する `code_globs` から対応文書を探し、未カバーのパスも表示する。文書側の `layer_map` はローカル変更の調査に適用する。

`stale` はソースの HEAD に存在するファイルをソース名付き `code_globs` で絞り、第1親の履歴で一致ファイルが最後に変わったコミットの日時を `generated.at` と比較する。結果は `outdated`（文書の生成後に更新）、`orphan`（HEAD に一致なし）、`external-unverified`（チェックアウト未配置や浅いクローンなどで履歴を確認できない）で区別する。作業ツリーだけの変更は判定に使わない。他のソース、ローカルコード、文書の期限の検査を続け、指摘があっても終了コードは `0`。

### 外部ソースのコミットを層別ログへ取り込む

`okf.yml` の `layer_map` にソース名とパターンを指定する。例えば下記の設定では、`app` の内部コードを除き、`app` の `src/` に対する変更を `api` 層へ、文書リポジトリの `src/` に対する変更を `shared` 層へ振り分ける。各パスで対象ソースの最初の一致を採用する。

```yaml
layer_map:
  - {glob: "app:src/internal/**", layer: skip}
  - {glob: "app:src/**", layer: api}
  - {glob: "src/**", layer: shared}
```

```powershell
okf log --source app --dry-run
okf log --source app --range v1.0..HEAD --layer api --write
```

`--range` を省略すると選んだソースの HEAD から第1親をたどれる全履歴を調べる。明示したリビジョンは同じソースで解決する。`log.baseline` は文書リポジトリの履歴に適用する設定で、外部の取り込み範囲は `--range` で調整する。`doctor` はソース名付きのルールを表示し、履歴上の一致を確認するための `log --source … --dry-run` を案内する。ソース指定なしの `log` と `sync` のログ工程は文書リポジトリの履歴を扱う。

`--write` で文書リポジトリの層別ログに追記する。`--layer` を省略すると設定された `log.layers` を使う。エントリ末尾の `ソース名:完全SHA` で出典を示し、同じ出典のコミットは各層で一度だけ追記する。外部ソースの未配置、浅いクローン、無効な範囲、履歴取得の失敗は終了コード `1` となり、ログへの書き込みは行わない。

### 反映済み SHA から調べる

最初に、文書が反映済みのコミットの完全な SHA を `okf mark-synced app <SHA>` で登録する。既知の基準がある場合はその値を使う。既知の基準がない場合は、文書と照合した外部コードの版を最初の基準にする。

```powershell
okf affected --source app
okf affected --source app --include-working-tree
```

`--base` を省略すると、反映済み SHA とコマンド開始時に固定した外部 HEAD の SHA を直接比較し、両方の SHA を表示する。必要な Git オブジェクトが手元にあれば、履歴が分岐している場合や浅いクローンでも比較できる。`--include-working-tree` はこのモードにステージ済み・未ステージ・未追跡の変更を加える。変更がゼロ件なら終了コード `0`。反映済み SHA が未登録である場合や、外部 Git の配置・比較に必要なオブジェクトを確認できない場合は、理由を表示して非ゼロで終了する。`--base <ref>` で比較対象を明示する調査も利用できる。

対象までの変更について必要な文書更新と更新不要の判断が済んだら、表示された対象 SHA を `okf mark-synced app <SHA>` に渡す。通常の更新は現在の反映済み SHA と同じコミットか、その子孫へ進める。履歴の書き換えなどで別系統の版を新たな基準とする場合は、文書を再照合して `.okf/source-sync.json` の該当ソースの変更を Git 上でレビューする。状態ファイルは文書と同じリポジトリにコミットする。`sync` は反映済み SHA を更新しない。

更新の競合が出たら、先に実行している更新の終了を待って再試行する。強制終了のあとにロックが残った場合は、更新中のプロセスがないことを確かめてから、空の `.okf/source-sync.json.lock` ディレクトリを取り除く。

## OKF のバンドル仕様を選ぶ

新規バンドルを OKF 0.3 として生成するには、初回の `index --write` より前に `okf.yml` の `index.okf_version` に `"0.3"` を指定する。既存バンドルではルート `index.md` の `okf_version` が優先され、索引更新は既存のメタデータと手書き部分を保持する。版宣言の追加・変更は手動で行う。新規生成時の既定は 0.2。

`index --write` と `sync` の索引更新は、先頭の frontmatter を除いた本文だけで自動生成マーカーを探す。独自のマーカーを設定した場合も同じ。YAML の値やコメントにあるマーカーはそのまま残し、本文にマーカーがなければ末尾に追加する。本文に正しい順序で1組あれば、その区間だけを更新する。frontmatter のある索引では BOM、改行、未知のキーを含む原文を生成区間の外で保持する。

- 開始行と終端行は列頭から `---` だけを書く。ファイル先頭の BOM 1個は保持する。列頭の区切りに余分な空白や BOM があると、後の水平線を終端と取り違えないよう停止する。YAML のブロック文字列内で字下げした区切りはそのまま使える。
- 0.3 では YAML 文書の終わりを示す `...` やその後のコメントを含められる。その場合も frontmatter を閉じる `---` が必要。旧版で `...` 自体を終端にできるのは、そこまでの YAML で `okf_version` を 0.1 または 0.2 と確認できる場合だけ。版未宣言の場合は `---` で閉じる。
- 複数行の独自マーカーでは LF・CRLF・CR を同じ改行として照合し、既存のマーカー自体の改行は保持する。生成部分の直前が単独 CR の場合は、追加する改行と結合しないよう生成部分に CRLF を使う。

区切りが曖昧な場合や、本文のマーカーが片方だけ、逆順、重複の場合は、未作成分を含めどの `index.md` にも書き込まない。該当ファイルを退避して区切り行と本文を確認し、修正後に `index --write` を再実行する。`sync` の履歴更新は別に実行される。

OKF 0.3 では、予約ファイル以外の Markdown に空でない `type` があればコンセプトとして扱う。型のない Markdown や未知の型を含むバンドルも読み込める。`lint` は OKF の書式を検査し、独自の型・レイヤー・根拠コード・索引の最新性も検査する場合は `lint --project` を使う。0.2 と版未宣言の既存バンドルには従来の検査を適用する。

0.3 の HTML では CommonMark のリンク、GFM テーブル、脚注を表示する。パスは記述ファイルからの相対、または先頭 `/` のバンドルルート基準で解決する。版が 0.2 以前、または未宣言の場合に限り、相対のパスフィールドをバンドルルートから再試行する。Markdown 本文のリンクにはこの再試行を適用しない。廃止済み文書の `superseded_by` は後継文書として表示する。注意の対象は `status` が文字列の `deprecated` の文書に限る。後継を解決できない場合や参照が自身に戻る場合、循環に入る場合は [HTML に注意を表示する](/render/navigation.md)。この表示は `render` の警告件数や `check` の終了値に影響しない。

0.3 の信頼ラベルは `generated.at` 以降の有効な `verified` から決める。同時刻の検証も含み、`generated` がなければ有効な検証をすべて評価する。`team:` は機械確認の扱い。以前の検証は原文に残る。HTML では[サイドナビの確認状況](/render/navigation.md)から、概念を現在の信頼ラベルで絞り込める。表示や絞り込みで `generated`・`verified` は変わらない。鮮度は `stale_after` と現在時刻を比べ、日付のみの場合は UTC の 00:00 とする。不正な値は `lint`、`stale`、HTML で表示する。プロジェクト独自の `code_globs` の変更検知は別に報告する。`sync` は 0.3 でもプロジェクトの規約を検査する。

## 新規文書の根拠コードと検査

`new doc` はバンドル内の雛形を優先する。標準の文書型で `templates` に明示指定がなく、ローカルに雛形がないときだけ同梱版を使う。独自設定で指定したファイルが欠けている場合はエラーになる。`new backlog` は初期配置時の起動表記を保持するためローカルの雛形を使う。詳しくは [初期配置](/scaffold/reference.md) を参照する。

`new doc` の `Project Overview`、`Architecture`、`Reference`、`How-To` には `--code-globs` が必要。その他の型では省略できる。生成後は本文を補い、目次を更新してから規約を検査する。雛形の記入例が残ると警告が出る。警告も失敗として扱う場合は、OKF 0.2 なら `lint --strict`、OKF 0.3 なら `lint --project --strict` を使う。

日本語タイトルでは `--slug` でファイル名を指定できる。`new --index` の索引更新に失敗した場合は、作成済みの Markdown を使い、原因を修正して `index --write` を実行する。

パッケージスクリプトが引数列の先頭で渡す区切り `--` は1個まで受け取る。`new doc` / `new backlog` では種類名の直後に置く。オプション列の途中にある区切りや追加の区切りは受け付けない。

## Backlog Item の進捗を更新する

```sh
okf backlog set B-0001 --state done
okf backlog set B-0001 --state doing --index
```

Python 版と Node.js 版で同じコマンドを使える。ID には `okf.yml` の `backlog.prefix` に従う接頭辞と番号を指定する。`backlog.dir` の直下に `B-0001.md` と `B-0001-follow-up.md` の両方がある場合は、同じ ID が複数あるためエラーになる。状態は `backlog.states` から選ぶ。

- `done` にすると、実行環境のローカル日付を `done_at` に記録する。すでに `done` で有効な完了日があれば保持し、欠落・不正な日付は補正する。ほかの状態を指定すると `done_at` を取り除く。
- `--state` では一件の Backlog Item の `state` と `done_at` を更新する。本文、他の frontmatter、改行形式を保持する。ID、状態、対象ファイルに問題があれば保存前にエラーを返す。
- 索引は `--index` を指定したときに更新する。Markdown に差分がない再試行でも索引を生成する。索引だけ失敗した場合は Markdown の状態を保持し、終了値 1 を返す。原因を直して `okf index --write` を実行する。

パッケージスクリプトが `--` を渡す場合は `backlog set` または `backlog migrate` の直後に置ける。同じプロジェクトの状態と既存の集計は `okf status` で確認できる。

## Backlog の依存・親・ラベルを編集する

```sh
okf backlog set B-0003 --blocked-by B-0001 --blocked-by B-0002 --parent B-0004 --label ready-for-agent
okf backlog set B-0003 --clear-blocked-by --clear-parent --clear-labels
```

`--blocked-by` と `--label` を繰り返すと、それぞれの一覧を置き換える。解除オプションは依存先とラベルを空リスト、親を null にする。同じフィールドの指定と解除は併用できない。任意で `--state` を同時に指定できる。変更するフィールドを一つ以上選ぶ。

`okf.yml` の `backlog.labels` が設定されていれば、完全一致するラベルだけ指定できる。依存先や親の欠落・重複・自己参照・循環などは、OKF 0.2 の `lint` と OKF 0.3 の `lint --project` で L16 として報告する。編集時に指定した変更が検証を通らなければ、保存前にコマンドが失敗する。メタデータの編集・移行・着手可能一覧は、設定された除外パターンを適用して同じ Backlog ID を解決する。

同じ Backlog で CLI の更新が重なった場合は競合を報告する。並行したコマンドが終了してから再実行する。プロセスが中断して `.okf-backlog.lock` ディレクトリが残った場合は、更新が走っていないことを確認してから空のロックディレクトリを取り除く。

## 着手可能な Backlog Item を一覧する

```sh
okf status --ready
okf status --ready --format json
```

`todo` の項目のうち、直接の依存先がすべて有効な完了日を持つ `done` なら着手可能。`dropped` の項目は依存先の完了に含めない。不正な依存は標準エラーに報告し、正常な着手可能項目を ID 順に返す。JSON の `total` は着手可能件数、`ready` の各要素は `id`、`path`、`title` を持つ。

## 既存の Backlog 表記を移行する

```sh
okf backlog migrate B-0003
okf backlog migrate B-0003 --write
```

プレビューは書き込まない。コード例の外にある単独の `Blocked by: B-0001, B-0002` 行と、設定された `backlog.labels` に一致する既存の `tags` が候補になる。依存行が複数あるか書式が曖昧なら、理由を表示して依存の移行を見送る。

`--write` は指定した一件の未設定フィールドだけに追記する。本文、タグ、既存フィールドは保持する。明示的な空リストも設定済みとして扱う。移行候補の参照が不正な場合は書き込まずエラーを返す。

## HTML のバンドル概要

`okf render` は OKF 0.3 以降のルート `index.md` に書いた `title`、`description`、`license` を、トップページの Backlog 進捗より前に表示する。すべて任意で、空白だけの値や文字列以外は表示しない。設定例と表示条件は [HTML の階層ナビと元ファイルを確認する](/render/navigation.md) を参照。

## 出力先と旧生成物の整理

旧生成物の整理は `render --output _site --cleanup-from docs --check` で計画を確認し、`--check` を外した明示実行だけで行う。通常の render / hook は旧出力を整理しない。hash・manifest で識別できる未編集生成物だけを新出力成功後に退避し、未知・編集済み出力は保持する。receipt と非上書き復元、旧新出力先の安全境界は [生成済みHTMLの整理](/render/output-cleanup.md) を参照する。

## 出典の再確認候補

ルート index に `okf_version: "0.3"` を宣言したバンドルで、現在の概念文書にある `sources`（単一マップまたは配列）を照合する。例は料金表を引用する手順と FAQ の両方に記す。

```yaml
sources:
  - id: fees
    resource: /資料/料金%20一覧.csv#国内
  - resource: okf-git://app/rules/fees.pdf
```

- `affected --base <ref>` と `check --base <ref>` はプロジェクトの共通祖先から HEAD、ステージ済み・未ステージ・未追跡（Git の無視対象を除く）を調べる。層別 skip の前の変更も出典に照合する。ローカルで比較指定がない場合や `--paths` では出典比較を行わない。
- 先頭の / はバンドルルート、それ以外は記載文書の親から解決する。クエリ・断片を除き一度だけ復号し、大小文字を区別して通常ファイルのパスに完全一致させる。glob 展開・本文解析はしない。移動は旧側の削除と新側の追加。現在の文書が参照する側だけを表示する。
- `okf-git://app/rules/fees.pdf` は devkit 独自の URL。汎用ツールの移動は保証しない。登録済みの小文字英字始まりの英小文字・数字・ハイフン（末尾ハイフン不可）の一意な名前と Git ルート相対パスを使う。大小文字衝突、認証情報、ポート、クエリ、断片、空・ドット区間、符号化した区切り、逆斜線、NUL は使えない。URL を開かず、設定から選んだ Git の記録とだけ照合する。リンク・サブモジュールやバンドル境界外は対象外。
- `check` は外部の出典差分を自動調査しない。`affected --source app --base <外部のref>` は選択した Git でローカルと同じ比較をする。`affected --source app` は分岐しても反映済み SHA と HEAD を直接比較し、作業中の差分を含めるには `--include-working-tree` を付ける。配置先は `path_env` でも切替可能。比較状態は更新しない。
- Git の基準・HEAD・index でリンクまたはサブモジュールだったパスは、配下の属性を調べず対象外にする。sparse checkout で作業ツリーにない `skip-worktree` ファイルは index の記録を現在の状態として扱う。
- 出典の変更だけでは終了値、コードの未カバー、`stale` の判定は変えない。出典の日時・生成日・検証日は比較基準に使わない。比較不能は変更なしと区別し、本文を更新した箇所または更新不要の根拠、未確認範囲を記録する。

### affected の JSON

`okf affected --json --base HEAD` または `okf affected --json --source app` の標準出力は単一オブジェクト。診断は標準エラー。終了値だけで比較成功を判断しない。

| キー | 読み方 |
| --- | --- |
| `comparison` | `source`（null はローカル）、`kind`（merge-base / saved、出典比較なしは default / paths）、指定 `ref`、実効 `base` と `head` の SHA、`working_tree`、`comparable` と `reason`。初回・浅い履歴・共通祖先不明・取得失敗は未検証。コード側の直接比較が成功しても出典の比較可否を確認する |
| `documents[]` | `document`、再確認候補かを示す `candidate`、根拠 `evidence[]`。`kind` は code / source。出典には文書内の1始まりの `position`、任意の `id`、照合可能なら `path` と外部の `source`、`before`、`current`、`stages`（committed / staged / unstaged / untracked）を持つ |
| 出典の `status` | added / modified / deleted / untracked が候補。unchanged は変更なし。明示パス不在は unresolved、曖昧な記述や非対応 URL は excluded、取得不能は unavailable、未選択や比較不能は unverified。`reason` で内訳を読む |
| `uncovered` | コード調査で対応文書のなかったパス。比較できなかった場合の空配列はカバーを保証しない |

### affected --format json v1

既定の表示は `--format text`。Node.js・Python とも `affected --format json` は調査開始後の失敗時も標準出力に JSON を1個だけ返す。不正な引数や起動失敗は保証外。旧版は `affected --help` で対応を確認する。`--json` は上記の従来形式で、併用できない。

| キー | 意味 |
| --- | --- |
| `schema_version`、`source` | 数値 1 と、外部ソース名（ローカルは null）。追加の任意項目や未知の診断コードを許容する。項目の削除・改名・型や意味の変更時は版を上げる |
| `comparison` | `mode`、`status`、比較元の `base_ref`、解決した比較元または反映済みの `base_sha`、実際に使った共通祖先 `merge_base_sha`、比較先 `head_sha`、作業ツリーを含める指定 `include_working_tree`（真偽値）。SHA は完全長。該当なし・取得不能な ref や SHA は null |
| `documents[]` | 候補ごとの文書プロジェクト相対 `path` と `matches[]`。各一致は変更 `path` と一致した全 `patterns[]`（外部の名前も含む元の code_globs）。出典だけなら matches は空。出典の根拠は任意の `sources[]` に従来形式と同じ位置・状態・段階・理由を保持。候補外の出典はトップの `source_observations[]`（文書 path と sources）を確認する |
| `uncovered_paths`、`excluded_paths` | コードの照合対象で文書がないパスと、layer_map 等で照合しなかったパス。変更パスはローカルではプロジェクト、外部では対象 Git ルートからの相対で、外部に文書側の除外は適用しない。区切りは `/`。各一覧内のパス・パターンは重複を除いて昇順。該当なしは空配列 |
| `diagnostics[]` | 固定の `code`、`severity`（warning / error）、人向けの `message`。文言で分岐しない |

- `mode=base` はローカルの既定 main または明示した `--base`（外部も可）。共通祖先から HEAD とステージ済み・未ステージ・未追跡を調べる。SHA だけでは作業ツリーを固定できない。出典比較は前節どおり明示時のみ。
- `mode=paths` は `--paths` の指定だけ。Git 比較なしで各 SHA は null。`mode=synced` は `--source app` の反映済み SHA から HEAD への直接比較。`--include-working-tree` のときだけ作業ツリーを加える。
- `resolved` は指定方式で調査できた状態。同一コミット・通常の分岐・変更ゼロを含む。`partial` は初回コミット前、ローカルの共通祖先不明による直接比較、共通祖先方式で比較元が HEAD より先（`BASE_AHEAD_OF_HEAD`）、安全上の値の省略など。`unresolved` は未登録（`SOURCE_NOT_REGISTERED`）、未配置、外部の共通祖先不明、比較元の解決失敗など。外部の明示比較で差分未確認は終了0、反映済み SHA の比較失敗は非0のまま。

共有可否を確認した端末で候補を1件取り出す例。ファイル名やブランチ名にも機密が入り得る。自動マスキングに頼らず、生の出力を共有しない。

```python
import json, subprocess
p = subprocess.run(["okf", "affected", "--format", "json", "--base", "main"], capture_output=True)
data = json.loads(p.stdout)  # 解析不能なら処理を止める
if data["schema_version"] != 1:
    raise SystemExit("未対応の版")
if p.returncode or data["comparison"]["status"] != "resolved":
    raise SystemExit("保留 " + str([d["code"] for d in data["diagnostics"]]))
candidate = next(iter(data["documents"]), None)
```

候補があれば一致した実装・出典と本文を照合する。例えば「再試行が実装3回、本文2回。どちらが仕様ですか」と担当者に確認する。候補がなくても未カバー・除外・未検証の出典を点検する。

## 自リポジトリの CI

PR と main への push では同じ10ジョブを起動する。変更に応じて省くのは Windows の Node.js 24 ジョブ内で行う両 CLI の出力比較だけで、Ubuntu の比較は毎回実行する。比較試験には一時プロジェクトを使い、本体の文書は別のジョブで検査する。

| 変更の範囲 | 両 CLI の出力比較 |
| --- | --- |
| PR で `docs/` 配下または `harness/state/journal/` 直下の Markdown（`.md`）の追加・編集だけ | Ubuntu（`docs`） |
| PR でルートの `README.md` だけ、または上記との組み合わせ | Ubuntu（`readme`）。共通 tgz の README と Python のパッケージ説明文は毎回原稿と照合する |
| Node・Python、共有資産、hook、依存、テスト、上記以外の harness、CI・配布、未知のパスを含む PR | Ubuntu と Windows（`full`） |
| main への push、削除・改名・リンク、空差分、判定不能 | Ubuntu と Windows |

`package` の PR 分類は `scripts/ci_scope.py` を使う。イベントの base と head がテストマージの両親に一致し、head が base を取り込み済みで、マージ結果と head のツリーが同じ場合だけ、固定 SHA 間の全パスを調べる。通常の非実行ファイルに限定し、分類処理や workflow 自身の変更、履歴不足や出力の欠落は全比較に戻す。PR の保護・上流検査は引き続き4環境で実行する。配布条件に使う main の CI では比較を省かない。

`self-check`（Repository docs）は完全な Git 履歴を取得し、`npm ci --ignore-scripts` と Python の editable 導入後に [本体の自己利用](/cli/node-runtime.md#本体の自己利用) の両 CLI の実体を確認する。`node node/cli.mjs --root .` と `python -m okf_devkit.cli --root .` のそれぞれで `doctor`、`lint`、`index --check`、`render --check` を実行する。古い index は差分検査で失敗する。`okf stale` は参考レポートとして表示し、指摘件数の閾値を設けない。warn を失敗扱いにする `lint --strict` は採用していない。

`render --check` は全ページとアセットをメモリ内で生成できるかを検証する。既存 HTML との差分を比較するコマンドではなく、HTML 未生成のクリーン checkout でも使える。生成 HTML を Git に追加する必要はない。通常のテスト・一時バンドル smoke と並行して、実際の docs バンドルを検査する。

通常 CI の Python 3.11 / 3.13 ジョブは、配布時と同様に `npm ci --ignore-scripts` を実行してから Python テストを起動する。実際の HTML を生成する終了 hook の検査では Node.js の依存、sh、PowerShell のいずれかが欠けると Actions 上で失敗する。各テストの実行結果は `Run tests` のログで確認できる。

PR の CI は Ubuntu と Windows の Node.js 24 で `npm run test:release` と `npm run test:package` を実行し、CI が一度作った同一の tgz を両 OS で検証する。移行診断の専用ジョブでは Node.js 22 から CLI を起動し、案内と終了コードを確認する。[タグから公開する手順](/agents/release-node.md)

## YAML処理の所有者

設定・frontmatterの解析とnewのscalar/flow生成は `yamlio.py` が所有する。コマンドの引数・終了値・生成文字列は維持し、通常のDoc/Bundleはyamlioの現在backendを読む。旧 `cli.parse_yaml` の直接呼出しは旧backend差替えの互換adapterを通る。YAMLを省略した環境では従来の厳格なsubsetと拒否メッセージを使う。
