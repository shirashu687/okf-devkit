"""Argument parsing and help without project state or file writes."""
from __future__ import annotations

import argparse
from . import __version__
from .config import CONFIG_FILENAME


def forwarded_args(argv: list[str]) -> list[str]:
    """pnpm がコマンド引数の先頭に渡す区切りを受け取る。"""
    common_options = {"--root", "--config"}
    command = 0
    while command < len(argv) and argv[command].split("=", 1)[0] in common_options:
        command += 1 if "=" in argv[command] else 2
    if command >= len(argv) or argv[command].startswith("-"):
        return argv
    pair = argv[command:command + 2]
    backlog_set = pair in (["backlog", "set"], ["backlog", "migrate"])
    nested = backlog_set or pair in (["new", "doc"], ["new", "backlog"])
    boundary = command + (2 if nested else 1)
    if boundary + 1 >= len(argv) or argv[boundary] != "--":
        return argv
    following = argv[boundary + 1]
    if following == "--" or (not backlog_set and not following.startswith("-")):
        return argv
    common = argv[:command]
    options = []
    index = boundary + 1
    while index < len(argv):
        option, equals, _ = argv[index].partition("=")
        if option == "--":
            options.extend(argv[index:])
            break
        if option not in common_options:
            options.append(argv[index])
            index += 1
            continue
        if not equals and (index + 1 >= len(argv) or (argv[index + 1].startswith("--") or argv[index + 1] == "-h")):
            return argv
        width = 1 if equals else 2
        common.extend(argv[index:index + width])
        index += width
    return common + argv[command:boundary] + options


