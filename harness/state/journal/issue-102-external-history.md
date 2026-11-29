# 作業記録: Issue #102 外部コードソースの Git 履歴

## メタデータ

- 状態: 実装・ローカル検証完了（PR作成前）
- 作業場所: /workspace/okf-devkit-issue-102
- ブランチ: codex/issue-102-external-history
- 開始SHA: cee6f0558aa4a3cfb07857f0351def80ab1496a4
- 検証対象の製品・文書コミット: 0b62e5978839fbf217c24d73eba1099845360e96
- 開始・更新日: 2026-11-29 (JST)
- 作業者: Codex
- 証拠: [Issue #102 の合意済み仕様](https://github.com/shirashu687/okf-devkit/issues/102#issuecomment-7249396345) と上記SHAの実装・設計文書

## 目的・範囲

- 外部コードソースの履歴を使う stale と log の仕様を合意し、Issue #102 にコメントする。続いて Python・Node.js の実装、CLI互換検証、PR作成まで行う。
- ソースの自動取得・反映済み SHA の自動更新は既存の決定に従う。
- 完了条件は Issue #102 の仕様コメントと対応するPRを参照する。

## 開始時の状態と今回の変更

- 元の作業ディレクトリは #61 と #62 のマージ前だったため、別ディレクトリに最新 main を取得した。新規checkoutの開始時は git status --short に出力なし。
- Python と Node.js の実装、CLI互換テスト、利用者向け文書、変更宣言を追加・更新。

## 判断と根拠

- CONTEXT.md と Decision Record 0003・0004 を確認。反映済み SHA は文書への影響確認を記録する。外部 log の履歴範囲は設計判断として確認する。
- 現行 stale の外部履歴は未検証。現行 log と sync の log 工程は文書リポジトリを対象とする。
- 第1ラウンドで合意。stale は外部 HEAD に存在する一致ファイルの最終コミット日時を generated.at と比較し、一致なしを診断する。外部 log は --source で1ソースを明示した場合に実行し、layer_map のソース名付きルールで振り分ける。仕様化には to-spec、実装には implement を使う。
- 利用者は対象 Issue への仕様コメント投稿および実装を含む PR 作成を依頼済み。設計合意後にその順で行う。
- 第2ラウンドで未検証・失敗診断、ソース名と完全SHAによる既出判定、CLI互換テストを合意。外部 log の --range は任意とし、省略時は HEAD の第1親履歴全体を走査する。外部 log は文書リポジトリの log.baseline と反映済み SHA から独立する。
- 合意済み仕様を Issue #102 にコメントし、ready-for-agent に移行済み。上記作業ブランチを GitHub の同名ブランチに push し、main 向けの PR を作成する。

## 検証・review

- 開始SHA `cee6f05` を固定比較点にした。最終ローカル検証の対象は作業ツリーがクリーンな `0b62e59`。Linux の既存 Python 3.12 仮想環境と Node.js 24 を使用した。

| 検証 | 対象 | 結果 | 根拠 |
| --- | --- | --- | --- |
| 既存 Python テスト | 0b62e59 | 成功 | `tests/run_all.py` は exit 0、273件、失敗0、エラー0、スキップ5 |
| Node 依存の準備 | 作業ブランチのロックファイル | 成功 | `npm ci --cache /tmp/okf-issue-102-npm-cache` は exit 0。初回 `npm ci` は既定キャッシュを作れず失敗し、キャッシュの場所を変えて再実行 |
| 既存 Node テスト | 0b62e59 | 成功 | `npm test` は exit 0、成功30、失敗0、スキップ2 |
| Python / Node CLI 互換 | 907277f | 失敗 | `npm run test:compat` は Python の `mdit-py-plugins` 不足で既存のHTMLテスト3件が失敗 |
| Python / Node CLI 互換の再実行 | 0b62e59 | 成功 | プロジェクトの依存範囲内の `mdit-py-plugins` 0.7.0 を一時ディレクトリへ追加し、既存の Python を `OKF_TEST_PYTHON` で指定。exit 0、42件成功 |
| OKF 文書 | 0b62e59 | 成功 | `index --write`、`lint`（error 0 / warn 0）、`index --check` はすべて exit 0 |
| 影響文書、変更検査 | 0b62e59 | 成功 | `affected --base` と task / pull-request の変更宣言検査、`git diff --check` は exit 0。コマンド仕様、操作ガイド、構成、README、層ログを更新。過去のリリース記録・ADR は当時の記述であり、その他の候補は関連CLIの配置またはテストファイル全体を参照するため本文変更なし |
| GitHub CI / 独立 smoke | PR対象 | 未実行 | PR作成前のローカル記録。GitHub 側で確認する |

- TDD では3つの追加CLIテストについて、実装または修正の前に期待した失敗を確認し、修正後に成功を確認した。
- 仕様軸の独立 review は、取り込まれなかった side-parent の変更による誤判定、ソースの出典とローカルの既出判定の混同、および Unicode 区切りを含む件名の既出判定漏れを検出した。第1親の履歴とソース名付き出典の照合へ修正した。修正差分の再レビューで追加指摘なし。
- 標準軸の独立 review は、コミット済みファイルに対するワイルドカード除外、`doctor` のソース名付きルールの案内、Gitの初回コミット差分とキャッシュの比較キーを確認した。修正差分の再レビューで追加指摘なし。

## 摩擦観測とretroゲート

- 開始時に台帳を確認。評価中10件、試行中0件、採用0件。期限・見直し日の到来による処理対象なし。
- Issue、設計資料、作業差分、初回失敗と再試行、独立 review を照合。元checkoutとの版差は新規cloneで解消し、依存の不足は一時ディレクトリで補った。
- 初回レビューで既存契約との不一致を確認したため full retrospective を実施した。既存の照合候補に該当する事象を [IMP-0009](../../ledger.md) へ追加。回帰テストと再レビューで今回の変更を確認した。恒久ルールの判断待ちはなし。

## 残作業・妨げ・次の一手

- 上記作業ブランチを GitHub へ push し、Issue #102 に対応する main 向けの PR を作成する。GitHub CI の状態は PR で確認する。

## PR 統合レビュー

#103 と統合すると、外部ソースの orphan 警告にもベースライン照合用の glob が必要になる。Node.js 版と Python 版でソース名付きの glob を警告 ID に保存し、sync がローカルの重複警告をまとめるための情報はローカル glob に限った。両 CLI のベースラインに異なる外部 glob がそれぞれ記録されることを既存の互換テストに追加した。
