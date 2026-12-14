#!/usr/bin/env node
/**
 * queue.mjs — every red becomes one item, with its target, and leaves when green.
 */
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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

const app = mkdtempSync(path.join(tmpdir(), 'gate-queue-'))
mkdirSync(path.join(app, 'checks'))
mkdirSync(path.join(app, 'lists'))
writeFileSync(
  path.join(app, 'gate.config.json'),
  JSON.stringify(
    {
      app: 'QueueTest',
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
      { id: 'block-chat-menu', name: 'Block', proven: 'red1.mjs', face: 'action', verdict: 'REAL' },
      { id: 'green-thing', name: 'Green', proven: 'green1.mjs', face: 'action', verdict: 'REAL' },
    ],
    null,
    2,
  ),
)
writeFileSync(path.join(app, 'lists/rules.json'), '[]')
writeFileSync(path.join(app, 'lists/systems.json'), '[]')

// one red line that names its target, one that does not
const redCheck = () =>
  writeFileSync(
    path.join(app, 'checks/red1.mjs'),
    [
      "console.log('❌ block ends the pair for both — expected 403 blocked and chat gone, got 201 chat still there')",
      "console.log('❌ silent rule broke')",
      'process.exit(1)',
      '',
    ].join('\n'),
  )
const greenCheck = (file) => writeFileSync(path.join(app, 'checks', file), "console.log('✅ ok')\nprocess.exit(0)\n")

const run = (...args) => spawnSync(process.execPath, [path.join(SRC, 'runner.mjs'), ...args], { cwd: app, encoding: 'utf8' })
const queueCmd = (...args) => spawnSync(process.execPath, [path.join(SRC, 'queue.mjs'), ...args], { cwd: app, encoding: 'utf8' })
// proofs.json and the queue sit beside .runs, so with reportDir 'runs' they are at the root
const queue = () => JSON.parse(readFileSync(path.join(app, 'queue.json'), 'utf8'))
const md = () => readFileSync(path.join(app, 'QUEUE.md'), 'utf8')

redCheck()
// a red check that no row names — it must sit behind the rows that do
writeFileSync(
  path.join(app, 'checks/lonely.mjs'),
  [
    "console.log('❌ nobody named this — expected it to work, got nothing')",
    'process.exit(1)',
    '',
  ].join('\n'),
)
greenCheck('green1.mjs')
let r = run()
ok(r.status === 1, 'the run is red', 'exit=' + r.status)
ok(r.stdout.includes('queue: 4 item(s)'), 'the runner writes the queue', '3 red lines plus one proof item')

let q = queue()
ok(q.items.length === 4, 'one item per red line, plus one for the never-red green', 'items=' + q.items.length)
const first = q.items[0]
ok(first.priority === 1, 'a row that claims REAL puts its item first', 'priority=' + first.priority)
ok(first.rule === 'block ends the pair for both', 'the item carries the rule', first.rule)
ok(first.expected === '403 blocked and chat gone', 'the item carries the target', first.expected)
ok(first.got === '201 chat still there', 'the item carries what came back', first.got)
ok(first.rows.join() === 'block-chat-menu', 'the item names the row riding on it', first.rows.join())
ok(first.proof.includes('runner.mjs red1.mjs'), 'the item says how to prove it', first.proof)
ok(first.runs === 1, 'a new item starts at one run', 'runs=' + first.runs)

const firstSeen = first.firstSeen
r = run()
q = queue()
ok(q.items[0].runs === 2, 'a second red run counts twice', 'runs=' + q.items[0].runs)
ok(q.items[0].firstSeen === firstSeen, 'the first sighting does not move', q.items[0].firstSeen)
ok(md().includes('red in 2 run(s)'), 'the markdown shows the count')
const silent = q.items[1]
ok(silent.expected.startsWith('not said'), 'a silent red is offered no target, and says so', silent.expected)
ok(md().includes('Take the top one'), 'the markdown tells a Bot what to do', '')
ok(md().includes('prove:'), 'the markdown carries the prove line')
ok(q.items[2].id === 'green1#proof' && q.items[2].priority === 2, 'a green check never seen red is queued for proof', q.items[2].id + ' p' + q.items[2].priority)
ok(q.items[3].check === 'lonely.mjs' && q.items[3].priority === 3, 'a red no row names sits behind the proof item', q.items[3].check + ' p' + q.items[3].priority)

