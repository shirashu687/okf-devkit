# okf-devkit のコンテキスト

## プロジェクト

okf-devkit は、ソースコードと OKF 0.2 / 0.3 ドキュメントの対応を保つ CLI である。Python実装は src/okf_devkit/、Python不要のNode.js実装は src/node/、node/cli.mjs は互換入口、scripts/ は配布・CI処理、標準テストは tests/、利用者向け説明は README.md にある。

## 正本と用語

- Markdown と Git の履歴がドキュメントの正本である。
- docs/ は OKF バンドルで、docs/CONVENTIONS.md が frontmatter、リンク、文書書式（Backlog Item 型を含む）を定める。
- Backlog ID は、ファイル型 Backlog の Markdown ファイル名にある、設定済み接頭辞と4桁の連番の組（例: `B-0001`）。
- Backlog の依存先は、現在の項目に着手する前に完了が必要な同じ Backlog の項目。前提となる項目を `blocked_by` に記録する。
- 親は、現在の項目が属する同じ Backlog のまとまりを表す項目。`parent` は親を一つ指定する。
- Backlog ラベルは、作業の振り分けに使う `labels` の値。文書の分類には `tags` を使う。
- 着手可能な項目は、未着手で、直接の依存先がすべて有効な完了日を持つ完了項目になった Backlog Item。
- このリポジトリの課題は GitHub Issues で管理する。triage ラベルは Issue のラベルであり、進捗は open / closed で表す。
- **Issue 原稿**は、作業中に見つけた課題を後で確認・起票できるように残した投稿前の内容。課題の進捗は起票後の GitHub Issue で管理する。
- Obsidian はリポジトリルートの同じ Markdown を読むUIであり、別の正本や専用コピーを作らない。個人状態の `.obsidian/` はGit管理外とする。
- 生成 index.md のリンク形式は対象の `okf.yml` の `index.link_style` が決める。`Doc.bundle_rel` はバンドルルート起点の識別子。ルート索引の `okf_version` が 0.3 なら OKF の相対パスと信頼の規則を使う。
- 上流スキルは開発者が選べる[任意プラグイン](harness/project/skill-profile.md)。両製品の `capture-improvements` はリポジトリ独自の明示呼出スキル。
- okf-devkitの「固定版」は、導入対象として指定した完全Git SHAまたはReleaseの特定tgzを指す。「配布物」は利用者へ渡すtgzであり、OKF文書から生成する閲覧用HTMLとは区別する。

### コードの根拠

- **コードソース**は、文書が根拠とするコードを含むリポジトリ。文書と同じリポジトリの場合も、別のリポジトリの場合もある。
- **ソース名**は、文書が外部のコードソースを参照するための名前。開発環境ごとにリポジトリの配置が異なっても、同じコードソースを同じ名前で参照できる。
- **反映済み SHA**は、外部コードソースについて、文書への影響を確認し、必要な更新を済ませた範囲の末尾を示すコミットの識別子。文書更新が不要と判断した変更も確認済みの範囲に含む。

## ドメイン文書の配置

このリポジトリは single-context で扱う。新たな用語や後戻りしにくい判断は、既存の CONTEXT.md を更新するか、必要になった時点で docs/project/decisions/ に Decision Record を追加する。空の用語集や ADR は先に作らない。

## ハーネスの作業契約

- `harness/core/procedures/verify-report.md` は、対象版を固定して必須検証を `成功` / `失敗` / `未実行` / `実行不能` の4値で記録し、仕様軸と標準軸のreviewを分ける共通手順である。
- `harness/core/templates/worklog.md` は、通常・大の作業と中断時に使う状態記録のテンプレートである。実際の状態正本はconfigで定めたjournal内のworklogで、配置、コマンド、制約は `harness/project/config.md` が定める。
- `harness/core/procedures/handover.md` は、入口・config/制約・worklog・参照先の順に現物を照合して再開する手順である。上流handoffの一時文書はworklogの代替にしない。
- `harness/core/procedures/retrospective.md` は、作業開始・再開時の期限確認と、完了・中断時のretroゲートから `harness/ledger.md` の観測・候補・試行・採否・撤去記録へ接続する。トリガーのない回は通常報告で終了し、専用自動検知や定時起動があるとは扱わない。
