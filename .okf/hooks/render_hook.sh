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

# This repository always renders with the checkout that owns this hook.
git rev-parse --git-common-dir >/dev/null || exit 1
case "$platform" in
  MINGW*|MSYS*|CYGWIN*)
    repo_root=$(command -p cygpath -m -- "$repo_root") || exit 1 ;;
esac
if ! command -v node >/dev/null 2>&1; then
  echo "okf-devkit: Node.js 24+ is required on PATH for this checkout." >&2
  exit 1
fi
node --require "$repo_root/.okf/hooks/checkout.cjs" \
  "$repo_root/node/cli.mjs" --root "$repo_root" render --hook || exit 1
