# hudmaxx

A Claude Code plugin written in TypeScript. Bun installs and runs everything; `make help` lists every target.

## Commands

| Task                      | Command          |
| ------------------------- | ---------------- |
| Install exactly as locked | `make sync`      |
| Fix formatting            | `make format`    |
| Lint                      | `make lint`      |
| Type-check                | `make typecheck` |
| Plugin tests              | `make test`      |
| Strict plugin validation  | `make validate`  |

The same checks run through Bun as `bun run lint`, `bun run typecheck` and `bun run test`.

## Rules

- Add or upgrade a package only with `bun add` (`bun add -d` for tooling); `bunfig.toml` enforces a release cooldown. Never hand-pin a version and never use npm, npx or yarn. The one exception is CI, which uses npm for the global Claude Code install (`.github/scripts/cc-plugin-checker.sh`) and for `npm audit signatures`, by the owner's choice.
- Never edit `bun.lock` by hand: `bun add` writes it.
- Commit with Conventional Commits (`feat:`, `fix:`, `ci:`, `docs:`, `test:`, `refactor:`, `style:`, `chore:`).
- No em dashes in prose, docs or commit messages.
- Ask before editing the lint, format or type-check configuration listed under `permissions.ask` in `.claude/settings.json`.
- The owner's local git exclude ignores `.claude/`, so stage files there with `git add -f`.

## Hooks

- Before an edit, `.claude/hooks/suppressions.sh` asks for permission when the edit adds a lint, type-check or coverage suppression.
- After an edit, `.claude/hooks/format.sh` runs Prettier, then ESLint (`.ts`) or markdownlint (`.md`), and reports what it cannot fix.
- Before finishing, `.claude/hooks/stop-checks.sh` runs the prek lint hooks on changed files, and `claude plugin test .` when a `.ts` file changed, and reports failures.

## Verification

Before calling a change done, run `make lint typecheck test`. Also run `make validate` outside the sandbox: inside it, the sandbox bind-mounts `/dev/null` at `.mcp.json`, which the validator rejects.

## Sandbox

`bun.lock`, `.claude/settings.json` and `.claude/hooks/` are read-only inside the Bash sandbox. Run `bun add` and any commit that touches them outside it, because prek's fixers rewrite staged files. Inside it, bun needs `BUN_TMPDIR=$TMPDIR BUN_INSTALL_CACHE_DIR=$TMPDIR/bun-cache`.
