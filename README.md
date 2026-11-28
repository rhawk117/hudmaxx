# hudmaxx

hudmaxx is a heads-up display mod for Claude Code. It replaces the status line, adds a band above the prompt and a tabbed tools pane, wraps replies in cards, and warns about context, cache, loop and pace problems. It only draws and observes; it never decides anything for you.

Approval stays with Claude Code. The mod never answers a permission prompt and never changes a tool input.

## Requirements and loading

- Claude Code 2.1.287 or newer (mods support).
- Tested on Claude Code 2.1.332 under WSL2 in Windows Terminal, in both the classic and the fullscreen renderer.
- The Nerd Font glyph set needs a Nerd Font in the terminal.

There is no build step. Load the plugin from a checkout:

```sh
claude --plugin-dir <path to this repo>
```

The entry module is `src/index.ts`, registered by `hooks/hooks.json`. Reference screenshots of the intended look are in [docs/design/](docs/design/).

## Surfaces

Each surface falls back to the stock Claude Code view in the cases listed with it.

- **Status line**: five aligned rows (model, tokens, limits, context, cache). Narrow windows drop the least important facts first. It is drawn over the engine's own status line.
- **Band**: one row above the prompt with the turn, elapsed time, the current tool, one summary per agent and the health grade as a badge. Agent summaries drop first when the row is narrow. It is not drawn while a permission dialog is open.
- **Tools pane**: a tabbed pane (tools, cache, agents, limits) opened when a turn starts. If the terminal is too narrow the pane is not placed and a toast names the width needed: 144 columns the first time, 110 once it has been opened.
- **Reply card**: wraps each assistant reply in a rounded box with a header (agent, model, effort, thinking, turn, elapsed time) and a footer of token and cost figures. Summaries (`isSummary`) use the stock view.
- **Code blocks**: a header with the language or path and the line count, with line numbers. A block with no language, or a source over the size limit, uses the stock view.
- **Mermaid blocks**: a closed `mermaid` block is drawn as a box-drawing diagram. The built-in renderer is tried first. When it cannot draw the block, the optional `mmdflux` binary is run at the end of the turn if it is on PATH, and its diagram is cached. When neither produces a diagram, the block shows its source with a "source" tag.
- **Tool group row**: a folded group of tool calls becomes one summary line with a glyph and count per tool. An expanded group uses the stock view.
- **Tool use row**: in the detailed transcript, a row with the tool glyph, name, target and status above the engine's own drawing. The compact row is passed through unchanged unless it holds the call a permission prompt waits for.
- **Permission explainer**: a red box under the row of the call that waits for you. It shows what the call does, why the engine asked, what it writes, how often it ran, and who called it, only where the mod holds the data. Its last row says approval stays with Claude Code.
- **Question header**: an amber box above the AskUserQuestion dialog, with rows (decides, blocks, pick, trade, history, cache, live) drawn only when the mod has data for them. The dialog below it is the stock one.
- **Agent rows**: one line per subagent with status glyph, name, current tool, elapsed time, model, context percent, token sparkline and cost. Hidden rows use the stock view.
- **Toasts**: one-time announcements for a cache miss, a cache about to go cold, a tool loop and a hot usage pace.

## Options

Set these as plugin options. A missing, malformed or out-of-range value falls back to the default.

| Option                   | Default       | What it does                                                            |
| ------------------------ | ------------- | ----------------------------------------------------------------------- |
| `theme`                  | `tokyo-night` | Color theme. An unknown name falls back to `tokyo-night`.               |
| `glyphs`                 | `unicode`     | Glyph set: `unicode` or `nerd`.                                         |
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

Glyph sets: `unicode` (plain one-column symbols, default) and `nerd` (private-use codepoints, needs a Nerd Font). Any other value falls back to `unicode`.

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
- The pane tabs are a row in the pane body, not part of the pane frame, because the frame belongs to the engine.
- The engine draws a blank row above each reply in the normal view; the reply card cannot remove it.
- The tools pane is only placed in wide terminals (see Surfaces).

## Development checks

Setup: run `bun install`, then load the plugin once with `claude --plugin-dir .` so `.claude-plugin/types/` is generated (`tsconfig.json` extends it). Then run the checks.

```sh
claude plugin validate --strict .
tsc -p .
claude plugin test .
bun run lint
bun run format:check
```
