# shellcheck shell=bash
# Helpers shared by the Claude hooks. Sourced, never executed.

readonly PROJECT_DIR="${CLAUDE_PROJECT_DIR:-$PWD}"

toolchain_ready() {
  command -v bun >/dev/null 2>&1 && [[ -d node_modules ]]
}

# Succeeds when the path lies inside the project directory. A parent reference
# can leave the project even after the project prefix, so such paths fail.
in_project() {
  case "$1" in
    */../* | */..) return 1 ;;
    "$PROJECT_DIR"/*) return 0 ;;
    *) return 1 ;;
  esac
}
