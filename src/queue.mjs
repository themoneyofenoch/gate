#!/usr/bin/env node
/**
 * gate queue — the reds as work, each with a target.
 *
 *   node src/queue.mjs          rebuild gate/queue.json and gate/QUEUE.md
 *   node src/queue.mjs top      print the one item to take first
 *   node src/queue.mjs --json   the queue for a machine
 *
 * The runner writes the queue at the end of every run, so it always matches
 * the last run. An item leaves the queue only when its check is green; a row
 * turns REAL only when proofs.json has the red behind it.
 */
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { readFirst } from './lists.mjs'
import { proofsFile, readProofs } from './proofs.mjs'

// A check prints either ❌ (the gate's own mark) or RED (the style every app
// check uses); both carry `— expected <x>, got <y>` and both must reach the page.
const RED_LINE = /^(?:❌|RED)\s+(.*?)\s+—\s+expected\s+(.*?),\s+got\s+(.*)$/
const NAMED_CHECK = /([A-Za-z0-9._-]+\.mjs)/

// The command a Bot runs to prove one check, written from the app root.
const runnerCommand = () =>
  'node ' +
  path
    .relative(process.cwd(), path.join(path.dirname(fileURLToPath(import.meta.url)), 'runner.mjs'))
    .split(path.sep)
    .join('/')

export const allRows = (root, cfg) => {
  const read = (p) => {
    try {
      return readFirst(root, p, [])
    } catch {
      return []
    }
  }
  return [...read(cfg.lists?.actions), ...read(cfg.lists?.rules), ...read(cfg.lists?.systems)]
}

// One item per red line. Priority: 1 when a row that claims REAL rides on it,
// 2 when any row does, 3 when nothing in the lists names the check.
export function itemsFrom({ rows = [], report = null, proofs = null } = {}) {
  const riders = new Map()
  for (const row of rows) {
    const m = String(row?.check ?? '') + ' ' + String(row?.proven ?? '')
    const named = m.match(NAMED_CHECK)
    if (!named) continue
    const list = riders.get(named[1]) ?? []
    list.push({ id: row.id, claimed: row.verdict ?? null })
    riders.set(named[1], list)
  }

  const items = []
  for (const check of report?.checks ?? []) {
    if (check.verdict !== 'RED') continue
    const ride = riders.get(check.file) ?? []
    for (const [i, raw] of (check.reasons ?? []).entries()) {
      const m = String(raw).match(RED_LINE)
      const rule = m ? m[1] : String(raw).replace(/^(❌|RED)\s*/, '')
      const expected = m ? m[2] : 'not said — the check must say what should be true'
      const got = m ? m[3] : 'see the run'
      items.push({
        id: check.file.replace(/\.mjs$/, '') + '#' + (i + 1),
        check: check.file,
        rule,
        expected,
        got,
        rows: ride.map((r) => r.id),
        priority: ride.some((r) => r.claimed === 'REAL') ? 1 : ride.length ? 2 : 3,
        proof: runnerCommand() + ' ' + check.file,
      })
    }
  }
  // A dead row is work too: the member sees a control that promises something
  // and nothing keeps the promise. Its target comes from the row's `expected`.
  for (const row of rows) {
    if (row?.verdict !== 'FAKE') continue
    const suggested = String(row.id ?? 'row').replace(/[^A-Za-z0-9._-]+/g, '-') + '.mjs'
    items.push({
      id: String(row.id ?? 'row') + '#dead',
      check: String(row.check ?? '') || 'no check yet',
      rule: String(row.name ?? row.id ?? 'a dead row'),
      expected: String(row.expected ?? 'not said — the row must carry what should be true'),
      got: 'the screen only: nothing is saved and nothing is enforced',
      rows: [String(row.id ?? '')],
      priority: 1,
      suggestedCheck: suggested,
      proof: 'write a check named ' + suggested + ' that fails now, then ' + runnerCommand() + ' ' + suggested,
    })
  }

  // A check that is green but has never been red proves nothing yet. It is
  // queued so a Bot breaks the rule on purpose once and watches the check
  // catch it — after that first red the row can turn REAL.
  for (const check of report?.checks ?? []) {
    if (check.verdict !== 'GREEN') continue
    if (proofs?.checks?.[check.file]?.firstRed) continue
    const ride = riders.get(check.file) ?? []
    items.push({
      id: check.file.replace(/\.mjs$/, '') + '#proof',
      check: check.file,
      rule: 'proof needed — ' + check.file + ' is green but has never been seen red',
      expected: 'the check fails when the rule is broken, then passes when it is restored',
      got: 'green in every run so far',
      rows: ride.map((r) => r.id),
      priority: ride.length ? 2 : 3,
      proof: 'break the rule on purpose (throwaway only), then ' + runnerCommand() + ' ' + check.file,
    })
  }

  return items.sort((a, b) => a.priority - b.priority || a.check.localeCompare(b.check) || a.id.localeCompare(b.id))
}

