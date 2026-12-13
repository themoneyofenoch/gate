# The Gate

One command that tries an app's buttons and rules **for real**, prints one verdict, and refuses to let a red one ship.

Built for Ammaniel's apps. The point is simple: no Bot should ever have to be told "check unmatch" — the gate checks it every time, on every app.

## The three lists

Every app keeps three plain JSON lists in `gate/lists/`:

| list | what it holds | example |
|---|---|---|
| `actions.json` | every control a member can touch | BLOCK — chat menu |
| `rules.json` | every "if this, then that" the server enforces | `/messages/send` → 403 `blocked` |
| `systems.json` | the rules nobody taps | who comes first on Discover |

Every row carries one of the **ten faces** — action, reaction, system, saving, permission, time, money, words, look, speed — and one verdict: `REAL`, `FAKE` or `UNTESTED`.

## The four marks

| mark | meaning |
|---|---|
| 🔴🔴🔴🔴🔴🔴🔴 | broken — a thing that does not do what it says |
| 📣📣📣📣📣📣📣📣 | the gate just ran |
| ✅ ✅ ✅ ✅ | proved — and the proof has been seen to fail once |
| 🟡 | never tried |

A check that has never been seen to fail proves nothing. That is the whole rule.

## Adopt it in an app (four steps)

1. Copy `src/`, `checks/` and `lists/` into the app as `gate/` — or add this repo as a submodule at `gate/`.
2. `cp gate.config.example.json gate.config.json` and fill it in: the app name, its API base, how a check mints a throwaway member.
3. Write one check per family in `gate/checks/` — copy `checks/example.mjs` and change it. A check is a small script that prints one line per rule and exits non-zero when one is red.
4. `node src/runner.mjs` for the verdict, `node src/page.mjs` for the page.

## What a check looks like

```js
say(ok, 'block ends the pair for both', 'block=200 matchGone=' + gone)
```

Live seam only. Throwaway members only. Delete every row you write. A rule you cannot trigger honestly is reported as `cannot trigger` — never as green.

## What the runner does

Sequential, one check at a time (checks mint sessions and write rows; two at once fight). Counts a check red when it exits non-zero **or** prints a `❌` / `RED` line. Always names the reason. Writes `gate/.runs/last-run.json` plus a stamped copy.

The exit code is non-zero when anything is red — that is what lets a push, a build or a store send be refused on it.

## The page

`node src/page.mjs` writes one HTML file from the three lists plus the last run: searchable, filterable, with the ten faces and the four marks.

## Rules that stay

- A row is `REAL` only when its check was **green in the last run**. The page reads `gate/.runs/last-run.json`; a filled box in a list can never make a row real. Being seen to fail once is not tracked by the tool yet — a green row means \u201cgreen today\u201d.
- Nothing is ever guessed into the lists — every row comes from the code or from the screen.
- The gate blocks the ship. It never submits, never deploys, never spends.
