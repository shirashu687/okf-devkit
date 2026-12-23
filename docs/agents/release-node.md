---
type: How-To
title: Node.js配布物をDraft Releaseで検査して公開する
description: 配布担当者がレビュー済みmainから固定タグを作り同じ配布物を検証して公開する。
tags: [agents, node, distribution, release, how-to]
status: draft
layer: shared
generated:
  by: process:codex
  at: "2026-12-23T04:42:34Z"
code_globs:
  - .github/workflows/release.yml
  - scripts/release-*.mjs
  - scripts/package-smoke.mjs
  - package.json
  - package-lock.json
  - pyproject.toml
related:
  - /project/decisions/0002-github-node-distribution.md
  - /agents/install-okf.md
  - /project/releases/v0.1.0.md
  - /project/releases/v0.2.0.md
---

# Node.js配布物をDraft Releaseで検査して公開する

配布担当者向けの手順。利用者repoへの導入・初期化・更新は [導入ガイド](/agents/install-okf.md) を使う。
この手順は main に統合済みの配布 workflow を対象とする。v0.1.0 は公開済みプレリリースで、タグは `12cdb44c2876b50bd7337a5ea20f7744a27d7802`。タグ用 Actions 全10 job と3 asset の照合を完了している。収録内容は [v0.1.0 リリースノート](/project/releases/v0.1.0.md) を参照する。
v0.2.0 もプレリリースとして公開済み。タグの完全 SHA と3点の配布ファイルの照合結果は [Issue #106](https://github.com/shirashu687/okf-devkit/issues/106) · [v0.2.0 リリースノート](/project/releases/v0.2.0.md) を参照する。[v0.3.0](/project/releases/v0.3.0.md) もプレリリースとして公開済み。

[v0.3.1](/project/releases/v0.3.1.md) は Windows の配布検査で停止した未公開版。既存タグを移動・再利用しない。[v0.3.2](/project/releases/v0.3.2.md) は準備 PR の統合後、版更新を含む main の完全 SHA とその CI の成功を確認してから配布を開始する。

## 1. レビュー済みの版とコミットを選ぶ

配布対象はこのrepoのmainに含まれるレビュー済みコミット。完全SHAとpackage.json、package-lock.jsonのトップレベル・ルートpackage、pyproject.toml、`src/okf_devkit/__init__.py` のフォールバック版を照合する。各 manifest と lockfile の版が承認済みの配布対象の版と一致することを確認する。
タグは `v<package version>` と一致させる。workflowはrepo-source、タグが指す実コミット、対象版、origin/mainの祖先であることを検査する。
版を変更するならレビュー用PRでmanifestとlockfileを更新し、必須検証を通してからmainへ統合する。`npm version <新しい版> --no-git-tag-version` 等の版更新はそのPRの工程として扱い、配布作業中に勝手に版・タグ・コミットを生成しない。

対象mainのCIと変更検査、独立レビュー、Node/共通資産の整合性を確認する。ローカル検証成功をGitHub Actions成功へ読み替えない。
Node.js 24+・npm・Gitと通常のGitHub認可を使い、private repoのアクセス権・可視性・Actions設定を変更して成立させない。新secretの設定は要求しない。

## Node.js の修正版を維持する

通常の CI とタグ配布は 24.24.0 を使う。次の修正版へ更新する際は `.github/workflows/ci.yml` と `.github/workflows/release.yml` の `OKF_NODE_VERSION` を同じ完全な版に揃える。CI の `unsupported-node` だけは 22.24.0 を指定し、22 系で移行案内を表示して終了することを確認する。固定値は自動更新されないので、各系列の修正を確認し、更新後は Ubuntu と Windows の `setup-node` ログで実際の版を照合する。[Node.js 公式のセキュリティ告知](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases)

## 2. 配布を開始する

### GitHubの画面から開始する（PC・個人トークン不要）

変更がmainへ統合されたら、GitHubの **Actions → Verified GitHub distribution → Run workflow** で実行ブランチを `main` にし、`tag` に `v0.3.2` のような版、`commit` に配布対象の完全SHAを入力します。配布対象にはワークフローを変更したコミットではなく、配布する版の確認済みコミットを指定できます。

指定したSHAがmainの履歴にあり、そのSHAのmain CIが成功し、タグと `package.json` の版が一致する場合だけ、新しいタグを作ります。同じSHAのタグがある場合は再利用し、異なるSHAを指すタグは上書きせず停止します。タグ作成後に検証が失敗してもタグは残るため、同じSHAで原因を切り分けます。

標準の `GITHUB_TOKEN` で過去のコミットにタグを作成すると、権限エラー（HTTP 403）になることがあります。リポジトリの権限を広げず、対象のタグを権限のある人が先に正しいSHAで作るか、現行mainの先頭の差分・版・CIを照合して配布対象として承認し直します。既存タグがある場合は先頭に付け替えず、そのタグの完全SHAを指定して現行mainの画面から新しいrunを開始します。

タグを作った後も、同じ実行の中で既存の配布検証とドラフト作成まで進みます。`GITHUB_TOKEN` で作ったタグから別のworkflowが起動することには依存しません。ここでは公開しません。

### 従来どおり、手元でタグをpushする

ローカルとremoteに同名タグがないこと、同名Releaseがないことを読み取り確認する。既存タグの移動・削除・force pushはしない。
人が配布対象SHAと版を確認し、認可されたGit操作としてそのタグだけをpushする。`git push --tags` で無関係なタグを送らない。
以下は手順の形を示す未実行例で、VERSION/FULL_COMMIT_SHAを実際の承認済み値へ置き換える。

```text
git ls-remote --tags origin refs/tags/vVERSION
git tag -a vVERSION FULL_COMMIT_SHA -m "Release vVERSION"
git push origin refs/tags/vVERSION:refs/tags/vVERSION
```

workflowは `v*` タグのpushで動く。手動実行は別のタグpush実行を待たず、同じ実行で後続ジョブへ進む。
既存タグやReleaseが見つかったら新規配布を停止し、手順5の再開・不一致処理へ進む。

## 3. Actionsの検証と同一配布物を確認する

`Verified GitHub distribution` の対象タグ/SHAを確認する。次の全段階が成功するまで公開しない。

| job | 確認する内容 |
| --- | --- |
| validate | Windows/Ubuntu、Node.js 24、Python 3.11/3.13でソース同一性、Python全テスト、Node、比較、release guards、docs lint/index/render |
| bundle | 検証済み対象から一度だけnpm packし、tgz・release-manifest.json・SHA256SUMSをartifactへ保存 |
| install | bundleの同じバイト列を2環境（Windows/Ubuntu の Node.js 24）で導入・動作確認。再packしない |
| draft | repo-sourceとread-sourceを再確認し、検証した同じ3assetでDraftを作成または安全に再開 |

通常jobはcontents:read。タグを作るジョブとドラフトを作るジョブだけcontents:write。workflowはnpm publishやRelease公開を行わない。
artifactは `verified-release-bundle` として30日保存される。必要な検査・再開は保存期間内に行い、同名ファイルをローカルで再packして同じ成果と扱わない。

配布検証はvalidateの4環境、bundle、installの2環境、draftの計8件。加えて対象確認とタグ確認／作成の2ジョブがある。main/準備PRのCIとは別のタグ用runであり、初回の実行結果を対象タグと完全SHAで記録する。ローカルのrelease guardsやpackage検証成功をこの初回runの成功と扱わない。
tgz検査では manifest の Node.js 要件と、CLI・共有資産・ライセンス・README の必須パスを確認する。導入検査はローカルdevDependencyと一時的な専用prefixのglobal導入を扱い、実利用者のglobal設定を変更しない。WindowsでもUbuntuのbundle jobが作った同一tgzを使い、Windowsでpackし直さない。
Release assetはNode向けnpm tgzであり、Python wheel/sdistやnpm/PyPI公開物を作る経路ではない。Python版はソース導入と既存CLIの検証対象として継続し、[導入ガイド](/agents/install-okf.md) のPython経路を参照する。

## 4. 全job終了後、Draftを人が検査して公開する

workflow全体が完了し、必要な全jobが成功したことを対象タグ/SHAで確認する。DraftのID・タグ・target_commitishが完全SHAと一致し、assetが期待する次の3個だけであることを確認する。

- `okf-devkit-<version>.tgz`
- `release-manifest.json`（repo・タグ・コミット・版・tgz名/サイズ/SHA-256）
- `SHA256SUMS`（tgzとmanifestのSHA-256）

認可された取得経路でDraftのassetを読み、manifestの対象版、tgzサイズ/hash、SHA256SUMS、Actions artifactとのバイト一致を照合する。checksumと固定SHAは対象・取得バイトの照合手段で、配布者を信頼してよい証明ではない。
private repoの認証情報はURL・文書・ログへ埋め込まない。公開範囲を拡げない。
内容を確認した人が明示的に公開を承認した後、**PreReleaseとして公開し、Latestには設定しない**。Draftは非公開の準備状態、公開済みPreReleaseは利用者が取得する試行版であり、同じ状態ではない。AIがこの手順を読んだことを公開の許可と扱わない。

公開前に、レビュー済みの日本語ノートから Release 本文を準備する。OKF frontmatter を除き、公開状況と検証記述を実績に合わせる。バンドル内リンクは、公開タグで固定した GitHub 上の `docs/` 内の URL に直す。公開対象の完全 SHA・版・検証結果を確認してから、承認された操作として既存 Draft だけを変更する。以下の `VERSION` と本文ファイルのパスは承認済みの値へ置き換える。

```text
gh release edit vVERSION --repo shirashu687/okf-devkit --verify-tag --draft=false --prerelease --latest=false --notes-file REVIEWED_RELEASE_NOTES
```

この操作でタグ、target、assetを変更・再アップロードしない。直前にDraftのID・タグ・完全SHA・3asset・全job完了を再確認し、公開後は`draft=false`、`prerelease=true`、対象タグ・asset不変を読み取り確認して結果を記録する。承認前はこのコマンドを実行しない。

upload helperは各upload直前にDraft状態・ID・タグ・対象コミット・asset・sourceを再確認する。ただしGitHub APIには「Draftの場合だけuploadする」原子的条件がなく、同時publishとの競合を完全に防止できない。人はworkflow全jobが終了してからassetを確認し、それまではPublishしない。

### 公開後に利用者向けの取得経路を確認する

公開したタグの Release ページを開き、Assets の `okf-devkit-<version>.tgz`、`release-manifest.json`、`SHA256SUMS` を空のディレクトリに取得する。公開リポジトリでは未認証の経路で確認する。v0.2.0 の tgz を取得する例は次のとおり。

```sh
curl --fail --location --remote-name https://github.com/shirashu687/okf-devkit/releases/download/v0.2.0/okf-devkit-0.2.0.tgz
```

取得した3ファイルで manifest のリポジトリ・版・タグ・完全 SHA・tgz 名とサイズを照合し、tgz と manifest の SHA-256 が `SHA256SUMS` および公開前に確認した値と一致することを確認する。Release URL、タグが指す完全 SHA、タグ用 Actions の実行 URL、公開 URL からの取得と照合結果を Issue に記録する。[配布ファイルの照合手順](/agents/install-okf.md#公開済み-tgz)

## 5. 失敗・再実行・既存Release

途中で失敗したDraftは、人が失敗箇所と既存assetを確認する。可能なら同じworkflow runの失敗jobだけを再実行し、保存済みbundle artifactの同じバイト列を利用する。
helperは同名Draft・同じsourceに対し、既存assetの名前・状態・取得バイトを照合し、一致したassetを再利用して不足分だけを追加する。別のasset、重複、サイズ/hash/sourceやバイトの不一致は安全に停止する。
新しいrunがbundleを再作成した場合も、同じ版・タグだけで同一と仮定しない。既存Draftのassetと一致しなければ止め、上書きや削除で通さない。修正が必要ならレビュー済みの新版・新タグとして配布する。
保存済みartifactが失われた場合も、元配布物を再現できると主張しない。
公開済みReleaseは読み取り照合だけ。全assetとsourceが一致すれば既存成果として確認できるが、部分欠落・不一致を公開物の編集で修復しない。immutableな公開物にも同じ境界を適用する。

## 公式資料

- [GitHub Releaseの管理](https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository)
- [GitHub CLIのRelease編集・Draft公開・PreRelease指定](https://cli.github.com/manual/gh_release_edit)
- [GITHUB_TOKENからのworkflow起動制約](https://docs.github.com/en/actions/how-tos/writing-workflows/choosing-when-your-workflow-runs/triggering-a-workflow#triggering-a-workflow-from-a-workflow)