const top = queueCmd('top')
const beforeTop = q.items[0].runs
ok(top.status === 0 && top.stdout.includes('block ends the pair for both'), 'top prints the one to take first', top.stdout.trim())
ok(top.stdout.includes('red1.mjs'), 'top says which check owns it')
ok(queue().items[0].runs === beforeTop, 'reading the queue does not count as a run', 'runs=' + queue().items[0].runs)

greenCheck('red1.mjs')
greenCheck('lonely.mjs')
r = run()
q = queue()
ok(q.items.length === 1 && q.items[0].id === 'green1#proof', 'the red items leave when their checks are green', 'items=' + q.items.length)
ok(md().includes('proof needed'), 'the markdown asks for the missing proof')
ok(q.items.every((i) => i.id.endsWith('#proof')), 'only the unproved green check is still queued')

// a dead row is work too: its target comes from the row itself
writeFileSync(
  path.join(app, 'lists/actions.json'),
  JSON.stringify(
    [
      {
        id: 'hide-age',
        name: 'Hide Age',
        face: 'saving',
        verdict: 'FAKE',
        expected: 'the switch saves and your age stops showing',
      },
    ],
    null,
    2,
  ),
)
r = run()
q = queue()
ok(q.items.length === 2, 'a dead row is queued with no red check', 'items=' + q.items.length)
const deadItem = q.items[0] ?? {}
ok(deadItem.id === 'hide-age#dead', 'the dead item is named after its row', deadItem.id)
ok(deadItem.expected === 'the switch saves and your age stops showing', 'the dead row carries its own target', deadItem.expected)
ok(deadItem.proof.startsWith('write a check named hide-age.mjs'), 'a dead row says to write the failing check first', deadItem.proof)
ok(deadItem.runs === 1, 'a new dead row starts at one run', 'runs=' + deadItem.runs)
const deadTop = queueCmd('top')
ok(deadTop.stdout.includes('Hide Age'), 'top hands a dead row to a Bot', deadTop.stdout.trim())

// a check in the app's RED style reaches the queue with its target
writeFileSync(
  path.join(app, 'checks/redstyle.mjs'),
  ["console.log('RED block broke — expected 403 blocked, got 201 created')", 'process.exit(1)', ''].join('\n'),
)
r = run('redstyle')
q = queue()
const redStyleItem = q.items.find((i) => i.check === 'redstyle.mjs') ?? {}
ok(redStyleItem.rule === 'block broke', 'a RED line becomes an item like a ❌ line', redStyleItem.rule)
ok(
  redStyleItem.expected === '403 blocked' && redStyleItem.got === '201 created',
  'the RED line carries its target and what came back',
  redStyleItem.expected + ' / ' + redStyleItem.got,
)
ok(String(redStyleItem.proof).includes('runner.mjs redstyle.mjs'), 'the RED item says how to prove it', redStyleItem.proof)

// a never-red check becomes proved: red once, then green — its proof item leaves
writeFileSync(
  path.join(app, 'checks/green1.mjs'),
  ["console.log('❌ now broken — expected ok, got broke')", 'process.exit(1)', ''].join('\n'),
)
r = run()
q = queue()
ok(!q.items.some((i) => i.id === 'green1#proof'), 'a red check no longer asks for proof', 'items=' + q.items.length)
ok(q.items.some((i) => i.id === 'green1#1'), 'its red line becomes ordinary work')
greenCheck('green1.mjs')
r = run()
q = queue()
ok(!q.items.some((i) => i.id === 'green1#proof'), 'after red then green the proof item is gone', 'items=' + q.items.length)
const pf = JSON.parse(readFileSync(path.join(app, 'proofs.json'), 'utf8'))
ok(Boolean(pf.checks['green1.mjs']?.provedAt), 'and proofs.json marks it proved', String(pf.checks['green1.mjs']?.provedAt))

rmSync(app, { recursive: true, force: true })
console.log('')
console.log(fails ? 'QUEUE TEST: RED — ' + fails + ' failed' : 'QUEUE TEST: GREEN — every red becomes work')
process.exit(fails ? 1 : 0)
