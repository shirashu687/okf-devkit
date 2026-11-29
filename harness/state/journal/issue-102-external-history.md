# 作業記録: Issue #102 外部コードソースの Git 履歴

## メタデータ

- 状態: 進行中（仕様確定・実装検証）
- 作業場所: /workspace/okf-devkit-issue-102
- ブランチ: codex/issue-102-external-history
- 開始SHA / 最新HEAD: cee6f0558aa4a3cfb07857f0351def80ab1496a4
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

- 追加した2つの CLI 互換テストは TDD の未実装時にそれぞれ失敗を確認。
- 必須既存テスト、CLI互換テスト全体、仕様軸・標準軸の review は実行予定。

## 摩擦観測とretroゲート

- 開始時に台帳を確認。評価中10件、試行中0件、採用0件。期限・見直し日の到来による処理対象なし。
- Issue・設計資料・作業ツリーを照合。元checkoutとの版差は新規cloneで解消。実装と検証は今後照合する。現段階で既存台帳の更新なし。

## 残作業・妨げ・次の一手

- 実装差分を固定し、既存の全件検証と2軸の review を行う。結果を記録して PR を作成する。
