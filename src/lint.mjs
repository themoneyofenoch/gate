#!/usr/bin/env node
/**
 * gate lint — a list must not lie.
 *
 *   node src/lint.mjs          every list, one line per problem
 *   node src/lint.mjs --json   the same, for a machine
 *
 * Two kinds of mistake. Shape: a row with no id, a face that is not one of
 * the ten, a verdict that is not REAL / FAKE / UNTESTED, a check file that is
 * not there. A claim: a row that says REAL while its check has no proof in
 * proofs.json — a filled box is not a proof. Exits non-zero when a list lies,
 * so a push or a build can be refused on it.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { FACE_NAMES } from './faces.mjs'
import { readFirst } from './lists.mjs'
import { controlsIn } from './controls.mjs'
import { proofsFile, readProofs } from './proofs.mjs'

const ROOT = process.cwd()
const asJson = process.argv.includes('--json')
const cfgPath = path.join(ROOT, 'gate.config.json')
if (!existsSync(cfgPath)) {
  console.error('gate lint: no gate.config.json here. Copy gate.config.example.json and fill it in.')
  process.exit(2)
}
const cfg = JSON.parse(readFileSync(cfgPath, 'utf8'))
const proofs = readProofs(proofsFile(cfg, ROOT))

const configured = path.join(ROOT, cfg.checkDir ?? 'gate/checks')
const checkDir = existsSync(configured) ? configured : path.join(ROOT, 'checks')
const checkFiles = new Set(existsSync(checkDir) ? readdirSync(checkDir).filter((f) => f.endsWith('.mjs')) : [])
const checkDirLabel = path.relative(ROOT, checkDir) || checkDir

const reds = []
const red = (list, id, problem) => reds.push({ list, id: id ?? '(row)', problem })
const VERDICTS = new Set(['REAL', 'FAKE', 'UNTESTED'])
const faces = new Set(FACE_NAMES)
const seen = new Map()

const LISTS = [
  ['actions', cfg.lists?.actions],
  ['rules', cfg.lists?.rules],
  ['systems', cfg.lists?.systems],
]

let entries = 0
for (const [name, file] of LISTS) {
  let rows
  try {
    rows = readFirst(ROOT, file, null)
  } catch (e) {
    red(name, null, 'is not valid JSON — ' + e.message)
    continue
  }
  if (rows === null) {
    red(name, null, 'no list file — looked for ' + (file ?? 'lists/' + name + '.json'))
    continue
  }
  if (!Array.isArray(rows)) {
    red(name, null, 'is not an array of rows')
    continue
  }
  for (const row of rows) {
    entries++
    const id = row?.id
    if (typeof id !== 'string' || !id.trim()) red(name, null, 'a row has no id')
    else if (seen.has(id)) red(name, id, 'duplicate id, also in ' + seen.get(id))
    else seen.set(id, name)

    if (typeof row?.face !== 'string' || !faces.has(row.face)) {
      red(name, id, 'face "' + (row?.face ?? '') + '" is not one of the ten')
    }
    if ('verdict' in (row ?? {}) && !VERDICTS.has(row.verdict)) {
      red(name, id, 'verdict "' + row.verdict + '" is not REAL, FAKE or UNTESTED')
    }
    if (name === 'rules' && (typeof row?.route !== 'string' || !row.route.trim())) {
      red(name, id, 'missing route')
    }

    const named = String(row?.check ?? '') + ' ' + String(row?.proven ?? '')
    const m = named.match(/([A-Za-z0-9._-]+\.mjs)/)
    const checkedBy = m ? m[1] : ''
    if (checkedBy && !checkFiles.has(checkedBy)) {
      red(name, id, 'names ' + checkedBy + ', which is not in ' + checkDirLabel)
    }
    if (row?.verdict === 'FAKE' && !String(row?.expected ?? '').trim()) {
      red(name, id, 'is dead and does not say what should be true — add an expected')
    }
    if (row?.verdict === 'REAL') {
      if (!checkedBy) red(name, id, 'says REAL with no check named')
      else if (!proofs.checks[checkedBy]?.provedAt) {
        red(name, id, 'says REAL but ' + checkedBy + ' has never been seen red — say UNTESTED until it has')
      }
    }
  }
}

// A screen full of controls with no row is a hole a person can walk through.
const scan = Array.isArray(cfg.scan) ? cfg.scan : ['src']
const allowFile = cfg.coverageAllow ? path.join(ROOT, cfg.coverageAllow) : ''
const allowed = new Set(existsSync(allowFile) ? (JSON.parse(readFileSync(allowFile, 'utf8')).known ?? []) : [])
const controls = controlsIn(ROOT, scan)
const whereText = rows_where()
function rows_where() {
  const all = []
  for (const [, file] of LISTS) {
    let rows
    try {
      rows = readFirst(ROOT, file, null)
    } catch {
      continue
    }
    for (const r of rows ?? []) all.push(String(r?.where ?? ''))
  }
  return all
}
let grandfathered = 0
for (const c of controls) {
  if (allowed.has(c.file)) {
    grandfathered++
    continue
  }
  const named = whereText.some((w) => w.includes(c.file))
  if (!named) red('actions', c.file, 'has ' + c.controls + ' control(s) and no row in the lists — a new screen must be named')
}

if (asJson) {
  console.log(JSON.stringify({ app: cfg.app ?? null, entries, reds }, null, 2))
} else {
  for (const r of reds) console.log('❌ ' + r.list + ' ' + r.id + ' — ' + r.problem)
  console.log('')
  const tail = grandfathered ? ' · ' + grandfathered + ' known screen(s) still uncovered' : ''
  console.log(reds.length ? 'LINT — RED, ' + reds.length + ' in ' + entries + ' row(s)' + tail : 'LINT — GREEN, ' + entries + ' row(s), no lie' + tail)
}
process.exit(reds.length ? 1 : 0)
