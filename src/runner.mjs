#!/usr/bin/env node
/**
 * gate — one command, every live check, one verdict.
 *
 *   node src/runner.mjs            every check in the app's check folder
 *   node src/runner.mjs money      only checks whose file name matches
 *   node src/runner.mjs --list     what would run
 *
 * A check is a small script that talks to the LIVE seam and prints one line
 * per rule: a tick or a RED line naming the rule and what came back. It exits
 * non-zero when a rule is red. The runner collects them, writes a report card,
 * and exits non-zero so a push, a build or a store send can be refused on it.
 */
import { readFileSync, readdirSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import path from 'node:path'
import { fold, proofsFile, prune, readProofs, seed, writeProofs } from './proofs.mjs'
import { allRows, writeQueue } from './queue.mjs'

const ROOT = process.cwd()
const CFG = path.join(ROOT, 'gate.config.json')
if (!existsSync(CFG)) {
  console.error('gate: no gate.config.json here. Copy gate.config.example.json and fill it in.')
  process.exit(2)
}
const cfg = JSON.parse(readFileSync(CFG, 'utf8'))
const configured = path.join(ROOT, cfg.checkDir ?? 'gate/checks')
// Copied in as gate/ inside an app, or run from the tool's own folder: accept both.
const checkDir = existsSync(configured) ? configured : path.join(ROOT, 'checks')
const filter = process.argv.slice(2).find((a) => !a.startsWith('--'))
const listOnly = process.argv.includes('--list')

if (!existsSync(checkDir)) {
  console.error('gate: check folder missing: ' + checkDir)
  process.exit(2)
}
const allFiles = readdirSync(checkDir)
  .filter((f) => f.endsWith('.mjs'))
  .sort()
const files = allFiles.filter((f) => !filter || f.includes(filter))
if (!files.length) {
  console.error('gate: no checks in ' + checkDir + (filter ? ' matching ' + filter : ''))
  process.exit(2)
}
if (listOnly) {
  for (const f of files) console.log('check ' + f)
  process.exit(0)
}

// Checks may import the app's own server .ts modules, so prefer tsx when the
// app has it. Plain node cannot resolve those .js specifiers.
const TSX = path.join(ROOT, 'node_modules', '.bin', 'tsx')
const RUNNER = existsSync(TSX) ? TSX : process.execPath

function run(file) {
  return new Promise((resolve) => {
    const started = Date.now()
    const child = spawn(RUNNER, [path.join(checkDir, file)], {
      cwd: ROOT,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let out = ''
    child.stdout.on('data', (d) => {
      out += d
    })
    child.stderr.on('data', (d) => {
      out += d
    })
    child.on('close', (code) => resolve({ file, code: code ?? 1, out, ms: Date.now() - started }))
  })
}

const results = []
for (const file of files) {
  process.stdout.write('… ' + file + '\n')
  const r = await run(file)
  const lines = r.out
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
  const reasons = lines.filter((l) => /^(❌|RED\b)/.test(l))
  const verdict = r.code === 0 && reasons.length === 0 ? 'GREEN' : 'RED'
  results.push({ ...r, verdict, reasons })
  console.log(
    '  ' +
      (verdict === 'GREEN' ? '✅' : '❌') +
      ' ' +
      file +
      ' — ' +
      verdict +
      ', ' +
      reasons.length +
      ' red line(s), ' +
      (r.ms / 1000).toFixed(1) +
      's',
  )
  if (verdict === 'RED') {
    for (const line of reasons.slice(0, 8)) console.log('     ' + line)
    if (!reasons.length) for (const line of lines.slice(-3)) console.log('     ' + line)
    // The queue copies a red line word for word, so it must say what should
    // be true. Old checks are nudged once, never failed for it.
    const silent = reasons.filter((l) => !/ expected /.test(l)).length
    if (silent) {
      console.log('     ' + silent + ' red line(s) say no expectation — say what should be true: expected 403, got 201')
    }
  }
}

// A filtered run must never erase the checks it did not run: merge by file.
// A full run replaces the file. Each check keeps the date of its own run.
const dir = path.join(ROOT, cfg.reportDir ?? 'gate/.runs')
mkdirSync(dir, { recursive: true })
const lastPath = path.join(dir, 'last-run.json')
const previous = existsSync(lastPath) ? JSON.parse(readFileSync(lastPath, 'utf8')) : null
const at = new Date().toISOString()
const fresh = results.map((r) => ({
  file: r.file,
  verdict: r.verdict,
  ms: r.ms,
  reasons: r.reasons.slice(0, 12),
  at,
}))
const isFullRun = !filter
const kept = isFullRun || !previous ? [] : (previous.checks ?? []).filter((c) => !fresh.some((f) => f.file === c.file))
const checks = [...kept, ...fresh].sort((a, b) => a.file.localeCompare(b.file))
const redsAll = checks.filter((c) => c.verdict === 'RED')
const report = {
  app: cfg.app,
  at,
  full: isFullRun,
  green: checks.length - redsAll.length,
  red: redsAll.length,
  checks,
}

const stamp = at.replace(/[:.]/g, '-')
writeFileSync(lastPath, JSON.stringify(report, null, 2))
writeFileSync(path.join(dir, stamp + '.json'), JSON.stringify(report, null, 2))

// proofs — a check is proved only when it has been seen red once and green
// after it. The file sits beside .runs so it can be committed and survives a
// fresh clone; .runs itself is throwaway.
const proofsAt = proofsFile(cfg, ROOT)
const before = existsSync(proofsAt) ? readProofs(proofsAt) : seed(dir)
const proofs = prune(fold({ ...before, app: cfg.app }, fresh, at), allFiles)
writeProofs(proofsAt, proofs)
const provedCount = allFiles.filter((f) => proofs.checks[f]?.provedAt).length
const queue = writeQueue(ROOT, cfg, report, allRows(ROOT, cfg))

const redsNow = results.filter((r) => r.verdict === 'RED')
console.log('')
console.log('GATE — this run: ' + (results.length - redsNow.length) + ' green, ' + redsNow.length + ' red')
console.log('       file now: ' + report.green + ' green, ' + report.red + ' red of ' + checks.length + ' check(s)' + (isFullRun ? ' (full run)' : ' (merged)'))
console.log('       proved: ' + provedCount + ' of ' + allFiles.length + ' seen red once, then green — ' + proofsAt)
console.log('       queue: ' + queue.items.length + ' item(s) → ' + queue.md)
for (const r of redsNow) console.log('RED  ' + r.file)
process.exit(redsNow.length ? 1 : 0)
