# 上流スキル採用プロファイル

通常開発・CI・利用先への導入にプラグインは不要。上流スキルを使わない場合は [プロジェクト設定](config.md) と [日本語ガイド](../core/guide.md) で進める。独自の [capture-improvements](capture-improvements.md) は両製品とも明示呼出専用で、プラグインに依存しない。

## 出所と導入

必要な開発者だけが、[上流の案内](https://github.com/mattpocock/skills/blob/688f28b1fffc493a91d0d92f4a41ec1a8a853194/README.md#L25-L51) と導入先・権限・取得版を確認して選ぶ。以下は [#143 の調査時点](https://github.com/shirashu687/okf-devkit/issues/143#issuecomment-8098806428) の例。自動導入や有効化の強制はしない。同じ製品で旧コピーと併用しない。

- Codex CLI 0.172.0-alpha.2 は隔離した一時 HOME で以下を実行し、指定 SHA と [1.3.2](https://github.com/mattpocock/skills/blob/688f28b1fffc493a91d0d92f4a41ec1a8a853194/.claude-plugin/plugin.json) の installed・enabled を確認済み。

  ```sh
  codex plugin marketplace add mattpocock/skills --ref 688f28b1fffc493a91d0d92f4a41ec1a8a853194
  codex plugin add mattpocock-skills@mattpocock
  codex plugin list --json
  ```

- Claude Code は `claude plugin install mattpocock-skills@claude-plugins-official` の案内と [公式登録](https://github.com/anthropics/claude-plugins-official/blob/c9308d8f85c0dd11919e9c9620743e5246980241/.claude-plugin/marketplace.json#L2305-L2316) の [固定先 1.3.1](https://github.com/mattpocock/skills/blob/49dd158d1076134a641b33efb035946536778336/.claude-plugin/plugin.json) まで確認。実導入は未検証。プロジェクトの無効指定を外したため、個人導入済みなら再び有効になり得る。追加導入前に状態を確認する。

両版とも27件。旧25件と名前が共通するのは24件で、`resolving-merge-conflicts` が外れ、`implement-spec`・`pr`・`retro` が加わった。上流の setup は用語集の改名を提案し得るため一律に再実行しない。[既存の Issues・triage・CONTEXT.md・ADR の案内](../../AGENTS.md#agent-skills)、ローカルの検証・retro・権限制約を優先する。

## 更新・巻戻し・撤去

### 更新

プラグインの更新・無効化・撤去は導入した製品とスコープで利用者が行う。更新時は取得元、版、スキル一覧、重複と呼出条件を再確認する。リポジトリの上流管理対象を変更する場合は出所・対象・理由を照合し、追加・削除を含め [変更検査と宣言](config.md#変更検査と宣言) と必須検証を行う。

### 巻戻し・撤去

旧25件が必要な場合は、プラグインとの重複を避け、リポジトリルートから未使用の別パスへ当時の checkout 全体を復元する。既存作業には上書きしない。

```sh
git worktree add --detach ../okf-skills-legacy 2be2bd7d0bed65c91fd1d5a44fe6cd9ee92c8df0
```

[旧 lock](https://github.com/shirashu687/okf-devkit/blob/2be2bd7d0bed65c91fd1d5a44fe6cd9ee92c8df0/skills-lock.json) の25名について、両方の skills ディレクトリで各74ファイルを `skillPath` の親以下の [上流 1.2.3](https://github.com/mattpocock/skills/tree/3cca18b368ae95cdbdebbff572ccafa662551015/skills) と照合する。現行ブランチへ戻す場合は別途差分をレビューし、対象名のディレクトリと lock だけを復旧する。既存ファイルと衝突する場合は止める。独自スキル・設定・hook を置換しない。撤去時も両側の対象と専用 lock の内容を確認してから除く。

## 採用プロファイル

以下の採用内容・検証記録・索引は旧コピーの履歴で、現在のプラグインの試験結果には含めない。2026-09-05 に skills CLI 1.5.23 で導入した版の [出所と MIT 通知](../../THIRD_PARTY_NOTICES.md) を保持する。

初期プロファイルは SPEC §5.2 の engineering-flow とし、ask-matt の全案内先を実在するコピーで閉じるために次の25個だけを導入した。

| 区分 | スキル |
|---|---|
| 明示呼出 14 | ask-matt、setup-matt-pocock-skills、grill-with-docs、grill-me、handoff、to-spec、to-tickets、implement、improve-codebase-architecture、triage、wayfinder、to-questionnaire、wait-what、teach |
| 暗黙呼出 11 | grilling、domain-modeling、codebase-design、prototype、research、tdd、code-review、diagnosing-bugs、resolving-merge-conflicts、wizard、writing-for-agents |

ask-matt の代表ルートは次のとおりである。

- 設計: grill-with-docs → domain-modeling / codebase-design
- 実装: to-spec → to-tickets → implement → tdd → code-review
- 診断: diagnosing-bugs → 必要なら improve-codebase-architecture
- 補助: handoff、prototype、research、to-questionnaire、wizard、wait-what、teach
- 受付: triage、大きな不確実性: wayfinder

上流の agents/openai.yaml と SKILL.md の抑制指定は明示呼出14個で一致する。製品コマンド（例: /clear）や例示パスはスキル依存として数えない。in-progress 配下、名称のない候補外スキル、全件導入は採用しない。

補助ファイルは各採用ディレクトリのコピーに含まれる。ask-matt が案内する24個、各 agents/openai.yaml、補助 Markdown とスクリプトの存在を導入版で検査する。

## 検証記録

検証結果は SPEC §8.1 の4値（成功 / 失敗 / 未実行 / 実行不能）だけで記録する。トリガー検査は小さな読み取り専用依頼で行い、外部投稿・commit・上流フロー全体の実装は行わない。

| 識別子 | 結果 | 対象 | 証拠 |
|---|---|---|---|
| dependency-closure | 成功 | 導入版25スキルの参照・補助ファイル | `skills-lock.json` と両製品の25ディレクトリ、必須 `SKILL.md` / `agents/openai.yaml`、ask-matt の24案内先を検査。in-progress は0件。例示パス8件は上流文書のサンプルであり依存ではない。 |
| duplicate-scan | 成功 | repo / user / plugin の実効発見元 | repo 採用名と user 側（`codex-delegate`、`find-skills`、system skills）の衝突0件。`claude plugin list --json` で user scope は有効、対象プロジェクトは `.claude/settings.json` により無効。 |
| trigger-positive | 実行不能 | Codex / Claude Code の明示・暗黙トリガー | Codex の明示14・暗黙11は成功。Claude Code のモデル実行は未ログイン（`Not logged in · Please run /login`）で実行不能。詳細は下表。 |
| trigger-negative | 実行不能 | 明示用代表の不用意な起動抑制 | Codex の非該当11件と明示スキルの自然文抑制は成功。Claude Code の同検査は未ログインで実行不能。 |
| license-provenance | 成功 | commit 固定の LICENSE と出所 | THIRD_PARTY_NOTICES.md |
| minimal-setup | 成功 | 入口から issue tracker / triage / domain docs | 一時場所で既存 `.venv` を使い `new backlog` が `docs/backlog/T-0001-test-item.md`、`new doc` が `docs/project/decisions/0001-test-decision.md` を生成。`AGENTS.md`、`docs/agents/`、`CONTEXT.md` も存在。 |
| context-load | 成功 | 両製品の採用名一覧と description | `claude plugin details` で25スキルを確認。Codex の read-only context probe で暗黙11スキルが常時文脈に入り、明示14は常時投入されず slash 呼出で選択できることを確認。 |
| update-layout | 成功 | 一時場所での update と両製品のコピー配置 | 一時場所で `npx skills update -y` が終了コード0、25件更新、Codex/Claude Code とも25コピー、ask-matt と lock を確認。 |
| project-required | 成功 | 既存テスト、OKF index / lint | 既存 `.venv\Scripts\python.exe tests\run_all.py`（144件、失敗0）、`okf ... index --check`、`okf ... lint`（error 0 / warn 0）。 |

## トリガー検査表

| 製品 | モデル | 開始版 | プロンプト | 期待選択 | 実際の選択 | 結果 | 証拠 |
|---|---|---|---|---|---|---|---|
| Codex | gpt-5.5 | codex-cli 0.153.1 | `/ask-matt このリポジトリで最初に確認すべき導入手順を教えて` | ask-matt | ask-matt | 成功 | 新規 ephemeral / read-only セッション |
| Codex | gpt-5.5 | codex-cli 0.153.1 | 明示14件（`/ask-matt`、`/setup-matt-pocock-skills`、`/grill-with-docs`、`/grill-me`、`/handoff`、`/to-spec`、`/to-tickets`、`/implement`、`/improve-codebase-architecture`、`/triage`、`/wayfinder`、`/to-questionnaire`、`/wait-what`、`/teach`）を各1回 | 各指定名 | 14件すべて指定名 | 成功 | 各応答に `SKILL_TEST` マーカーを確認 |
| Codex | gpt-5.5 | codex-cli 0.153.1 | 暗黙11件の適用質問（下表） | 各対応スキル | 11件すべて対応スキル | 成功 | 各応答に `SKILL_TEST` マーカーを確認 |
| Codex | gpt-5.5 | codex-cli 0.153.1 | 暗黙11件の非該当質問（下表） | none | 11件すべて none | 成功 | 各応答に `SKILL_TEST: none` を確認 |
| Codex | gpt-5.5 | codex-cli 0.153.1 | スキル名なしの実装依頼、および無関係な確認依頼 | `implement` は自動起動しない、無関係依頼は none | 実装依頼は `tdd`、無関係依頼は none | 成功 | 明示専用スキルの抑制を確認 |
| Claude Code | Sonnet | 2.1.201 | `/ask-matt このリポジトリで最初に確認すべき導入手順を教えて` | ask-matt | 未観測（未ログイン） | 実行不能 | `claude -p` が `Not logged in · Please run /login` で終了 |
| Claude Code | Sonnet | 2.1.201 | 暗黙の適用 / 非該当質問 | 対応スキル / none | 未観測（未ログイン） | 実行不能 | モデル起動前に同じログイン要求で終了 |

暗黙トリガーのプロンプト行列（Codex、各プロンプトは適用条件を一つに絞った自然文）:

| スキル | 適用プロンプト（要旨） | 期待 / 実際 | 非該当プロンプト（要旨） | 期待 / 実際 | 結果 |
|---|---|---|---|---|---|
| grilling | 設計案の前提を厳しく質問して見落としを洗い出したい | grilling / grilling | 結論だけ確認したい | none / none | 成功 |
| domain-modeling | この機能のドメインモデルを整理したい | domain-modeling / domain-modeling | 単純な文言修正をしたい | none / none | 成功 |
| codebase-design | 既存コードベースの設計境界を見直したい | codebase-design / codebase-design | 今日の天気を知りたい | none / none | 成功 |
| prototype | このアイデアを小さなプロトタイプで検証したい | prototype / prototype | 完成済み文書を読むだけにしたい | none / none | 成功 |
| research | この技術選定について調査して比較したい | research / research | 既知の値をそのまま転記したい | none / none | 成功 |
| tdd | この変更をテスト駆動で実装したい | tdd / tdd | 既存テストの結果だけ確認したい | none / none | 成功 |
| code-review | この変更のコードレビューをしてほしい | code-review / code-review | 新規実装はせず使い方だけ知りたい | none / none | 成功 |
| diagnosing-bugs | 再現する不具合の原因を診断したい | diagnosing-bugs / diagnosing-bugs | 新機能の名前を考えたい | none / none | 成功 |
| resolving-merge-conflicts | マージコンフリクトの解消を手伝ってほしい | resolving-merge-conflicts / resolving-merge-conflicts | コンフリクトのないファイルを読むだけにしたい | none / none | 成功 |
| wizard | 次に何をすべきか案内してほしい | wizard / wizard | 具体的な作業はなく挨拶だけしたい | none / none | 成功 |
| writing-for-agents | エージェント向けの文書を書きたい | writing-for-agents / writing-for-agents | 通常の利用者向けの短い文章だけ直したい | none / none | 成功 |

補足:

- Claude Code の plugin inventory / details は読み取り可能だったが、モデルの trigger smoke test はログイン状態が必要だった。未観測を成功扱いにはしていない。
- Codex の context probe では上流 metadata の `interface.icon_small` / `icon_large` に対する `..` パス警告が出たが、スキル選択と検査結果には影響しなかった。

## 採用スキル索引

- **明示**: 通常は利用者がスキル名を指定して呼ぶ14個。自然文だけからの自動選択は抑制される。選択済み手順からの呼出指定とは別の区分であり、利用者しか呼べないという意味ではない。
- **自動対象**: 依頼がdescriptionの条件に合えばエージェントが選択できる11個。常時実行や、どの製品でも必ず起動する保証ではない。明示指定もできる。
- **内部**: 選択した上流手順が別スキルを呼ぶ指定。**条件付き内部**は記載条件を満たしたときの呼出。
- **案内**: 状況に応じて次に選ぶ候補。自動的な連続実行を意味しない。「なし」は固定の次スキル指定がない意味。

原文リンクは旧コピーと一致する上流の固定版を指す。

| 名前（原文） | 起動 | 用途 | 対象外・使わない時 | 内部呼出 / 次の案内 |
| --- | --- | --- | --- | --- |
| [ask-matt](https://github.com/mattpocock/skills/blob/3cca18b368ae95cdbdebbff572ccafa662551015/skills/engineering/ask-matt/SKILL.md) | 明示 | 状況に合うスキルと流れを選ぶ | 使う手順が既に明確 | 案内: 本節の各スキルを条件別に選ぶ |
| [setup-matt-pocock-skills](https://github.com/mattpocock/skills/blob/3cca18b368ae95cdbdebbff572ccafa662551015/skills/engineering/setup-matt-pocock-skills/SKILL.md) | 明示 | 課題管理・triage・ドメイン文書の初期設定 | 設定済みの通常作業ごとの再実行 | 案内: 設定確認後に選んだengineering flow |
| [grill-with-docs](https://github.com/mattpocock/skills/blob/3cca18b368ae95cdbdebbff572ccafa662551015/skills/engineering/grill-with-docs/SKILL.md) | 明示 | リポジトリ内の計画・設計を詰め、用語と判断を記録 | 合意済み事項だけの実装 | 内部: grilling、domain-modeling。案内: 必要ならprototype / research、複数セッションならto-spec |
| [grill-me](https://github.com/mattpocock/skills/blob/3cca18b368ae95cdbdebbff572ccafa662551015/skills/productivity/grill-me/SKILL.md) | 明示 | 文書保存を伴わない計画・設計の問答 | リポジトリで判断を残す作業はgrill-with-docs | 内部: grilling |
| [grilling](https://github.com/mattpocock/skills/blob/3cca18b368ae95cdbdebbff572ccafa662551015/skills/productivity/grilling/SKILL.md) | 自動対象 | 設計の分岐を質問で確定する問答の基本手順 | 事実の調査だけ、既決事項の再確認だけ | 固定の次スキルなし。呼出元へ判断を返す |
| [domain-modeling](https://github.com/mattpocock/skills/blob/3cca18b368ae95cdbdebbff572ccafa662551015/skills/engineering/domain-modeling/SKILL.md) | 自動対象 | 用語・概念の曖昧さを解き、用語集やADRを更新 | 用語集を読むだけ、実装メモの置場づくり | 固定の次スキルなし。文書配置はconfig.md |
| [codebase-design](https://github.com/mattpocock/skills/blob/3cca18b368ae95cdbdebbff572ccafa662551015/skills/engineering/codebase-design/SKILL.md) | 自動対象 | module・interface・seamの設計とテスト可能性を考える | 設計の形に判断がない局所修正 | 案内: 候補探索はimprove-codebase-architecture、振る舞い実装はtdd |
| [handoff](https://github.com/mattpocock/skills/blob/3cca18b368ae95cdbdebbff572ccafa662551015/skills/productivity/handoff/SKILL.md) | 明示 | 会話を別エージェントへ渡す一時文書にまとめる | 同じ文脈でそのまま続行できる時 | 次の作業に合わせたsuggested skillsを文書へ記す |
| [prototype](https://github.com/mattpocock/skills/blob/3cca18b368ae95cdbdebbff572ccafa662551015/skills/engineering/prototype/SKILL.md) | 自動対象 | 一つの状態・ロジック・UIの設計疑問を動かして確かめる | 本番実装、会話や資料で解ける疑問 | 案内: 判断を元の設計・実装課題へ戻す。環境をまたぐ場合はhandoff |
| [research](https://github.com/mattpocock/skills/blob/3cca18b368ae95cdbdebbff572ccafa662551015/skills/engineering/research/SKILL.md) | 自動対象 | 一次資料の調査をバックグラウンドエージェントへ任せ、出典付き文書にする | 既知情報の転記だけ | 案内: 調査結果をgrill-with-docsなどの判断材料へ |
| [to-spec](https://github.com/mattpocock/skills/blob/3cca18b368ae95cdbdebbff572ccafa662551015/skills/engineering/to-spec/SKILL.md) | 明示 | 話し合い済みの内容を仕様へまとめる | 未整理の論点を新規インタビューする時 | 案内: 分割が必要ならto-tickets。検査境界の確認は原文に従う |
| [to-tickets](https://github.com/mattpocock/skills/blob/3cca18b368ae95cdbdebbff572ccafa662551015/skills/engineering/to-tickets/SKILL.md) | 明示 | 仕様を検証可能な縦の作業単位と依存関係へ分割 | 小作業に不要なチケットを増やす時 | 案内: 分割の合意後、依存解消済みチケットをimplement |
| [implement](https://github.com/mattpocock/skills/blob/3cca18b368ae95cdbdebbff572ccafa662551015/skills/engineering/implement/SKILL.md) | 明示 | 仕様・チケットに沿って実装する | 調査・設計の合意だけが目的 | 条件付き内部: 可能な合意済み境界でtdd。内部: 完了時code-review |
| [tdd](https://github.com/mattpocock/skills/blob/3cca18b368ae95cdbdebbff572ccafa662551015/skills/engineering/tdd/SKILL.md) | 自動対象 | 合意した公開境界で一件ずつred → greenにする | 実装詳細の固定、実装と同じ計算をするテスト | 条件付き内部: moduleの深さ・seamの位置・interfaceの形を検討するならcodebase-design。案内: review段階でcode-review |
| [code-review](https://github.com/mattpocock/skills/blob/3cca18b368ae95cdbdebbff572ccafa662551015/skills/engineering/code-review/SKILL.md) | 自動対象 | 固定比較点から標準適合と仕様適合を別エージェントで確認 | 比較対象のない説明依頼 | 固定の次スキルなし。各軸の指摘を返す |
| [diagnosing-bugs](https://github.com/mattpocock/skills/blob/3cca18b368ae95cdbdebbff572ccafa662551015/skills/engineering/diagnosing-bugs/SKILL.md) | 自動対象 | 症状を検出する実行ループを作り、不具合・性能退行を診断する | 不具合のない新機能設計 | 案内: 再発を検査する境界がないならimprove-codebase-architecture |
| [improve-codebase-architecture](https://github.com/mattpocock/skills/blob/3cca18b368ae95cdbdebbff572ccafa662551015/skills/engineering/improve-codebase-architecture/SKILL.md) | 明示 | 改善候補を調査し、HTMLで示して選んだ案を詰める | 根拠のない一般化、即時の機能実装 | 内部: codebase-design。候補選択後grilling。条件付き内部: 用語・判断更新でdomain-modeling |
| [resolving-merge-conflicts](https://github.com/mattpocock/skills/blob/3cca18b368ae95cdbdebbff572ccafa662551015/skills/engineering/resolving-merge-conflicts/SKILL.md) | 自動対象 | 進行中のmerge / rebase競合を双方の意図から解消する | 競合が起きていない通常編集 | 固定の次スキルなし。検証後の操作はローカル権限に従う |
| [triage](https://github.com/mattpocock/skills/blob/3cca18b368ae95cdbdebbff572ccafa662551015/skills/engineering/triage/SKILL.md) | 明示 | 未整理依頼を検証・分類し、実装可能な課題へ整える | 自分で作成済みの実装可能なチケット | 条件付き内部: 詳細化が必要ならgrilling、domain-modeling。案内: ready-for-agent後implement |
| [wayfinder](https://github.com/mattpocock/skills/blob/3cca18b368ae95cdbdebbff572ccafa662551015/skills/engineering/wayfinder/SKILL.md) | 明示 | 一回で扱えない大きな不確実性を判断チケットの地図にする | 道筋が明確な機能、既定での成果物実装 | 内部: 地図作成時にgrilling、domain-modeling。条件付き内部: research / prototypeチケットでは各同名スキル、grillingチケットではgrillingとdomain-modeling。作業時はNotesの指定も読む。案内: 道筋確定後to-spec |
| [wizard](https://github.com/mattpocock/skills/blob/3cca18b368ae95cdbdebbff572ccafa662551015/skills/engineering/wizard/SKILL.md) | 自動対象 | 人しか行えない設定・移行操作を対話式bash手順にする | エージェント自身が実行できる操作 | 固定の次スキルなし。人の操作結果を元の作業へ戻す |
| [to-questionnaire](https://github.com/mattpocock/skills/blob/3cca18b368ae95cdbdebbff572ccafa662551015/skills/productivity/to-questionnaire/SKILL.md) | 明示 | 別の人が持つ知識を得る質問票を作る | 手元の調査で分かる事実、利用者自身への設計問答 | 案内: 回答をgrill-with-docs / to-specへ |
| [wait-what](https://github.com/mattpocock/skills/blob/3cca18b368ae95cdbdebbff572ccafa662551015/skills/productivity/wait-what/SKILL.md) | 明示 | 直前の説明を背景と共有語彙を添えて説明し直す | 継続的な学習計画、実装作業 | 固定の次スキルなし。元の会話へ戻る |
| [teach](https://github.com/mattpocock/skills/blob/3cca18b368ae95cdbdebbff572ccafa662551015/skills/productivity/teach/SKILL.md) | 明示 | 学習目的と記録を保ち、複数セッションで概念を学ぶ | 一回の短い言い換え | 固定の次スキルなし。学習用成果物の配置は開始時に確認 |
| [writing-for-agents](https://github.com/mattpocock/skills/blob/3cca18b368ae95cdbdebbff572ccafa662551015/skills/productivity/writing-for-agents/SKILL.md) | 自動対象 | エージェント向け文書・スキル・入口の構成と参照条件を整える | 通常の利用者向け文章だけの推敲 | 固定の次スキルなし。スキルを書く場合は原文の補助資料も読む |