export function queuePaths(root, cfg) {
  const dir = path.join(root, path.dirname(cfg.reportDir ?? 'gate/.runs'))
  return { dir, json: path.join(dir, 'queue.json'), md: path.join(dir, 'QUEUE.md') }
}

export function renderQueue({ app, at, items }) {
  const lines = ['# Queue — ' + items.length + ' item(s)' + (items.length ? '' : ' — nothing red'), '', 'written ' + at + (app ? ' for ' + app : ''), '']
  items.forEach((item, i) => {
    lines.push(i + 1 + '. ' + item.rule + ' — expected ' + item.expected + ', got ' + item.got)
    lines.push('   check ' + item.check + (item.rows.length ? ' · rows ' + item.rows.join(', ') : ' · no row names this check'))
    if (item.proof) lines.push('   prove: ' + item.proof)
    if (item.firstSeen) {
      lines.push('   since ' + String(item.firstSeen).slice(0, 10) + ' · red in ' + (item.runs ?? 1) + ' run(s)')
    }
  })
  if (items.length) lines.push('', 'Take the top one. It leaves the queue when its check is green again.')
  return lines.join('\n') + '\n'
}

export function writeQueue(root, cfg, report, rows) {
  const proofs = readProofs(proofsFile(cfg, root))
  const items = itemsFrom({ rows, report, proofs })
  const at = report?.at ?? new Date().toISOString()
  const paths = queuePaths(root, cfg)
  // Memory: an item that comes back looks the same, so the queue carries its
  // own history forward — the day it first went red and how many runs it has
  // stayed red. A repeat offender shows its count instead of hiding.
  const previous = readPreviousQueue(paths.json)
  const remembered = items.map((item) => {
    const was = previous.get(item.id)
    return { ...item, firstSeen: was?.firstSeen ?? at, runs: (was?.runs ?? 0) + 1 }
  })
  mkdirSync(paths.dir, { recursive: true })
  const body = { app: cfg.app ?? null, at, items: remembered }
  writeFileSync(paths.json, JSON.stringify(body, null, 2) + '\n')
  writeFileSync(paths.md, renderQueue({ app: cfg.app, at, items: remembered }))
  return { items: remembered, ...paths }
}

function readPreviousQueue(file) {
  try {
    const q = JSON.parse(readFileSync(file, 'utf8'))
    const map = new Map()
    for (const item of q.items ?? []) map.set(item.id, item)
    return map
  } catch {
    return new Map()
  }
}

function readQueue(file) {
  try {
    const q = JSON.parse(readFileSync(file, 'utf8'))
    return Array.isArray(q.items) ? q : null
  } catch {
    return null
  }
}

// realpath both sides: /tmp is a symlink to /private/tmp on macOS
const isMain =
  process.argv[1] &&
  (() => {
    try {
      return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
    } catch {
      return false
    }
  })()
if (isMain) {
  const cmd = process.argv[2] ?? 'build'
  const root = process.cwd()
  const cfgPath = path.join(root, 'gate.config.json')
  if (!existsSync(cfgPath)) {
    console.error('gate queue: no gate.config.json here')
    process.exit(2)
  }
  const cfg = JSON.parse(readFileSync(cfgPath, 'utf8'))
  const report = readFirst(root, path.join(cfg.reportDir ?? 'gate/.runs', 'last-run.json'), null)
  if (!report) {
    console.error('gate queue: no last run — run node src/runner.mjs first')
    process.exit(2)
  }
  const rows = allRows(root, cfg)
  const paths = queuePaths(root, cfg)
  // Reading the queue must not count as a run: top and --json read what the
  // last run wrote, and only build (or a missing file) writes a new one.
  const saved = () => readQueue(paths.json) ?? writeQueue(root, cfg, report, rows)
  if (cmd === 'top') {
    const first = saved().items[0]
    console.log(
      first
        ? first.rule +
            ' — expected ' + first.expected +
            ', got ' + first.got +
            ' (' + first.check + ', red in ' + (first.runs ?? 1) + ' run(s))'
        : 'queue: empty — nothing red',
    )
    process.exit(0)
  }
  if (process.argv.includes('--json')) {
    const q = saved()
    console.log(JSON.stringify({ app: cfg.app ?? null, at: q.at ?? report.at, items: q.items }, null, 2))
  } else {
    const out = writeQueue(root, cfg, report, rows)
    process.stdout.write(renderQueue({ app: cfg.app, at: report.at, items: out.items }))
  }
}
