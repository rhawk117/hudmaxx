#!/usr/bin/env bash

set -euo pipefail

readonly VERSION_BUMP="${VERSION_BUMP:-recover}"
readonly LOGGING_UTILS="./scripts/log.sh"
readonly PACKAGE_MANIFEST="package.json"
readonly PLUGIN_MANIFEST=".claude-plugin/plugin.json"
readonly LOCKFILE="bun.lock"
readonly RELEASE_BOT_USERNAME="github-actions[bot]"
readonly RELEASE_BOT_EMAIL="41898282+github-actions[bot]@users.noreply.github.com"

release_version=""
release_tag=""

main() {
  setup_environment
  validate_release_context
  validate_current_release

  if [[ "$VERSION_BUMP" != recover ]]; then
    bump_release
    synchronize_plugin_manifest
    record_version_bump
  fi

  publish_release
}

panic() {
  log::error "$*"
  exit 1
}

setup_environment() {
  local repository_root
  repository_root=$(git rev-parse --show-toplevel)
  cd "$repository_root"

  # shellcheck source=scripts/log.sh
  source "$LOGGING_UTILS"
}

validate_release_context() {
  [[ "${GITHUB_EVENT_NAME:-}" == workflow_dispatch ]] || panic "Releases require workflow_dispatch."

  [[ "${GITHUB_REF:-}" == refs/heads/main ]] || panic "Releases must originate from main."

  [[ "${REPOSITORY_IS_FORK:-true}" == false ]] || panic "Releases are disabled in forks."

  case "$VERSION_BUMP" in
    recover | major | minor | patch) ;;
    *) panic "Invalid version bump: $VERSION_BUMP" ;;
  esac
}

manifest_version() {
  jq -er '.version | strings' "$1"
}

validate_current_release() {
  log::step "Validate Current Release"

  release_version=$(manifest_version "$PACKAGE_MANIFEST")
  release_tag="v${release_version}"

  local plugin_version
  plugin_version=$(manifest_version "$PLUGIN_MANIFEST")

  [[ "$plugin_version" == "$release_version" ]] ||
    panic "Plugin manifest and package versions differ."

  git show-ref --verify --quiet "refs/tags/$release_tag" ||
    panic "Previous release tag does not exist: $release_tag"

  log::step_end
}

bump_release() {
  log::step "Bump Release Version ($VERSION_BUMP)"

  [[ -z "$(git status --porcelain)" ]] || panic "Working tree is not clean."

  bun pm version "$VERSION_BUMP" --no-git-tag-version

  release_version=$(manifest_version "$PACKAGE_MANIFEST")
  release_tag="v${release_version}"

  if git show-ref --verify --quiet "refs/tags/$release_tag"; then
    panic "Release tag already exists: $release_tag"
  fi

  log::step_end
}

synchronize_plugin_manifest() {
  log::step "Synchronize Plugin Manifest"

  # Edit the line in place: re-serializing with jq would reflow the formatted manifest.
  sed -i -E "0,/\"version\": *\"[^\"]*\"/s//\"version\": \"${release_version}\"/" "$PLUGIN_MANIFEST"
  [[ "$(manifest_version "$PLUGIN_MANIFEST")" == "$release_version" ]] ||
    panic "Failed to set the plugin manifest version."
  bun install --frozen-lockfile --lockfile-only

  log::step_end
}

record_version_bump() {
  log::step "Record Version Bump ($release_tag)"

  git config user.name "${RELEASE_BOT_USERNAME}"
  git config user.email "${RELEASE_BOT_EMAIL}"

  git add -- "$PACKAGE_MANIFEST" "$PLUGIN_MANIFEST"
  if ! git diff --quiet -- "$LOCKFILE"; then
    git add -- "$LOCKFILE"
  fi

  git commit -m "release: $release_tag"
  git tag -a "$release_tag" -m "Release $release_tag"

  git push --atomic origin \
    HEAD:refs/heads/main \
    "refs/tags/$release_tag:refs/tags/$release_tag"

  log::step_end
}

publish_release() {
  log::step "Publish GitHub Release ($release_tag)"

  if gh release view "$release_tag" >/dev/null 2>&1; then
    log::info "Release already exists: $release_tag"
  else
    gh release create "$release_tag" \
      --title "Release $release_tag" \
      --generate-notes \
      --verify-tag
    log::success "Published GitHub Release: $release_tag"
  fi

  log::step_end
}

main "$@"
