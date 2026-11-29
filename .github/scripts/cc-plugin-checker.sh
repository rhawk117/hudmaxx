#!/usr/bin/env bash
set -euo pipefail

readonly CLAUDE_CODE_PACKAGE="@anthropic-ai/claude-code"

usage() {
  echo "usage: $0 <claude-code-version>" >&2
  exit 2
}

install_claude_code() {
  local version=$1
  echo "::group::Install Claude Code CLI (${version})"
  npm install -g "${CLAUDE_CODE_PACKAGE}@${version}"
  echo "::endgroup::"
}

validate_plugin() {
  echo "::group::Validate plugin"
  claude plugin validate --strict .
  echo "::endgroup::"
}

test_plugin() {
  echo "::group::Test plugin"
  claude plugin test .
  echo "::endgroup::"
}

main() {
  [[ $# -eq 1 ]] || usage
  cd "$(git rev-parse --show-toplevel)"
  install_claude_code "$1"
  validate_plugin
  test_plugin
}

main "$@"
