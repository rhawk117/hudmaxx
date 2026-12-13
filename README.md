# hudmaxx

hudmaxx is a heads-up display mod for Claude Code. It replaces the status line, adds a usage row and a band above the prompt with a tabbed tools box, wraps replies in cards, and warns about context, cache, loop and pace problems. It only draws and observes; it never decides anything for you.

Approval stays with Claude Code. The mod never answers a permission prompt and never changes a tool input.

## Requirements and installation

- Claude Code 2.1.287 or newer (mods support).
- Tested on Claude Code 2.1.332 under WSL2 in Windows Terminal, in both the classic and the fullscreen renderer.
- The Nerd Font glyph set needs a Nerd Font in the terminal.

Install it from the [rygentic](https://github.com/rhawk117/rygentic) marketplace:

```text
/plugin install hudmaxx --marketplace rhawk117/rygentic
```

Claude Code may say that the packages hudmaxx lists were not installed. That is expected: they are development tools, and the plugin does not need them to run.

There is no build step. To work on the plugin, load it from a checkout:

```sh
claude --plugin-dir <path to this repo>
```

The entry module is `src/index.ts`, registered by `hooks/hooks.json`. Reference screenshots of the intended look are in [docs/design/](docs/design/).

## Surfaces

Each surface falls back to the stock Claude Code view in the cases listed with it.

- **Status line**: three aligned rows (model, tokens, cache). Narrow windows drop the least important facts first. It is drawn over the engine's own status line.
- **Usage row**: one row above the band with the context gauge, then the 5-hour and 7-day limits. When the row is narrow the tapes shorten first, then the 7-day group drops, then the 5-hour group; the context gauge always stays.
- **Band**: one row above the prompt with the turn, elapsed time, the current tool, one summary per agent and the health grade as a badge. Agent summaries drop first when the row is narrow. It is not drawn while a permission dialog is open.
- **Tools box**: a bordered box with four tabs (Tools, Cache, Agents, Limits), drawn by the band. The first turn of a session opens it; keys 1 to 4 select a tab, and the selected tab's key closes or reopens the box.- **Reply card**: wraps each assistant reply in a rounded box with a header (agent, model, effort, thinking, turn, elapsed time) and a footer of token and cost figures. Thinking text the engine passes as a summary (`isSummary`) is drawn as the thinking block instead.
- **Thinking block**: the thought on a lavender rail under an italic heading that counts its words and lines. A thought longer than 3 wrapped lines shows its first line and a folded-lines note.
- **Code blocks**: a header with the language or path and the line count, with line numbers. A block with no language, or a source over the size limit, uses the stock view.
- **Mermaid blocks**: a closed `mermaid` block is drawn as a box-drawing diagram. The built-in renderer is tried first. When it cannot draw the block, the optional `mmdflux` binary is run at the end of the turn if it is on PATH, and its diagram is cached. When neither produces a diagram, the block shows its source with a "source" tag.
- **Tool tree**: a folded group of tool calls is drawn as a connected tree inside a box, with a status mark per call, a failed call's first error line under it, and a subagent's calls under the Agent row that started it. An expanded group uses the stock view.
- **Tool use row**: in the detailed transcript, a row with the tool glyph, name, target and status above the engine's own drawing. The compact row shows the tool icon, name, target and a mark; an Agent call shows the subagent's face, name and description.
- **Permission explainer**: a red box under the row of the call that waits for you. It shows what the call does, why the engine asked, what it writes, how often it ran, and who called it, only where the mod holds the data. Its last row says approval stays with Claude Code.
- **Question header**: an amber box above the AskUserQuestion dialog, with rows (decides, blocks, pick, trade, history, cache) drawn only when the mod has data for them. The dialog below it is the stock one.
- **Agent rows**: one line per subagent with status glyph, name, current tool, elapsed time, model, context percent, token sparkline and cost. Hidden rows use the stock view.
- **Agent message cards**: a message another agent sends into the transcript is drawn as a small rounded card with the sender, its model and the elapsed time.
- **Spinner**: one row with a twinkling mark, the activity word, the turn's elapsed time and output tokens, then each running subagent with its current tool call.
- **Toasts**: one-time announcements for a cache miss, a cache about to go cold, a tool loop and a hot usage pace.

## Options

Set these as plugin options. A missing, malformed or out-of-range value falls back to the default.

| Option                   | Default       | What it does                                                            |
| ------------------------ | ------------- | ----------------------------------------------------------------------- |
| `theme`                  | `tokyo-night` | Color theme. An unknown name falls back to `tokyo-night`.               |
| `glyphs`                 | `nerd`        | Glyph set: `nerd` or `unicode`.                                         |
| `contextGradeB`          | `50`          | Context window percent at which the grade becomes B (0 to 100).         |
| `contextGradeC`          | `70`          | Context percent for grade C (0 to 100).                                 |
| `contextGradeD`          | `85`          | Context percent for grade D (0 to 100).                                 |
| `contextGradeF`          | `92`          | Context percent for grade F (0 to 100).                                 |
| `cacheColdRecacheTokens` | `50000`       | Tokens a cold cache must rewrite before the HUD warns.                  |
| `cacheMissWindow`        | `3`           | Number of recent requests checked for cache misses (at least 1).        |
| `loopRepeatCount`        | `3`           | Identical tool calls within one turn that count as a loop (at least 2). |
| `paceRatioLimit`         | `1.5`         | Burn rate over the even-pace rate above which the HUD warns.            |
| `paceResetMinHours`      | `1`           | Hours to a rate limit reset below which the pace warning is skipped.    |
| `cacheColdToastSeconds`  | `30`          | Seconds before the cache goes cold at which the HUD warns (at least 1). |

## Themes and glyph sets

Themes: `tokyo-night` (default), `catppuccin-mocha`, `gruvbox-dark`, `nord`, `dracula`, `solarized-light`.

Glyph sets: `nerd` (private-use codepoints, needs a Nerd Font, default) and `unicode` (plain one-column symbols). Any other value falls back to `nerd`.

## Health grade

The session grade is the worst grade of four checks, shown in the band with the reason of the check that set it.

- Context: below `contextGradeB` is A; then B, C and D below each next threshold; `contextGradeF` and above is F.
- Cache: D when the cache is cold and would rewrite at least `cacheColdRecacheTokens` tokens; C when a miss happened within the last `cacheMissWindow` requests; otherwise A.
- Loop: D when the same tool call repeats `loopRepeatCount` times or more; otherwise A.
- Pace: D when a rate limit burns faster than `paceRatioLimit` times the even pace and the reset is at least `paceResetMinHours` away; otherwise A.

## Known limits

- Saved figures are keyed by session id. A resume reloads that session's own figures, and /clear or a fork inside the same window carries over the figures of the session that window was just running. A fork started from a new terminal begins at zero.
- The permission explainer draws above the prompt, under the transcript row of the waiting tool call. It does not draw in the band, because the band is not on screen while a permission dialog is open.
- No notice is used. `$.ui.notice` drew nothing in live checks, so the mod does not call it.
- The star marks the recommended option in the question header only. Claude Code refuses a rewrite of the dialog's option labels, so the dialog keeps its own "(Recommended)".
- The engine draws a blank row above each reply in the normal view; the reply card cannot remove it.

## Development checks

Setup: run `make sync`. The Claude Code API types in `.claude-plugin/types/` are committed (`tsconfig.json` extends them). CI runs on every pull request and on pushes to `main`. It runs the prek hooks on all files, and validates and tests the plugin against Claude Code 2.1.332, the version pinned in `.github/workflows/ci.yml`.

```sh
make lint typecheck test
```

`make typecheck` runs `tsc -p . && tsc -p .github`, and `make test` runs `claude plugin test .`.

## Developer setup

Run `make sync` to install dependencies exactly as locked. The other targets are `make format`, `make lint`, `make typecheck` and `make test` (which runs `claude plugin test .`); `make help` lists them.

Manual GitHub steps the repository owner does by hand:

- Set the repository variables `NODE_VERSION=24` and `CODE_SCANNING=true`.
- Enable code scanning in the repository settings.
- Give the workflow token write access: pull request comments, labels, issues and security events.
- After the merge, tag `v0.1.0` on `main`, then run the release workflow in recover mode.
