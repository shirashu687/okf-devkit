---
type: How-To
title: 既存リポジトリの okf-devkit を更新する
description: 導入方式や設定が異なるリポジトリで、現状の棚卸しから必要な設定差分の確認までを進める手順と AI への依頼文。
tags: [agents, upgrade, migration]
status: stable
layer: shared
generated:
  by: process:codex
  at: "2026-12-23T05:05:36Z"
code_globs:
  - src/node/scaffold.mjs
  - src/node/runtime.mjs
  - src/node/setup-checks.mjs
  - src/okf_devkit/commands/setup_checks.py
  - package.json
  - src/okf_devkit/commands/init.py
  - src/okf_devkit/scaffold/**
related:
  - /agents/install-okf.md
  - /agents/operate-okf.md
  - /agents/completion-hooks.md
  - /cli/commands.md
  - /render/output-cleanup.md
---

# 既存リポジトリの okf-devkit を更新する

導入先の設定を読み、更新する箇所を確認する。CLI の配布版は okf-devkit v0.2.0 のように表し、バンドルが使う仕様はルートの `index.md` に OKF 0.3 のように記録する。CLI を更新した後も、バンドルの版は別途変更を指定するまで維持する。配布前に試す場合は対象機能を含むレビュー済みの完全 SHA を選ぶ。[公開版の取得手順](/agents/install-okf.md)

## 出典の変更確認を既存手順に加える

導入版の `affected --help` に `--json` があることとルート index の `okf_version: "0.3"` を確認する。既存の AGENTS.md・執筆規約を退避し、独自の指示を残して[日常の確認手順](/agents/operate-okf.md#コード変更後)だけを手動で統合する。再初期化や強制上書きは不要。既存の出典に ID を追加する必要もない。

`check --base <固定SHA>` と `affected --json --base <固定SHA>` で出典とコードの根拠を照合する。許可済みの外部 Git だけ `affected --source <登録名>` で調べ、保存済み SHA がなければ外部の `--base <SHA>` を付ける。候補ごとに修正点または更新不要の理由、未確認範囲を報告する。問題があれば今回の手順差分だけを戻す。

## AI に渡す更新プロンプト

**v0.3.0 から v0.3.2 へ**。公式プレリリースの公開後に、次の枠内を利用先の AI に渡す。複数のプロジェクトがある場合は対象の `okf.yml` のパスを添える。v0.2 系は先に「v0.2.0 から v0.3.0 へ」を参照する。

```text
このリポジトリの okf-devkit を v0.3.0 から v0.3.2 に更新してください。
1. Git ルートと対象の okf.yml の親を区別し、worktree・CLI の版・依存管理・独自設定と hooks を確認。対象が曖昧なら停止。v0.2 系は先に公式の移行手順を参照。
2. https://github.com/shirashu687/okf-devkit/releases の v0.3.2 で tgz と release-manifest.json を SHA256SUMS と照合。配布元・版・タグの SHA・tgz のサイズとハッシュも確認し、未公開・不一致なら変更せず報告。
3. 旧版・依存設定・ロック・hooks・設定原本（未追跡分、独自値、他の hook 込み）を作業ツリー外へ退避し、原本と照合後に対象の OKF 登録だけを停止。既存方式で検証済み tgz または Python 用の同じコミットに固定。文書・Backlog・設定・作業中の変更は保持。
4. 対象の okf.yml のある場所で okf doctor を実行。次に okf upgrade --check --agent claude,codex,copilot を実行（登録済みの製品に絞る）。同版の docs/agents/upgrade-existing-okf.md に従い、同じ OS・Git 相対位置の別の空リポジトリで生成。原本の独自値と他の hook を残し、必要なコマンドとラッパーだけ更新。強制初期化は禁止。
5. 同じ対象で okf --version、okf affected --base HEAD、okf check --base HEAD、okf log --dry-run、okf stale を確認。書き込みを伴う okf sync --gate は対象内の変更を含む隔離コピーで出力と差分を確認。
6. okf --root . render と更新した hook コマンドを手動実行し、対象の新しい HTML と親・隣・他 worktree の無変更を確認し、製品で内容を確認後に再有効化。問題時は登録を止めて今回の変更だけを戻す。実イベントと手動検証を区別し、差分・結果・未検証事項を報告。
```

## v0.3.0 導入済みの終了 hook を更新する

公開済みの v0.3.0 の生成コマンドとラッパーは Git ルートを使う。`app/okf.yml` のような配置では親のプロジェクトを処理するおそれがある。パッケージを更新しても既存の設定やスクリプトは変わらない。

1. **設定を編集する前に**、現在の固定版、manifest と lockfile、`.okf/hooks/`、各製品の設定原本を未追跡分も含めて作業ツリー外へ退避する。独自値と他の hook も含め、退避した内容が原本と一致することを確認してから、対象の OKF 登録だけを一時停止する。
2. [v0.3.2](/project/releases/v0.3.2.md) など修正を含む固定版を選び、対象プロジェクトで `okf doctor` を実行する。次に `okf upgrade --check --agent claude,codex,copilot` を実行する。`--agent` には停止前の登録先だけを指定する。配布前はレビュー済みの完全 SHA を使い、版番号だけで判断しない。`doctor` の「登録あり」は設定の存在しか示さない。パスに改行や POSIX のバックスラッシュがある場合や、`.okf`・`.okf/hooks` がリンクやジャンクションの場合は、旧コマンドの実行やリンク先への上書きを避ける。退避先の内容とリンクの参照元を確認し、通常のディレクトリと改行のないパスを用意してから次に進む。
3. **別の空ディレクトリ** で `git init` し、本番と同じ相対位置（例は `app/`）を作る。その中で修正版の CLI を絶対パス等で指定し、`okf --root . init --agent claude` のように必要な製品を選ぶ。Claude 用は実行先と同じ OS で生成する。実プロジェクトでの `init --force` は使わない。
4. 生成した `.okf/hooks/render_hook.sh` と `.ps1`、`agent_stop.sh` と `.ps1` の差分を確認し、独自編集を残して反映する。[各製品の設定](/agents/completion-hooks.md) は退避した原本を基に、OKF 用の `Stop` または `agentStop` の起動コマンドだけを更新する。Codex の `commandWindows`、Copilot の `powershell` も確認する。`timeout` などの独自値と他の hook は残し、登録を重複させない。
5. 対象で厳格なラッパーを手動実行した後、設定内のコマンドを読み、対応するシェルで対象ディレクトリと Git ルートから直接実行する。標準エラーと対象の `_site/index.html` の内容や更新日時、親・隣・別 worktree が未変更であることを確認する。`{}` と終了値 0 だけでは成功を判断できない。製品で変更内容を再確認してから再有効化する。実イベントの発火確認は別に行う。
6. 復旧時は今回の登録を停止し、退避した設定・スクリプト・固定版と lockfile を照合して今回の変更分だけを戻す。後から加えた編集は残す。旧版でサブディレクトリの自動登録は停止したまま、対象で `okf --root . render` を使う。

## v0.2.0 から v0.3.0 へ

1. 作業ツリーとローカル専用のファイルを別々に退避する。今の CLI の固定版、ファイル型 Backlog の件数・状態（`status --format json`）と `status --ready` を控える。未追跡のタスクは Git の履歴から戻せない。
2. 導入先の管理方式で対象の固定版へ更新し、`check --help` で機能の有無を確認する。未公開の変更を試す場合はレビュー済みの完全なコミット SHA を使う。新しい設定キーや Backlog のデータ変換は不要。既存の登録やファイルはそのまま使える。
3. 旧版で引数なしの初期化をした場合は `upgrade --check --agent all` で従来の構成と比較する。新規の既定は `none`。全雛形と全登録を前提にする自動導入は `okf init --templates --agent all` へ変更する。全登録だけなら `--agent all`、Codex だけなら `--agent codex` を指定する。登録先を減らしても既存設定は自動削除されない。再初期化や `--force` は不要。
4. 作業ガイドの読み取り手順を `check` にまとめ、実コードを `check --paths` に渡して対応文書と指摘を確認する。同梱の `Project Overview` は新規作成時の状態が `stable` から `draft` に変わる。既存のローカル雛形が優先されるため、従来の雛形がある環境では生成結果を確認する。既存文書の状態は維持される。記入例が残るものは本文を補う。Backlog の状態と着手可能な項目を更新前と比較する。
5. 戻す場合は固定版と lockfile、変更した案内・設定を退避時の内容に戻す。追加したタスクや並行編集は保持する。旧版では `affected`、`lint`、`index --check`、`stale`、`render --check` で個別に確認する。

### 外部 Backlog の切り替えと復旧

`okf status --help` に `okf.backlogWorkspace` がある版だけがローカルの Git 設定を解釈する。既存ファイルの移動・再初期化は不要。[確認手順](/agents/operate-okf.md#ローカルのbacklog) で切り替え前後の件数と ID を比較する。個人用の索引を直すときは、外部側を指定して `okf --root "../my-work" index --write` を実行する。

旧版は登録を無視する。切り替え前に、今回追加した設定は `git config --local --unset okf.backlogWorkspace` で解除し、以前の値がある場合は復元する。以後は外部側を明示して `okf --root "../my-work" status --ready` などを使う。設定の解除は進捗変更の取り消しではない。データを戻す必要がある場合は、バックアップと現物を照合し、以降の編集を残す。

### 雛形の移行と旧版に戻す場合

既存の `_templates/` はそのまま維持できる。新規に全雛形を展開したい場合は `init --templates` を選ぶ。公開版 v0.2.0 の初期配置全体を再現する指定は `init --templates --agent all` である。

最小構成で作成した環境を v0.2.0 に戻す場合は、切替前に同じレイヤーと起動表記で空の一時ディレクトリへ全展開し、必要な不足分だけを対象の `_templates/` にコピーする。旧版は未配置の文書雛形を自動で補わない。既存の編集やローカルタスクを上書きしない。

### Python から Node.js に切り替える場合

既存の仮想環境を残し、同じ作業ルートと設定で両方の CLI を明示して `status --format json`、`status --ready`、`render --check` を比較する。ローカル専用の Backlog なら両方に同じ `--root` を付ける。差があれば切替を保留し、起動元と設定を確認する。一致したら AI の案内、CI、終了 hook の起動先だけを順に切り替える。問題があれば退避した起動設定に戻す。

## v0.2.0 へ更新する前に

1. 開発シェル、CI ジョブ、終了 hook を起動する環境で `node --version` と Node.js のパスを確認する。POSIX では `command -v node`、PowerShell では `Get-Command node` を使う。CI のセットアップ指定に加え、使っているバージョン管理ファイルやコンテナイメージも確認する。
2. それぞれを Node.js 24 以上へ更新した後、v0.2.0 の固定版と lockfile を更新する。CLI の `--version` と終了 hook の実際の起動先を確認する。
3. Node.js 22 を更新できない場合は、導入済みの互換版と lockfile を維持する。固定し直す場合は v0.1.0 の公開 tgz または切り替え前の Git SHA を選ぶ。[固定版の選び方](/agents/install-okf.md#node-の版を選ぶ)

## 利用先の AI に貼り付ける依頼文

`<対象版>` は、公開済みのリリースタグまたは確認済みの完全 Git SHA に置き換える。先に「診断のみ」で実行し、差分が分かったら「指定した差分を反映」に変更できる。

```text
このリポジトリに導入済みの okf-devkit を調べ、対象版へ更新できるようにしてください。
対象版: <対象版>
作業モード: 診断のみ
OKF 文書仕様: 現行を維持。0.3 への変更は、影響と手順を提案してください。

1. リポジトリのルールと Git 状態、CLI の実体と版、導入元の固定方法、manifest・lockfile を確認してください。
   Node.js 版の場合は、開発シェル、CI、終了 hook それぞれの Node.js の版と実行パスを確認してください。
   okf.yml、バンドルルートと index.md の版、既存の文書・テンプレート・レイヤー・履歴パス、
   Git 除外、エージェント設定と hooks、生成 HTML の配置を確認してください。複数バンドルは個別に扱ってください。
2. 利用先の CLI で可能なら doctor を実行し、対象版の upgrade --check で現行設定を比較してください。
   コマンドがない版では CLI の実体と設定ファイルを確認してください。対象版を用意するときは、既存作業ツリーを変更せずに使える環境を選んでください。
   診断結果を「そのまま使う」「追加・変更する」「判断が必要」に分け、根拠、対象ファイル、変更案を示してください。
3. 「指定した差分を反映」の場合は、指定した対象だけを更新してください。既存のパッケージ管理方式と CLI 起動方法を保持し、
   既存の未コミット変更、プロジェクト固有の設定・文書・hooks を保護してください。init --force での置換は避けてください。
   OKF 0.3 への変更を指定した場合は、下の「バンドルを OKF 0.3 に切り替える」に従ってください。
4. 更新後は選んだ CLI の実体と版を確認し、lint、index --check、render --check、stale を実行してください。
   OKF 0.3 で利用先の規約も検査する場合は lint --project を使ってください。
   必要に応じて index --write で索引を更新し、差分が自動生成領域に収まっていることを確認してから再検査してください。
   変更点、実行した検証と結果、未検証事項、差分単位の戻し方を報告してください。
```

依頼文と一緒にこのガイドの URL を渡す。利用先で URL を取得できない場合はガイドの本文も渡す。[更新ガイドの URL](https://github.com/shirashu687/okf-devkit/blob/main/docs/agents/upgrade-existing-okf.md)

## 導入先ごとの確認

| 対象 | 確認する内容 |
| --- | --- |
| CLI と依存 | npm / pnpm / Yarn / Python のうち実際に使っている手段と、manifest・lockfile・固定された配布元を照合する。Node のローカル起動や Python の仮想環境を使い、`--version` がない版はパッケージのメタデータから確認する。 |
| `okf.yml` | 実際のルート、`layers` / `layer_dirs`、順序に意味のある `layer_map`、`log.paths` / `log.baseline`、`index.link_style`、文書やコード走査の除外を照合する。既定値と同じ項目でも、明示設定した理由を確認できるまでは保持する。 |
| 案内とテンプレート | 既存の `AGENTS.md`、`CLAUDE.md`、執筆規約、雛形のうち、CLI の起動表記や生成先が古い部分を直す。利用先独自の説明、語彙、テンプレートは差分を見て残す。 |
| hook・Git 除外 | 実際に使うエージェントの設定と呼出先を追う。`doctor` の hook 表示は静的確認。イベントを試した場合は別途記録する。既存の `.gitignore` に必要な規則だけを足し、実際の出力ファイルで `git check-ignore` を確認する。 |
| 旧 HTML | 生成先と Git 状態を確認し、必要なら `render --cleanup-from <旧出力先> --check` で候補を出す。削除・移動は別の作業として、手書きや由来不明のファイルを保持する。 |

`upgrade --check` が使える場合は、初期化時と同じ `--agent` / `--runner` を選ぶ。比較一覧の「手動確認」は、該当ファイルを配布雛形・ガイドと比較して判断する。不明な初期化オプションは推定として報告する。初回設定との比較が必要なら、別の空の Git 作業ツリー内で同じ相対位置に初期化して参照する。

## バンドルを OKF 0.3 に切り替える

OKF 0.3 対応の CLI が動作することを確認し、先に現在の版で検査結果と差分の基準を取る。未宣言のバンドルも、版を決めるまでは現行のまま扱う。

1. `resource`、`sources[].resource`、`computation`、`executor.resource`、`attester.resource`、`superseded_by` のうちローカルを指す値を確認する。文書からの相対パス、またはバンドルルートからの `/...` 表記に直す。バンドルルートへの旧版の再試行だけで解決している値を優先する。URI、クエリ、フラグメント、出典の範囲を記した説明は意味を保つ。
2. `generated.at` と `verified[].at` の前後関係を確認し、過去の検証履歴を保存する。信頼表示を上げる目的で履歴や時刻を書き換えない。必要な文書を実際に再確認する。`stale_after` に時刻を書く場合はオフセットを含め、日付だけなら UTC の開始時刻になることを確認する。
3. ルートの `index.md` の frontmatter に `okf_version: "0.3"` を設定する。任意の `title`、`description`、`license` と拡張キー、手書きの前後文を残す。生成マーカーの中は CLI の索引更新に任せる。導入先が持つ独自の執筆規約と必須チェックも確認する。0.3 でも従来の型・レイヤーなどを検査したい場合は `lint --project` を使い、CI の起動引数も確認する。
4. 変更前後の diff と検査結果を確認し、固定した CLI の版と仕様変更を記録する。戻す場合は、この更新で触ったパッケージ固定とロックファイル、版宣言、移行対象の個別差分を元に戻す。並行作業の変更を含む一括リセットは避ける。

[上流の OKF 0.3 変更一覧](https://github.com/open-knowledge-format/open-knowledge-format/blob/527e81aff55992be21507e97004286789126f88c/SPEC.md#13-changes-from-v02)
