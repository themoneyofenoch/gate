#!/usr/bin/env node
/**
 * lint.mjs — every way a list can lie, one case each.
 *
 * Builds a throwaway app with a good set of lists, then breaks one thing at a
 * time and asserts the lint names it and exits non-zero.
 */
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src')
let fails = 0
const ok = (cond, label, detail = '') => {
  console.log((cond ? '✅' : '❌') + ' ' + label + (detail ? ' — ' + detail : ''))
  if (!cond) fails++
}

const app = mkdtempSync(path.join(tmpdir(), 'gate-lint-'))
mkdirSync(path.join(app, 'checks'))
mkdirSync(path.join(app, 'lists'))
writeFileSync(
  path.join(app, 'gate.config.json'),
  JSON.stringify(
    {
      app: 'LintTest',
      checkDir: 'checks',
      lists: { actions: 'lists/actions.json', rules: 'lists/rules.json', systems: 'lists/systems.json' },
      reportDir: 'runs',
      coverageAllow: 'allow.json',
    },
    null,
    2,
  ),
)
writeFileSync(path.join(app, 'checks/ok.mjs'), 'process.exit(0)\n')
writeFileSync(path.join(app, 'checks/second.mjs'), 'process.exit(0)\n')
// one screen with controls, known-uncovered at first so the clean case passes
mkdirSync(path.join(app, 'src'))
writeFileSync(path.join(app, 'src/Screen.tsx'), 'export const S = () => <button onClick={go}>Go</button>\n')
writeFileSync(path.join(app, 'allow.json'), JSON.stringify({ known: ['src/Screen.tsx'] }, null, 2))
writeFileSync(
  path.join(app, 'proofs.json'),
  JSON.stringify(
    {
      version: 1,
      checks: {
        'ok.mjs': { firstRed: '2026-12-12T00:00:00.000Z', provedAt: '2026-12-13T00:00:00.000Z', lastVerdict: 'GREEN' },
      },
    },
    null,
    2,
  ),
)

const good = () => ({
  actions: [{ id: 'a', name: 'thing', proven: 'ok.mjs', face: 'action', verdict: 'REAL' }],
  rules: [{ id: 'r1', route: '/x', face: 'action' }],
  systems: [],
})
const writeLists = ({ actions, rules, systems }, raw) => {
  writeFileSync(path.join(app, 'lists/actions.json'), raw?.actions ?? JSON.stringify(actions ?? [], null, 2))
  writeFileSync(path.join(app, 'lists/rules.json'), raw?.rules ?? JSON.stringify(rules ?? [], null, 2))
  writeFileSync(path.join(app, 'lists/systems.json'), raw?.systems ?? JSON.stringify(systems ?? [], null, 2))
}
const lint = (...args) => spawnSync(process.execPath, [path.join(SRC, 'lint.mjs'), ...args], { cwd: app, encoding: 'utf8' })

const expectRed = (label, lists, needle) => {
  writeLists(lists)
  const r = lint()
  ok(r.status === 1, label + ' — exits 1', 'exit=' + r.status)
  ok(r.stdout.includes(needle), label + ' — names it', JSON.stringify(needle))
}

writeLists(good())
let r = lint()
ok(r.status === 0, 'a clean list passes', 'exit=' + r.status)
ok(r.stdout.includes('LINT — GREEN'), 'and says so', r.stdout.trim().split('\n').pop())

// a screen not in the list and not known fails; a known one is counted
writeFileSync(path.join(app, 'allow.json'), JSON.stringify({ known: [] }, null, 2))
r = lint()
ok(r.status === 1 && r.stdout.includes('has 2 control(s) and no row'), 'a screen with controls and no row is red', r.stdout.split('\n')[0])
writeFileSync(path.join(app, 'allow.json'), JSON.stringify({ known: ['src/Screen.tsx'] }, null, 2))
r = lint()
ok(r.status === 0 && r.stdout.includes('1 known screen(s) still uncovered'), 'a known screen is counted, not failed', r.stdout.trim().split('\n').pop())

expectRed(
  'a duplicate id',
  { ...good(), actions: [...good().actions, { id: 'a', name: 'copy', face: 'action' }] },
  'duplicate id',
)
expectRed('a row with no id', { ...good(), actions: [{ name: 'x', face: 'action' }] }, 'has no id')
expectRed('a face outside the ten', { ...good(), actions: [{ id: 'z', name: 'x', face: 'vibes' }] }, 'is not one of the ten')
expectRed('a verdict that is not one of three', { ...good(), actions: [{ id: 'z', name: 'x', face: 'action', verdict: 'PROBABLY' }] }, 'is not REAL, FAKE or UNTESTED')
expectRed(
  'a REAL row with no proof',
  { ...good(), actions: [{ id: 'z', name: 'x', proven: 'second.mjs', face: 'action', verdict: 'REAL' }] },
  'has never been seen red',
)
expectRed(
  'a check file that is not there',
  { ...good(), actions: [{ id: 'z', name: 'x', proven: 'ghost.mjs', face: 'action' }] },
  'which is not in checks',
)
expectRed('a rule with no route', { ...good(), rules: [{ id: 'r2', face: 'action' }] }, 'missing route')
expectRed(
  'a dead row that does not say what should be true',
  { ...good(), actions: [{ id: 'z', name: 'x', face: 'action', verdict: 'FAKE' }] },
  'does not say what should be true',
)
writeLists({
  ...good(),
  actions: [{ id: 'z', name: 'x', face: 'action', verdict: 'FAKE', expected: 'the switch saves' }],
})
r = lint()
ok(r.status === 0, 'a dead row with an expected passes', 'exit=' + r.status)
writeLists(good(), { actions: '[' })
r = lint()
ok(r.status === 1 && r.stdout.includes('is not valid JSON'), 'a list that is not JSON is named')

rmSync(path.join(app, 'lists/systems.json'))
r = lint()
ok(r.status === 1 && r.stdout.includes('no list file'), 'a missing list is named')

writeLists(good())
writeFileSync(path.join(app, 'lists/actions.json'), JSON.stringify([...good().actions, { id: 'a', name: 'copy', face: 'action' }]))
r = lint('--json')
const parsed = JSON.parse(r.stdout)
ok(r.status === 1 && parsed.reds.length > 0, '--json prints the reds for a machine', 'reds=' + (parsed.reds?.length ?? 'none'))

rmSync(app, { recursive: true, force: true })
console.log('')
console.log(fails ? 'LINT TEST: RED — ' + fails + ' failed' : 'LINT TEST: GREEN — every lie is caught')
process.exit(fails ? 1 : 0)
