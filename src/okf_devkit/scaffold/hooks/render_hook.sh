#!/bin/sh
# okf-devkit: エージェントの Stop hook から閲覧用 HTML を再生成する。
#
# 成功時は空の JSON `{}` を返し、失敗時は終了コード 1 を返す。
# 終了コード 2 や `decision: block` は使わないため、HTML 生成を理由に
# モデルの継続実行が発生することはない。
set -eu

# The script owns the project. The invoking directory may be anywhere in this worktree.
unset GIT_DIR GIT_COMMON_DIR GIT_WORK_TREE GIT_PREFIX
# Native Windows callers can pass backslashes to Git Bash. On POSIX they
# are literal filename characters and may identify a different project.
# A hook may inherit a PATH containing only Git and Node.
platform=$(command -p uname -s) || exit 1
case "$platform" in
  MINGW*|MSYS*|CYGWIN*) script_path=$(printf '%s' "$0" | command -p tr '\\' '/') || exit 1 ;;
  *) script_path=$0 ;;
esac
# A bare filename can also be found via PATH. Only trust the local hook layout.
if [ "$script_path" = render_hook.sh ]; then
  case "$PWD" in
    */.okf/hooks) ;;
    *) echo "okf-devkit: run render_hook.sh from .okf/hooks" >&2; exit 1 ;;
  esac
  [ -f ./render_hook.sh ] && [ ! -L ./render_hook.sh ] || {
    echo "okf-devkit: render_hook.sh must be a regular file (symlinks are refused)" >&2
    exit 1
  }
  script_path=./render_hook.sh
fi
# Inspect the logical path before following either directory to another project.
CDPATH= cd -L -- "${script_path%/*}" || exit 1
if [ -L "$PWD" ] || [ -L "${PWD%/*}" ]; then
  echo "okf-devkit: linked hook directory" >&2
  exit 1
fi
# Command substitution around pwd would strip a trailing newline from the path.
CDPATH= cd -P -- ../.. || exit 1
repo_root=$PWD
lf=$(printf '\n.')
cr=$(printf '\r')
case "$repo_root" in
  *"${lf%.}"*|*"$cr"*) echo "okf-devkit: newline in project path" >&2; exit 1 ;;
esac
if [ ! -f "$repo_root/okf.yml" ]; then
  echo "okf-devkit: missing project okf.yml" >&2
  exit 1
fi

# Only borrow dependencies from the same project in the primary worktree.
prefix=$(git rev-parse --show-prefix) || exit 1
common_git_dir=$(git rev-parse --git-common-dir) || exit 1
common_git_dir=$(CDPATH= cd -P -- "$common_git_dir" && pwd -P) || exit 1
primary_project=$repo_root
case "$common_git_dir" in
  */.git) primary_project="${common_git_dir%/*}/${prefix%/}" ;;
esac

# Git Bash may pass /c/... literally to native runtimes for paths with
# shell metacharacters. Keep both the output root and dependency path explicit.
case "$platform" in
  MINGW*|MSYS*|CYGWIN*)
    repo_root=$(command -p cygpath -m -- "$repo_root") || exit 1
    primary_project=$(command -p cygpath -m -- "$primary_project") || exit 1 ;;
esac

# Node.js のローカルインストール、主ワークツリー、開発チェックアウト。
if command -v node >/dev/null 2>&1; then
  for candidate in \
    "$repo_root/node_modules/okf-devkit/node/cli.mjs" \
    "$primary_project/node_modules/okf-devkit/node/cli.mjs"
  do
    if [ -f "$candidate" ]; then
      if node "$candidate" --root "$repo_root" render --hook; then exit 0; else exit 1; fi
    fi
  done
fi

# 1. venv 内の okf コマンド
for candidate in \
  "$repo_root/.venv/bin/okf" \
  "$repo_root/.venv/Scripts/okf.exe" \
  "$primary_project/.venv/bin/okf" \
  "$primary_project/.venv/Scripts/okf.exe"
do
  if [ -x "$candidate" ]; then
    exec "$candidate" --root "$repo_root" render --hook
  fi
done

# 2. venv 内の python から module 実行
for candidate in \
  "$repo_root/.venv/bin/python" \
  "$repo_root/.venv/Scripts/python.exe" \
  "$primary_project/.venv/bin/python" \
  "$primary_project/.venv/Scripts/python.exe"
do
  if [ -x "$candidate" ] && "$candidate" -c 'import okf_devkit' >/dev/null 2>&1; then
    exec "$candidate" -m okf_devkit --root "$repo_root" render --hook
  fi
done

# 3. PATH 上の okf / python
if command -v okf >/dev/null 2>&1; then
  exec okf --root "$repo_root" render --hook
fi
for candidate in python3 python; do
  if command -v "$candidate" >/dev/null 2>&1 && "$candidate" -c 'import okf_devkit' >/dev/null 2>&1; then
    exec "$candidate" -m okf_devkit --root "$repo_root" render --hook
  fi
done

# Development checkouts come after all installed runtimes.
if command -v node >/dev/null 2>&1; then
  for checkout in "$repo_root" "$primary_project"; do
    if [ -f "$checkout/src/okf_devkit/defaults.yml" ] && [ -f "$checkout/node/cli.mjs" ]; then
      if node "$checkout/node/cli.mjs" --root "$repo_root" render --hook; then exit 0; else exit 1; fi
    fi
  done
fi

echo "okf-devkit が見つかりません。Node.js 版をローカルインストールするか、.venv に 'pip install okf-devkit' を実行してください。" >&2
exit 1
