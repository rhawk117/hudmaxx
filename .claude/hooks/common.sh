# shellcheck shell=bash
# Helpers shared by the Claude hooks. Sourced, never executed.

readonly PROJECT_DIR="${CLAUDE_PROJECT_DIR:-$PWD}"

toolchain_ready() {
  command -v bun >/dev/null 2>&1 && [[ -d node_modules ]]
}

# Succeeds when the path lies inside the project directory.
in_project() {
  case "$1" in
    "$PROJECT_DIR"/*) return 0 ;;
    *) return 1 ;;
  esac
}
