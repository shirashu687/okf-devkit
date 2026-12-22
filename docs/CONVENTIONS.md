---
type: Convention
title: ドキュメント執筆規約
description: このバンドルの frontmatter 語彙・リンク規約・index/log 書式を定義する唯一の基準。
tags: [docs, okf, convention]
status: stable
layer: shared
generated:
  by: process:codex
  at: "2026-12-22T05:06:47Z"
code_globs:
  - src/node/backlog*.mjs
  - src/okf_devkit/commands/backlog*.py
  - src/node/history.mjs
  - src/okf_devkit/commands/log.py
  - src/okf_devkit/defaults.yml
  - src/okf_devkit/scaffold/CONVENTIONS.md.tmpl
related:
  - /AGENTS.md
  - /agents/issue-tracker.md
---

# ドキュメント執筆規約

このリポジトリの `docs/` は OKF 0.2 のバンドル。ここでは OKF 0.2 に加え、`okf lint` がこのバンドルで検査する語彙と書式を定める。[OKF 仕様](https://github.com/open-knowledge-format/open-knowledge-format)

`type` の具体的な値はバンドルごとに定める。このバンドルで使う値は §2 を参照する。

> このファイルは `okf init` が生成した雛形である。**プロジェクトに合わせて自由に書き換えてよい。**
> ただし語彙表（§2 / §5 / §1-1 の `layer`）を変えたら、`okf.yml` の対応するキーも必ず合わせること。
> 食い違うと lint の判定と本ファイルの記述が矛盾する。

---

## 1. frontmatter

### 1-1. フィールド一覧

| フィールド | 区分 | 必須 | 内容 |
|---|---|---|---|
| `type` | OKF 標準 | **必須** | §2 の語彙表の値のみ |
| `title` | OKF 推奨 | 推奨 | 人が読む表示名。`index.md` のリンク文言になる |
| `description` | OKF 推奨 | 推奨 | **一文**の要約（句点1つ、120字以内）。`index.md` の説明文になる |
| `tags` | OKF 推奨 | 任意 | 横断分類の文字列リスト |
| `resource` | OKF 推奨 | 任意 | このドキュメントが指す実体の URI（管理画面 URL 等） |
| `status` | OKF 標準 | 推奨 | `draft` / `stable` / `deprecated`。既定は `stable` |
| `stale_after` | OKF 標準 | 任意 | `YYYY-MM-DD`。この日を過ぎたら見直し対象になる |
| `generated` | OKF 標準 | 推奨 | `{ by: <actor>, at: <ISO 8601> }`。誰がいつ生成したか |
| `verified` | OKF 標準 | 任意 | `[{ by: <actor>, at: <ISO 8601> }]`。誰がいつ検証したか |
| `sources` | OKF 標準 | 任意 | 出典（provenance）。外部仕様書の URL など**実体を一意に指す URI**。glob は書かない |
| `code_globs` | 独自拡張 | **コード由来の文書は必須** | 根拠となるコードのパス/glob のリスト。§3 参照 |
| `layer` | 独自拡張 | **必須** | cli、render、scaffold / `shared` |
| `related` | 独自拡張 | 任意 | 関連ドキュメントのバンドル相対パスのリスト |
| `state` 他 | 独自拡張 | backlog のみ | §5 参照 |

> OKF v0.2 §5 は「プロデューサーは任意のキーを追加してよい」と明示している。`layer` / `related` / `code_globs` / backlog 系はその拡張。

### 1-2. 記述例

```yaml
---
type: Reference
title: API リファレンス
description: 全エンドポイントのリクエスト・レスポンス仕様。
tags: [api]
status: stable
layer: shared
generated:
  by: claude-code/opus-5
  at: 2026-01-01T10:00:00Z
verified:
  - by: human:your-name
    at: 2026-01-01T12:00:00Z
code_globs:
  - src/api/*.ts
related:
  - /project/glossary.md
---
```

### 1-3. Actor 表記（OKF v0.2 §7）

`generated.by` / `verified[].by` は次の3形式のいずれか。

| 形式 | 用途 | 例 |
|---|---|---|
| `<producer>/<version>` | AI エージェント・ツール | `claude-code/opus-5` |
| `human:<id>` | 人間 | `human:your-name` |
| `process:<id>` | 自動プロセス | `process:okf-devkit` |

**`verified` に `human:` が含まれるかどうかで信頼度が決まる**（OKF v0.2 §5.3）。

| `verified` の状態 | 信頼度 | 意味 |
|---|---|---|
| キー無し | *unverified* | LLM が書いたまま、人が未確認 |
| `human:` 以外のみ | *machine-confirmed* | 機械的な確認のみ |
| `human:` を含む | *human-reviewed* | 人がレビュー済み |

### 1-4. `status` と `state` は別物

混同が起きやすいので明記する。

| キー | 対象 | 値 |
|---|---|---|
| `status` | **ドキュメント自体**のライフサイクル（OKF 予約） | `draft` / `stable` / `deprecated` |
| `state` | **backlog アイテムの進捗**（独自拡張） | `todo` / `doing` / `done` / `dropped` |

---

## 2. `type` 語彙表

**この表にない値は使わない**（`lint` が error にする）。値は OKF 仕様の例に合わせて Title Case。

| type | 用途 | 主な置き場所 | テンプレート |
|---|---|---|---|
| `Project Overview` | プロジェクト全体像 | `project/` | project-overview.md |
| `Architecture` | 構造・データフロー・ER 図 | 各層 / `project/` | `_templates/architecture.md` |
| `Reference` | 一覧・仕様（API / コンポーネント / テーブル） | 各層 | `_templates/reference.md` |
| `How-To` | 手順書・使用ドキュメント | 各層 `guides/` | `_templates/how-to.md` |
| `Decision Record` | 設計判断の記録（ADR） | `project/decisions/` | `_templates/decision-record.md` |
| `Glossary` | 用語集 | `project/` | `_templates/glossary.md` |
| `Backlog Item` | やること1件 | `backlog/` | `_templates/backlog-item.md` |
| `Convention` | 執筆規約 | ルート | — |

`index.md` のセクション順もこの表の順で固定される（差分を安定させるため）。

---

## 3. `code_globs` — 更新検知の起点

ワイルドカード走査では `node_modules`、`dist`、`.git` に自動で降りない。根拠にする生成物のディレクトリがある場合は `src/dist/**` のように名前まで明示する。追加の走査除外は、プロジェクトルートを起点とした glob を `okf.yml` の `code_glob_exclude` に指定する。この設定は `lint` と `stale` のファイル走査に適用され、同じパスを直接指定した場合も除外される。

`okf.yml` を Git ルートより下に置く場合も、ローカルの `code_globs` と `layer_map` は同じプロジェクトルートから指定する。

**このドキュメントを導出したコードの場所**を書く独自拡張キー。仕組み全体の起点になるので、コード由来のドキュメントには**必ず書く**。

```yaml
code_globs:
  - src/api/users.ts
  - src/api/*.ts          # glob 可
```

- 値は文字列のリスト。文書プロジェクトのルートからの相対パスや glob、またはソース名付きの外部参照を指定する。
- **OKF 標準の `sources` と混同しないこと。** `sources` は出典（provenance）用で、`resource` には「実体を一意に指す URI」を書く仕様であり、glob パターンは書けない。監視用途を標準フィールドに載せると汎用 OKF ツールがリンクを解決できないため、独自キーに分離している（OKF v0.2 §5 は独自キーの追加を明示的に許可しており、consumer は未知キーを保持する）
- **必須となる type**: `Project Overview` / `Architecture` / `Reference` / `How-To`。`Convention` / `Glossary` / `Decision Record` / `Backlog Item` は任意。`status: deprecated` の文書は必須要件から除外される

ファイル型 Backlog の識別子・完了日・依存関係の規約は両実装の更新処理と照合する。層別履歴の書式はローカルと外部ソースの両方を確認する。過去のリリースノートでは配布条件を根拠にし、無関係な現在の実装全体を監視対象にしない。

| できること | コマンド |
|---|---|
| コード変更 → 更新すべきドキュメントの特定 | `okf affected --base <比較元の参照またはSHA>` |
| ローカルコードが消えた → 陳腐化の検出 | `okf stale`（*orphan*） |
| ローカルコードの方が新しい → 内容が古い候補の検出 | `okf stale`（*outdated*） |

別リポジトリのコードは `okf.yml` の `code_sources` に登録し、`app:src/**` のようにソースルートからの相対パターンを書く。`code_glob_exclude` は外部ソースのファイル走査でもソースルートを起点に適用する。外部 Git の差分を調べるときは `okf affected --source app --base <比較元の参照またはSHA>` を使う。 [外部リポジトリの設定とコマンド](/cli/commands.md)

---

## 4. リンク規約

OKF v0.2 §6 に従い、**バンドルルート起点の絶対パス**を推奨する。

```markdown
[用語集](/project/glossary.md)        ← 推奨（docs/project/glossary.md を指す）
[同階層のファイル](./other.md)         ← 可
```

- `related` フィールドも同じ絶対パス形式で書く
- **壊れたリンクはエラーにしない**（OKF v0.2 §11 が「壊れたリンクでバンドルを拒否してはならない」と規定）。`lint` は warn に留める
- リポジトリ内のコードを指す場合は、バンドル外なのでプロジェクトルートからの相対パスで書く（例: `src/app/main.ts`）

### 4-1. 生成 index のリンク形式

本文と `related` のリンク規約は維持したまま、自動生成される `index.md` のリンクだけを `okf.yml` の `index.link_style` で選べる。

| 値 | 起点 | 例 |
|---|---|---|
| `bundle-absolute`（既定） | バンドルルート | `docs/index.md` → `/project/index.md` |
| `relative` | その `index.md` の親ディレクトリ | `docs/index.md` → `./project/index.md`、`docs/backlog/index.md` → `./T-0001.md` |

許容値以外は設定エラーになる。`index --write` / `index --check` / `lint` / `sync` は同じ設定を使う。`Doc.bundle_rel` と `related` のバンドル起点の意味、ラベル・説明・並び順・マーカーは変わらない。生成リンクの空白・括弧・`%` はMarkdown用にエスケープされるため、本文へ手で転記しない。

---

## 5. Backlog Item 専用フィールド

| フィールド | 値 | 意味 |
|---|---|---|
| `state` | `todo` / `doing` / `done` / `dropped` | 進捗 |
| `priority` | `high` / `medium` / `low` | 優先度 |
| `effort` | `S`(数時間) / `M`(1〜3日) / `L`(1週間〜) / `XL`(数週間〜) | 工数 |
| `feasibility` | `A`(◎すぐできる) / `B`(○やればできる) / `C`(△要調査) / `D`(×現状困難) | 実現可能性 |
| `ai` | `full`(🤖) / `assisted`(🤖△) / `manual`(👤) | AI 活用度 |
| `cost` | `true` / `false` | 💰 コスト発生の有無 |
| `created` | `YYYY-MM-DD` | 起票日 |
| `done_at` | `YYYY-MM-DD` / `null` | 完了日。`state: done` なら必須 |
| `blocked_by` | Backlog ID の一覧 | 着手前に完了が必要な直接の依存先。省略時は空 |
| `parent` | Backlog ID 一つ / `null` | 親項目。省略時は親なし |
| `labels` | 空でない文字列の一覧 | 作業の振り分け用ラベル。省略時は空 |

ファイル型 Backlog の進捗は `okf backlog set <ID> --state <state>` で更新できる。ID は設定済みの接頭辞と4桁の連番を含むファイル名の先頭部分を使う（例: `T-0001`）。`done` にすると完了日を記録し、`done` 以外を指定すると `done_at` を除去する。手順と索引更新は [コマンド仕様](/cli/commands.md#backlog-item-の進捗を更新する) を参照。

依存先と親は、設定された Backlog ディレクトリ直下の Backlog Item を完全な ID で参照する。依存と親子のそれぞれで、自己参照と循環を避ける。`backlog.labels` を設定する場合は、大小文字や空白も含めて完全一致するラベルを使う。文書の分類には `tags` を引き続き使える。

作成時は、まず本文の `## やりたいこと` に概要を書く。ID 採番と既定の frontmatter は `new backlog` が設定する。依存先・親・ラベルは手で編集するか、`backlog set` で指定する。

---

## 6. `index.md` の書式（自動生成）

OKF v0.2 §8 に従う。**手で編集しない。**

- `index.md` は **frontmatter を持たない**。唯一の例外はバンドルルート `docs/index.md` の `okf_version: "0.2"` のみ
- エントリ形式は `* [Title](path) - description`
- `path` は `index.link_style` に応じたバンドルルート起点または index 親ディレクトリ起点のリンクになる
- `<!-- okf:auto:start -->` 〜 `<!-- okf:auto:end -->` の間だけがスクリプトの管理範囲。**その外側の前文は手書きしてよく、上書きされない**

```markdown
# server ドキュメント

（ここは手書き。自由に書いてよい）

<!-- okf:auto:start -->
## Reference
* [API リファレンス](/server/api.md) - 全エンドポイントの仕様。
<!-- okf:auto:end -->
```

---

## 7. `log.md` の書式（OKF 標準の粒度）

OKF v0.2 §9 に**そのまま従う**。独自の拡張はしない。

### ルール

1. **日付見出しでグループ化**する。見出しは ISO 8601 の `YYYY-MM-DD` のみ（`## 2026-01-01`）
2. **新しい順**に並べる
3. エントリは**散文**（prose）。箇条書き1項目 = 1つの意味のある変更
4. 先頭の太字プレフィックスは **慣例**であり、OKF が挙げる次の3種のみを使う

| プレフィックス | 使う場面 |
|---|---|
| `**Creation**` | 新規の機能・ファイル・エンドポイントの追加 |
| `**Update**` | 既存の変更・改善・**不具合修正**・リファクタリング |
| `**Deprecation**` | 削除・廃止・非推奨化 |

> 「Fix」は OKF の慣例に無いため使わない。**不具合修正は `**Update**` に含める。**

5. 粒度は **「1つの意味のある変更 = 1エントリ」**。既定では PR マージ単位（`git log --first-parent`）で生成する
6. 出典としてコミットハッシュ（と PR 番号）を行末に添える。`okf log` はこれを既出判定に使うため、**削除しない**
   外部コードソースから取り込んだエントリでは `ソース名:完全SHA` を添える。同じ SHA でもソース名が異なれば別の出典として扱う。

### 例

```markdown
# 変更履歴 — client

## 2026-01-01
- **Creation** ユーザー設定画面を追加した。 ([#12](https://github.com/OWNER/REPO/pull/12), `9fab31b`)
- **Deprecation** 旧テーマ切替 API を削除した。
```

### 配置

| ファイル | 記録するもの | 対応するコード |
|---|---|---|
| `docs/log.md` | リリース・大きな節目のみ（自動追記の対象外） | — |
| `docs/cli/log.md` | CLI 本体とサブコマンドの変更 | `src/okf_devkit/cli.py` ほかパッケージ本体 / 下記以外の `src/node/**` / `node/cli.mjs` / `tests/**` |
| `docs/render/log.md` | 閲覧用 HTML 生成の変更 | `src/okf_devkit/renderer.py` / `src/node/renderer.mjs` / `src/okf_devkit/assets/**` / `tests/test_render.py` |
| `docs/scaffold/log.md` | `okf init` が配る雛形と既定設定の変更 | `src/okf_devkit/scaffold/**` / `src/node/scaffold.mjs` / `src/okf_devkit/defaults.yml` / `tests/test_init.py` |

振り分けの正は `okf.yml` の `layer_map`（上から順に最初にマッチした層を採用する）。
この表を変えたら `layer_map` も必ず合わせること。

`docs/**` / `.okf/**` / `.claude/**` の変更は記録しない（ノイズになるため）。
`README.md` や `pyproject.toml` など層に属さないものは `shared` に落ちるが、`shared` は
自動追記の対象外（`log.layers` に含めていない）なので、必要なときに手で書くか
`okf log --layer shared --write` を明示的に実行する。

---

## 8. ファイル命名

| 対象 | 規則 | 例 |
|---|---|---|
| 通常ドキュメント | kebab-case | `deployment-flow.md` |
| ADR | `NNNN-<kebab>.md`（4桁連番） | `0001-use-postgres.md` |
| Backlog | `T-NNNN-<kebab>.md`（4桁連番） | `T-0001-readme-update.md` |
| 予約ファイル | `index.md` / `log.md` のみ | — |

新規Backlogは `okf.yml` の `backlog.prefix: T` に従って採番する。なおこのリポジトリの課題管理は GitHub Issues へ移管済みであり、旧 `B-0001`〜`B-0009` は Issue #4〜#12 へ移して削除した（[課題管理規約](/agents/issue-tracker.md)）。

`_` で始まるディレクトリ（`_templates/`）は**バンドル対象外**として扱われ、index にも lint にも現れない。

---

## 9. 記述スタイル

- 表・Mermaid 図・コードブロックを積極的に使う
- **推測で書かず、コードから読み取れる事実のみ**書く
- 既存のセクション構成・見出しレベルを勝手に変えない
- 1ファイルが長くなりすぎたら分割し、`related` と `index.md` で繋ぐ

---

## 10. lint ルール

`okf lint` が検証する内容。

| # | ルール | レベル | 根拠 |
|---|---|---|---|
| L1 | 非予約 `.md` にパース可能な frontmatter がある | error | OKF §11 |
| L2 | `type` が非空 | error | OKF §11 |
| L3 | `type` が §2 の語彙表の値 | error | 本規約 |
| L4 | `status` が `draft`/`stable`/`deprecated` | error | OKF §5.4 |
| L5 | `layer` が `okf.yml` の `layers` の値 | error | 本規約 |
| L6 | `generated.by` が Actor 表記 | warn | OKF §7 |
| L7 | `index.md` に frontmatter が無い（ルートの `okf_version` のみ例外） | error | OKF §8 |
| L8 | `log.md` の見出しが ISO 8601 かつ新しい順 | warn | OKF §9 |
| L9 | `description` が一文（句点1つ以内・120字以内） | warn | OKF 推奨 |
| L10 | `code_globs` がリスト型・各要素が非空文字列 | error | 本規約 |
| L10 | コード由来 type（§3）に `code_globs` がある | warn | 本規約 |
| L10 | `code_globs` の glob が1件以上マッチする | warn | 本規約 |
| L11 | `related` のリンク先が存在し、バンドル内に解決される | warn | OKF §11（壊れたリンクで拒否しない） |
| L12 | `Backlog Item` の `state` が語彙内 / `done` なら妥当な `done_at` がある | error | 本規約 |
| L13 | `index.md` が最新（`index --check` 相当）/ マーカーが破損していない | error | 本規約 |
| L14 | `sources` は、ある場合のみリスト型・各要素マップ型・非空 `resource` | warn | OKF §5.1 |
| L15 | 配布雛形の既知の記入例を frontmatter や本文に残さない | warn | 本規約 |
| L16 | Backlog ID、依存先、親、ラベルが §5 の規約を満たす | error | 本規約 |

---

## 11. 閲覧用 HTML

- 内容は Markdown で編集し、`okf render` で HTML を再生成する。
- `okf render` は既定でリポジトリルートの `_site/` に書き込む。バンドル内のディレクトリ構成を保ち、共有アセットは出力先の `_assets/` に置く。
- バンドル内リンクは、HTML 上で対応する `.html` を指す。書き換えの対象は生成する HTML 内のリンク。
- 旧来の隣接配置を使う場合は `okf render --output docs` を指定する。生成先と退避先は Git 管理から除外する。[生成済み HTML の整理](/render/output-cleanup.md)
- 終了 hook はローカルで HTML を生成する。モデルの継続判定を行うコマンドは `sync --gate`。[終了 hook の手順](/agents/completion-hooks.md)
