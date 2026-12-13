// proofs — what each check has been seen to do, saved as plain JSON.
//
// A green check proves nothing until it has been seen red once. The runner
// folds every run into this file; the page reads it and calls a row REAL only
// when its check has a red run behind it and a green run after it. The file
// sits beside .runs (not inside it) so it can be committed and survives a
// fresh clone, where .runs is throwaway.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const EMPTY = { version: 1, app: null, updatedAt: null, checks: {} }

// gate/proofs.json for reportDir gate/.runs; proofs.json beside any other.
export function proofsFile(cfg, root = process.cwd()) {
  const reportDir = cfg.reportDir ?? 'gate/.runs'
  return path.join(root, path.dirname(reportDir), 'proofs.json')
}

export function readProofs(file) {
  if (!existsSync(file)) return { ...EMPTY, checks: {} }
  try {
    const p = JSON.parse(readFileSync(file, 'utf8'))
    return { version: 1, app: p.app ?? null, updatedAt: p.updatedAt ?? null, checks: p.checks ?? {} }
  } catch {
    return { ...EMPTY, checks: {} }
  }
}

// Fold one run's verdicts in. A first red is kept for ever; the first green
// after it is the moment the check was proved. A later red does not erase it —
// the page still refuses REAL while the last run is red.
export function fold(proofs, results, at) {
  const checks = { ...proofs.checks }
  for (const r of results ?? []) {
    if (!r?.file) continue
    const e = { ...(checks[r.file] ?? {}) }
    e.lastVerdict = r.verdict
    e.lastAt = at
    if (r.verdict === 'RED') {
      if (!e.firstRed) e.firstRed = at
      e.lastRed = at
    } else if (r.verdict === 'GREEN' && e.firstRed && !e.provedAt) {
      e.provedAt = at
    }
    checks[r.file] = e
  }
  return { ...proofs, checks, updatedAt: at }
}

// A check that is gone takes its proof with it.
export function prune(proofs, files) {
  const checks = {}
  for (const f of files) if (proofs.checks[f]) checks[f] = proofs.checks[f]
  return { ...proofs, checks }
}

// Rebuild from the stamped run files, oldest first. Used the first time
// proofs.json is missing, so history already on disk is not thrown away.
export function seed(reportDir) {
  let out = { ...EMPTY, checks: {} }
  if (!existsSync(reportDir)) return out
  const runs = readdirSync(reportDir)
    .filter((f) => f.endsWith('.json') && f !== 'last-run.json')
    .map((f) => {
      try {
        return JSON.parse(readFileSync(path.join(reportDir, f), 'utf8'))
      } catch {
        return null
      }
    })
    .filter((r) => r && Array.isArray(r.checks))
    .sort((a, b) => String(a.at).localeCompare(String(b.at)))
  for (const run of runs) out = fold(out, run.checks, run.at)
  return out
}

export function writeProofs(file, proofs) {
  writeFileSync(file, JSON.stringify(proofs, null, 2) + '\n')
}

// One line per check, for a person reading the file or a test checking it.
export function describe(proofs) {
  return Object.entries(proofs.checks).map(([file, e]) => ({
    file,
    proved: Boolean(e.provedAt),
    firstRed: e.firstRed ?? null,
    provedAt: e.provedAt ?? null,
    lastVerdict: e.lastVerdict ?? null,
    lastAt: e.lastAt ?? null,
  }))
}
