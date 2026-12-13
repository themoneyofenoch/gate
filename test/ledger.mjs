#!/usr/bin/env node
/**
 * ledger.mjs — the gate's own proof.
 *
 * Builds a throwaway app, makes a check go red, then green, and asserts the
 * page is only allowed to say REAL when a red run is behind the green one.
 * Every run happens in a temp folder; no real app is touched.
 */
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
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

const app = mkdtempSync(path.join(tmpdir(), 'gate-ledger-'))
const checks = path.join(app, 'checks')
mkdirSync(checks)
mkdirSync(path.join(app, 'lists'))

writeFileSync(
  path.join(app, 'gate.config.json'),
  JSON.stringify(
    {
      app: 'LedgerTest',
      checkDir: 'checks',
      lists: { actions: 'lists/actions.json', rules: 'lists/rules.json', systems: 'lists/systems.json' },
      reportDir: 'runs',
      page: 'page.html',
    },
    null,
    2,
  ),
)
writeFileSync(
  path.join(app, 'lists/actions.json'),
  JSON.stringify(
    [
      { id: 'a', name: 'red thing', proven: 'red.mjs', face: 'action', verdict: 'REAL' },
      { id: 'b', name: 'green thing', proven: 'green.mjs', face: 'action', verdict: 'REAL' },
      { id: 'c', name: 'no check thing', proven: 'no check', face: 'action', verdict: 'UNTESTED' },
    ],
    null,
    2,
  ),
)
writeFileSync(path.join(app, 'lists/rules.json'), '[]')
writeFileSync(path.join(app, 'lists/systems.json'), '[]')

const green = (name) => writeFileSync(path.join(checks, name), "console.log('✅ " + name + " ok')\nprocess.exit(0)\n")
const red = (name) => writeFileSync(path.join(checks, name), "console.log('❌ " + name + " broke')\nprocess.exit(1)\n")

const run = (...args) => spawnSync(process.execPath, [path.join(SRC, 'runner.mjs'), ...args], { cwd: app, encoding: 'utf8' })
const page = () => spawnSync(process.execPath, [path.join(SRC, 'page.mjs')], { cwd: app, encoding: 'utf8' })
const proofs = () => JSON.parse(readFileSync(path.join(app, 'proofs.json'), 'utf8'))
const html = () => readFileSync(path.join(app, 'page.html'), 'utf8')
const lastRun = () => JSON.parse(readFileSync(path.join(app, 'runs/last-run.json'), 'utf8'))
const realCount = () => (html().match(/verdict: <b>REAL<\/b>/g) ?? []).length

red('red.mjs')
green('green.mjs')
let r = run()
ok(r.status === 1, 'a red check makes the gate exit 1', 'exit=' + r.status)
ok(Boolean(proofs().checks['red.mjs']?.firstRed), 'the red run is recorded as a first red')
ok(!proofs().checks['green.mjs']?.provedAt, 'a check that has never gone red is not proved')

green('red.mjs')
r = run()
ok(r.status === 0, 'a green check makes the gate exit 0', 'exit=' + r.status)
ok(Boolean(proofs().checks['red.mjs']?.provedAt), 'green after red records the proof')

r = page()
const h = html()
ok(r.status === 0, 'the page builds')
ok(realCount() === 1, 'only the proved row says REAL', 'real=' + realCount())
ok(h.includes('seen red'), 'the proved row shows its red date')
ok(h.includes('green today, never seen red'), 'a green check with no red behind it says so')

rmSync(path.join(app, 'proofs.json'))
r = run('green')
ok(Boolean(proofs().checks['red.mjs']?.provedAt), 'a missing proof file is rebuilt from the saved runs')
ok(lastRun().checks.length === 2, 'a filtered run keeps the checks it did not run', 'checks=' + lastRun().checks.length)
ok(Boolean(proofs().checks['red.mjs']?.provedAt), 'a filtered run does not erase a proof')

rmSync(path.join(checks, 'green.mjs'))
r = run()
ok(!proofs().checks['green.mjs'], 'a deleted check takes its proof with it')

red('red.mjs')
r = run()
ok(r.status === 1, 'a check that breaks again is red again')
r = page()
ok(realCount() === 0, 'a proved check that is red now cannot say REAL', 'real=' + realCount())
ok(html().includes('verdict: <b>FAKE</b>'), 'its row is FAKE')

// hook — a red gate refuses the push
spawnSync('git', ['init', '-q'], { cwd: app })
const hookCmd = (...args) =>
  spawnSync(process.execPath, [path.join(SRC, 'hook.mjs'), ...args], { cwd: app, encoding: 'utf8' })
const hookFile = path.join(app, '.git/hooks/pre-push')
const push = (env = {}) =>
  spawnSync('sh', [hookFile], { cwd: app, encoding: 'utf8', env: { ...process.env, ...env } })

let inst = hookCmd('install')
ok(inst.status === 0, 'the hook installs', (inst.stderr || '').trim())
ok(existsSync(hookFile), 'a pre-push hook file is there')
ok((statSync(hookFile).mode & 0o111) !== 0, 'the hook is executable')

// red.mjs is still red from the step above
let p = push()
ok(p.status === 1, 'a red gate refuses the push', 'exit=' + p.status)
green('red.mjs')
p = push()
ok(p.status === 0, 'a green gate lets the push through', 'exit=' + p.status)
red('red.mjs')
p = push({ GATE_SKIP: '1' })
ok(p.status === 0, 'GATE_SKIP=1 skips it once, out loud', (p.stdout || '').trim())
inst = hookCmd('remove')
ok(!existsSync(hookFile), 'the hook removes cleanly')

// a red line carries the target; a check that stays silent is nudged once
mkdirSync(path.join(app, 'src'), { recursive: true })
writeFileSync(path.join(app, 'src/say.mjs'), readFileSync(path.join(SRC, 'say.mjs')))
writeFileSync(path.join(app, 'checks/silent-red.mjs'), "console.log('❌ nothing said')\nprocess.exit(1)\n")
writeFileSync(
  path.join(app, 'checks/loud-red.mjs'),
  "import { say } from '../src/say.mjs'\nsay(false, 'the gate refuses', '403 blocked', '201 created')\nprocess.exit(1)\n",
)
let s = run('silent')
ok(s.stdout.includes('say no expectation'), 'a red line with no expectation is nudged')
s = run('loud')
ok(!s.stdout.includes('say no expectation'), 'a red line with an expectation is not nudged')
ok(s.stdout.includes('expected 403 blocked, got 201 created'), 'the red line carries the target word for word')

rmSync(app, { recursive: true, force: true })
console.log('')
console.log(fails ? 'LEDGER: RED — ' + fails + ' failed' : 'LEDGER: GREEN — ' + 'the proof rule holds')
process.exit(fails ? 1 : 0)
