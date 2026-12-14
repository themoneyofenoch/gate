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
5. `node src/lint.mjs` after editing a list — it refuses a duplicate id, a face outside the ten, a check file that is not there, and a row that says REAL with no proof behind it.

## What a check looks like

```js
say(ok, 'block ends the pair for both', '403 blocked and chat gone', status + ' ' + gone)
```

A red line carries the expectation beside what came back — `expected 403 blocked and chat gone, got 201 chat still there` — so the queue can copy it word for word. New and touched checks must say it; the runner nudges an older check with one line and never fails it for staying silent.

Live seam only. Throwaway members only. Delete every row you write. A rule you cannot trigger honestly is reported as `cannot trigger` — never as green.

## What the runner does

Sequential, one check at a time (checks mint sessions and write rows; two at once fight). Counts a check red when it exits non-zero **or** prints a `❌` / `RED` line. Always names the reason. Writes `gate/.runs/last-run.json` plus a stamped copy, and folds every verdict into `gate/proofs.json`.

`gate/proofs.json` is the proof file: per check, its first red, its first green after that red, and its last verdict. It sits beside `.runs` so it can be committed; `.runs` itself is throwaway. The first time it is missing it is rebuilt from the stamped runs already on disk.

The exit code is non-zero when anything is red — that is what lets a push, a build or a store send be refused on it.

## The page

`node src/page.mjs` writes one HTML file from the three lists, the last run and the proof file: searchable, filterable, with the ten faces and the four marks. Each row carries an evidence line — `seen red 2026-12-13, green since 2026-12-13` or `green today, never seen red`.

## Refuse the push

`node src/hook.mjs install` writes a `pre-push` hook that runs the gate from the repo root and stops the push when anything is red. `status` says whether it is there; `remove` takes it out. It never touches another hook that was already there. `GATE_SKIP=1 git push` skips it once, out loud.

## Lint the lists

`node src/lint.mjs` reads the three lists and refuses a lie: a row with no id, a duplicate id, a face that is not one of the ten, a verdict that is not `REAL` / `FAKE` / `UNTESTED`, a `check` naming a file that is not there, and a row that says `REAL` while its check has no proof in `proofs.json`. `--json` prints the same for a machine. It exits non-zero, so a push or a build can be refused on it.

It also walks the app's source. A screen with controls and no row fails, so a new button cannot ship unseen. Screens already known to be uncatalogued are listed in `gate/coverage-allow.json` (shape in `coverage-allow.example.json`); they are counted in the verdict — `69 known screen(s) still uncovered` — and never fail the lint.

## The queue

`node src/queue.mjs` writes `gate/queue.json` and `gate/QUEUE.md` from the last run: one item per red line, with the rule, its expectation, what came back, and the rows that ride on it. The runner writes it at the end of every run, so it always matches the last run. An item leaves the queue only when its check is green again; `node src/queue.mjs top` prints the one to take first.

A dead row is work too: a row whose verdict is `FAKE` is queued with the target from its own `expected` field, first in line, so a control that promises nothing does not wait for a check to fail.

A check that is green but has never been seen red is queued too: `proof needed — <check>.mjs is green but has never been seen red`. Its `prove:` line says to break the rule on purpose (throwaway only), run the check, and restore it — after that first red the item leaves and the row can turn `REAL`. A check proved this way drops the item on the next run.

Every item carries a `prove:` line. For a red check it is the command to run that check alone; for a dead row it names the check file to write and says it must fail before the fix. A Bot follows the line instead of guessing which command to run.

An item also remembers: the day it first went red, and how many runs it has stayed red (`since 2026-12-13 · red in 4 run(s)`). A repeat offender shows its count instead of looking new every morning.

## Rules that stay

- A row is `REAL` only when its check was **green in the last run** and **has a red run behind it** in `gate/proofs.json`. A green check that has never gone red stays 🟡 \u201cnever tried\u201d — it proves nothing yet.
- A filled box in a list can never make a row real. The only proof the page believes is a run it saved itself.
- Nothing is ever guessed into the lists — every row comes from the code or from the screen.
- The gate blocks the ship. It never submits, never deploys, never spends.
