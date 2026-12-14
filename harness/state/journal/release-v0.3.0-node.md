# PR #119 の Node.js 更新

2026-12-14 UTC、作業差分なしの codex/v0.3.0-release-prep、開始点 `74aa2c80a1591ff024c5747fcf06797c62926dbf`。以前の検証環境は [初回の記録](release-v0.3.0.md) を参照。

- [2026年12月9日の公式告知](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases) に基づき、CI とタグ配布で実行する Node.js を 24.24.0 に固定。旧環境の非対応メッセージの検査だけは 22.24.0 を使用する。メジャー版のみの指定ではキャッシュの古いパッチ版を選ぶ場合がある。
- OKF の仕様、CLI 0.3.0、engines.node、依存関係、lockfile、Actions の権限・トリガー・配布対象・既存の判定条件は維持。既存の Node 24 移行判断と過去の公開実績は変更しない。
- Linux x64 の公式配布物を nodejs.org/dist から取得し、それぞれの SHASUMS256.txt と照合。24.24.0 で npm ci、npm pack と新規プロジェクトへの導入を確認。導入版は 0.3.0、動作要件は >=24。init、index --write、check、render が成功した。22.24.0 で非対応診断の試験が成功した。
- 配布保護14件、パッケージ試験3件、リポジトリの lint、索引、HTML 42ページに合格。変更後の PR CI は各ジョブの setup-node ログで実行版を確認する。タグ配布 workflow は未実行。