def _common_option_value(value: str) -> str:
    if not value:
        raise argparse.ArgumentTypeError("空の値は指定できません")
    return value


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="okf", description="日常操作: init で導入 → check で読み取り点検 → 本文を直して sync で目次・履歴を更新"
    )
    parser.add_argument(
        "--config", type=_common_option_value, help=f"設定ファイルのパス（既定: プロジェクトルートの {CONFIG_FILENAME}）"
    )
    parser.add_argument(
        "--root", type=_common_option_value, help="プロジェクトルート（既定: okf.yml を持つ最も近い祖先 / git トップ）"
    )
    parser.add_argument("--version", action="version", version=f"okf-devkit {__version__}", help="実行中の版を表示する")
    sub = parser.add_subparsers(dest="command", required=True)

    check = sub.add_parser("check", help="規約・目次・HTML・鮮度を読み取り点検する")
    check.add_argument("--format", choices=("text", "json"), default="text", help="出力形式: text / json (v1)")
    check.add_argument("--base", help="変更前のコミット。--paths と併用不可")
    check.add_argument("--paths", nargs="+", help="確認する変更パス。--base と併用不可")

    p_init = sub.add_parser("init", help="OKF バンドルと設定一式を生成する")
    p_init.add_argument("--bundle-root", default="docs", help="バンドルのルート（既定: docs）")
    p_init.add_argument("--site-name", help="ドキュメントの表示名（既定: ルートのディレクトリ名）")
    p_init.add_argument(
        "--layer", action="append", metavar="NAME=GLOB[:DIR]",
        help="層とコード配置の対応（例: appclient=src/appClient/**:appClient）。層名は英小文字・数字で始まり - _ も使用可。shared は予約名、重複不可",
    )
    p_init.add_argument("--agent", metavar="AGENTS", help="hook の対象（claude,codex,copilot / all / none。既定: none）")
    p_init.add_argument("--runner", metavar="COMMAND", help="生成する案内で使う CLI の起動表記（既定: okf）")
    p_init.add_argument("--templates", action="store_true", help="全雛形を配置する（既定は Backlog のみ）")
    p_init.add_argument("--force", action="store_true", help="既存ファイルを上書きする（エージェント設定と .gitignore は保持）")

    p_index = sub.add_parser("index", help="index.md を再生成する")
    p_index.add_argument("--write", action="store_true", help="実際に書き込む")
    p_index.add_argument("--check", action="store_true", help="差分があれば exit 1（CI 用）")
    p_index.add_argument("--quiet", action="store_true", help="変更が無いときは何も出力しない")

    p_log = sub.add_parser("log", help="git 履歴から log.md に追記する")
    p_log.add_argument("--write", action="store_true", help="実際に書き込む")
    p_log.add_argument("--source", help="履歴を読む外部ソース名")
    p_log.add_argument("--range", help="git のリビジョン範囲（例: A..B）")
    p_log.add_argument("--layer", help="対象の層を限定する")
    p_log.add_argument("--dry-run", action="store_true", help="書き込まずに内容を表示する")

    p_lint = sub.add_parser("lint", help="OKF 適合 + 語彙の検証")
    p_lint.add_argument("--project", action="store_true", help="OKF 0.3 でもプロジェクト独自の規約を検証する")
    p_lint.add_argument("--format", choices=("text", "json"), default="text", help="出力形式: text / json (v1)")
    p_lint.add_argument("--strict", action="store_true", help="warn も exit 1 の対象にする")

    p_stale = sub.add_parser("stale", help="陳腐化レポート")
    p_stale.add_argument("--format", choices=["text", "json"], default="text", help="出力形式: text / json（既定: text）")
    for command in (p_lint, p_stale):
        baseline = command.add_mutually_exclusive_group()
        baseline.add_argument("--baseline", metavar="FILE", help="既知の警告を除外し、新規警告で exit 1")
        baseline.add_argument("--write-baseline", metavar="FILE", help="現在の警告をベースラインに保存する")

    p_affected = sub.add_parser("affected", help="更新すべきドキュメントを列挙する")
    p_affected.add_argument("--base", help="比較対象のコミット SHA またはブランチ（ローカルの既定: main）")
    p_affected.add_argument("--source", help="比較する外部ソース名（--base 省略時は保存済み SHA を使う）")
    p_affected.add_argument("--paths", nargs="+", help="変更パスを直接指定する")
    output = p_affected.add_mutually_exclusive_group()
    output.add_argument("--format", choices=("text", "json"), help="出力形式: text / json (v1)")
    output.add_argument("--json", action="store_true", help="比較範囲・根拠・未カバーを JSON で出力")
    p_affected.add_argument("--include-working-tree", action="store_true", help="保存済み SHA との比較に未コミット変更を含める")

    p_mark_synced = sub.add_parser("mark-synced", help="外部ソースの反映済み SHA を記録する")
    p_mark_synced.add_argument("source", metavar="SOURCE", help="外部ソース名")
    p_mark_synced.add_argument("sha", metavar="SHA", help="確認したコミットの完全な SHA")

    p_new = sub.add_parser("new", help="雛形を生成する")
    new_sub = p_new.add_subparsers(dest="kind", required=True)

    p_new_backlog = new_sub.add_parser("backlog", help="backlog アイテムを作る")
    p_new_backlog.add_argument("--title", required=True, help="アイテムのタイトル")
    p_new_backlog.add_argument("--layer", default="shared", help="設定済みのレイヤー（既定: shared）")
    p_new_backlog.add_argument("--priority", default="medium", help="設定済みの優先度（既定: medium）")
    p_new_backlog.add_argument("--effort", default="M", help="設定済みの工数（既定: M）")
    p_new_backlog.add_argument("--slug", help="ファイル名の slug（日本語タイトル時に指定する）")
    p_new_backlog.add_argument("--index", action="store_true", help="作成後に索引も更新する")

    p_new_doc = new_sub.add_parser("doc", help="通常ドキュメントを作る")
    p_new_doc.add_argument("--layer", required=True, help="設定済みのレイヤー")
    p_new_doc.add_argument("--type", required=True, help="設定済みのドキュメント型")
    p_new_doc.add_argument("--title", required=True, help="ドキュメントのタイトル")
    p_new_doc.add_argument("--dir", help="層ディレクトリ配下のサブディレクトリ")
    p_new_doc.add_argument("--code-globs", nargs="+", help="根拠コードのパス/glob（複数可、コード由来の型では必須）")
    p_new_doc.add_argument("--slug", help="ファイル名の slug")
    p_new_doc.add_argument("--index", action="store_true", help="作成後に索引も更新する")

    p_backlog = sub.add_parser("backlog", help="Backlog Item を操作する")
    backlog_sub = p_backlog.add_subparsers(dest="kind", required=True)
    p_backlog_set = backlog_sub.add_parser("set", help="Backlog Item の進捗とメタデータを更新する")
    p_backlog_set.add_argument("id", metavar="ID", help="設定された接頭辞を含む Backlog ID")
    p_backlog_set.add_argument("--state", help="設定済みの進捗状態")
    p_backlog_set.add_argument("--blocked-by", metavar="ID", action="append", help="依存先 ID を指定する（複数可、一覧を置換）")
    p_backlog_set.add_argument("--parent", metavar="ID", help="親の Backlog ID を指定する")
    p_backlog_set.add_argument("--label", action="append", help="ラベルを指定する（複数可、一覧を置換）")
    p_backlog_set.add_argument("--clear-blocked-by", action="store_true", help="依存先を空にする")
    p_backlog_set.add_argument("--clear-parent", action="store_true", help="親を解除する")
    p_backlog_set.add_argument("--clear-labels", action="store_true", help="ラベルを空にする")
    p_backlog_set.add_argument("--index", action="store_true", help="状態の保存後に索引も更新する")
    p_backlog_migrate = backlog_sub.add_parser("migrate", help="既存の表記を Backlog メタデータへ移行する")
    p_backlog_migrate.add_argument("id", metavar="ID", help="設定された接頭辞を含む Backlog ID")
    p_backlog_migrate.add_argument("--write", action="store_true", help="移行候補を保存する（既定はプレビュー）")


    sub.add_parser("doctor", help="導入状態を読み取り専用で診断する")
    p_upgrade = sub.add_parser("upgrade", help="インストール済み版の scaffold と比較する")
    p_upgrade.add_argument("--check", action="store_true", required=True, help="差分を表示する（書き込みなし）")
    p_upgrade.add_argument("--agent", metavar="AGENTS", help="hook の対象（claude,codex,copilot / all / none。既定: none）")
    p_upgrade.add_argument("--runner", metavar="COMMAND", help="生成する案内で使う CLI の起動表記（既定: okf）")

    p_status = sub.add_parser("status", help="backlog の集計")
    p_status.add_argument("--format", choices=["text", "json"], default="text", help="出力形式: text / json（既定: text）")
    p_status.add_argument("--ready", action="store_true", help="着手可能な Backlog Item を一覧する")

    p_render = sub.add_parser("render", help="Bundle の Markdown を閲覧用 HTML に変換する")
    p_render.add_argument("--output", help="出力先（既定: _site。旧配置は bundle_root を指定（例: docs））")
    p_render.add_argument("--open", action="store_true", help="生成後にトップページをブラウザで開く（check / hook 時は無効）")
    p_render.add_argument("--check", action="store_true", help="書き込まず、全ページを生成できるか検証する")
    p_render.add_argument("--hook", action="store_true", help="Stop hook 用。成功時は空の JSON だけを返す")

    p_render.add_argument("--cleanup-from", metavar="OLD", help="Move verified old renderer artifacts to backups; --check prints the plan")
    p_sync = sub.add_parser("sync", help="index → log → lint → stale を一括実行する")
    p_sync.add_argument("--gate", action="store_true", help="hook 専用。error の初回は exit 2、同じ error の2回目は exit 0")
    p_sync.add_argument("--session-id", help="gate のセッション識別子（既定: 環境変数 / stdin JSON）")

    examples = {
        "init": "okf init --site-name MyProject",
        "index": "okf index --check",
        "log": "okf log --dry-run",
        "lint": "okf lint --strict",
        "stale": "okf stale --format json",
        "affected": "okf affected --source app / okf affected --base <比較元のコミットSHA> / okf affected --paths src/main.js",
        "mark-synced": "okf mark-synced app <確認したコミットSHA>",
        "new": "okf new doc --help / okf new backlog --help",
        "new doc": 'okf new doc --layer shared --type "Reference" --title "Guide" --code-globs "src/**"',
        "new backlog": 'okf new backlog --title "Follow-up"',
        "backlog": "okf backlog set --help / okf backlog migrate --help",
        "backlog set": "okf backlog set B-0001 --state done --index",
        "backlog migrate": "okf backlog migrate B-0001",
        "status": "okf status --format json / okf status --ready",
        "check": "okf check --paths src/main.js",
        "doctor": "okf doctor",
        "upgrade": "okf upgrade --check",
        "render": "okf render --check",
        "sync": "okf sync",
    }
    common = ("共通オプション（サブコマンドの前に指定）:\n"
              "  --root DIR     プロジェクトルート\n"
              "  --config FILE  設定ファイルのパス")
    notes = {
        "status": "Git のローカル設定 okf.backlogWorkspace で、モノレポ外の既存 Backlog を利用できます。",
        "check": "要確認なら終了値1。変更対象は任意指定。",
        "affected": "ローカルの初回コミット前は作業ツリーだけを調べます。main がなければ実在する基準または変更パスを指定します。",
        "log": "初回コミット前は履歴の追記をスキップします。",
    }

    def describe(command_parser, command_actions, prefix=""):
        for action in command_actions:
            name = f"{prefix}{action.dest}"
            child = command_parser.choices[action.dest]
            child.description = action.help
            child.formatter_class = argparse.RawDescriptionHelpFormatter
            child.epilog = f"{common}\n\n例: {examples[name]}"
            if name in notes:
                child.epilog += f"\n{notes[name]}"
            for nested in child._actions:
                if isinstance(nested, argparse._SubParsersAction):
                    describe(nested, nested._choices_actions, f"{name} ")

    describe(sub, sub._choices_actions)
    return parser
