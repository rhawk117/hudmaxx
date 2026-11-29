#!/usr/bin/env bash
# PostToolUse hook for Edit|Write|MultiEdit: Prettier formats the edited file, then ESLint (.ts) or markdownlint (.md) fixes it.
# Exit 2 with Prettier's or the linter's remaining errors on stderr so Claude fixes them; unsupported files exit 0 quietly.
set -uo pipefail

readonly PROJECT_DIR="${CLAUDE_PROJECT_DIR:-$PWD}"
readonly PRETTIER_CACHE=".cache/prettier/cache.json"
readonly ESLINT_CACHE=".cache/eslint/"

edited_file() {
  jq -er '.tool_input.file_path // empty' 2>/dev/null
}

toolchain_ready() {
  command -v bun >/dev/null 2>&1 && [[ -d node_modules ]]
}

run_prettier() {
  # Errors go to stdout for the caller to capture; the formatted-file listing is discarded.
  { bun run prettier --write --cache --cache-location "$PRETTIER_CACHE" --log-level warn -- "$1" >/dev/null; } 2>&1
}

linter_for() {
  case "$1" in
    *.ts) echo ESLint ;;
    *.md) echo markdownlint ;;
  esac
}

run_linter() {
  case "$1" in
    ESLint) bun run eslint --fix --cache --cache-location "$ESLINT_CACHE" --format stylish -- "$2" ;;
    # The ":" prefix makes markdownlint-cli2 read the path literally instead of as a glob.
    markdownlint) bun run markdownlint-cli2 --fix ":$2" ;;
  esac
}

main() {
  local file_path prettier_output prettier_status linter lint_output lint_status status=0

  file_path=$(edited_file) || exit 0
  [[ -f "$file_path" ]] || exit 0

  case "$file_path" in
    "$PROJECT_DIR"/*) ;;
    *) exit 0 ;;
  esac

  case "$file_path" in
    *.ts | *.js | *.mjs | *.json | *.jsonc | *.md | *.yml | *.yaml) ;;
    *) exit 0 ;;
  esac

  cd "$PROJECT_DIR" || exit 0
  toolchain_ready || exit 0

  # A Prettier failure is usually a syntax error Claude must fix, so it is reported, and the linter still runs.
  prettier_output=$(run_prettier "$file_path")
  prettier_status=$?
  if ((prettier_status != 0)); then
    printf 'Prettier could not format %s:\n%s\n' "$file_path" "$prettier_output" >&2
    status=2
  fi

  linter=$(linter_for "$file_path")
  [[ -n "$linter" ]] || exit "$status"

  lint_output=$(run_linter "$linter" "$file_path" 2>&1)
  lint_status=$?

  # Linter fixes can change layout, so Prettier gets the last word on a file it could parse.
  ((prettier_status != 0)) || run_prettier "$file_path" >/dev/null

  case "$lint_status" in
    0) ;;
    1)
      printf '%s found problems it cannot fix in %s:\n%s\n' "$linter" "$file_path" "$lint_output" >&2
      status=2
      ;;
    *)
      printf '%s failed to run on %s:\n%s\n' "$linter" "$file_path" "$lint_output" >&2
      ((status != 0)) || status=1
      ;;
  esac
  exit "$status"
}

main "$@"
