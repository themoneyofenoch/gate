#!/usr/bin/env node
/**
 * gate hook — a red gate refuses the push.
 *
 *   node src/hook.mjs install    write .git/hooks/pre-push
 *   node src/hook.mjs status     is it there
 *   node src/hook.mjs remove     take it out
 *
 * The hook runs this gate from the repo root and stops the push when anything
 * is red. It never edits the lists, never deploys, never spends. A push that
 * must go through while the gate is red needs GATE_SKIP=1, said out loud in
 * the terminal.
 */
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const MARK = '# gate-pre-push'
const RUNNER = path.join(path.dirname(fileURLToPath(import.meta.url)), 'runner.mjs')
const top = spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' })
if (top.status !== 0) {
  console.error('gate hook: run this inside the app repo (git rev-parse failed)')
  process.exit(2)
}
const ROOT = top.stdout.trim()
const HOOK = path.join(ROOT, '.git', 'hooks', 'pre-push')
const relative = path.relative(ROOT, RUNNER)

const script = [
  '#!/bin/sh',
  MARK + ' — a red gate refuses the push. Skip once with GATE_SKIP=1.',
  'if [ "$GATE_SKIP" = "1" ]; then echo "gate: skipped by GATE_SKIP=1"; exit 0; fi',
  'cd "$(git rev-parse --show-toplevel)" || exit 0',
  'node "' + relative + '" || { echo "gate: RED — push refused"; exit 1; }',
  '',
].join('\n')

const action = process.argv[2] ?? 'status'
const ours = existsSync(HOOK) && readFileSync(HOOK, 'utf8').includes(MARK)

if (action === 'install') {
  if (existsSync(HOOK) && !ours) {
    console.error('gate hook: another pre-push hook is already there — left alone: ' + HOOK)
    process.exit(1)
  }
  mkdirSync(path.dirname(HOOK), { recursive: true })
  writeFileSync(HOOK, script)
  chmodSync(HOOK, 0o755)
  console.log('gate hook: installed → ' + HOOK)
  console.log('gate hook: it runs ' + relative + ' from the repo root on every push')
} else if (action === 'remove') {
  if (!existsSync(HOOK)) {
    console.log('gate hook: no pre-push hook here')
  } else if (!ours) {
    console.error('gate hook: that hook is not mine — left alone: ' + HOOK)
    process.exit(1)
  } else {
    rmSync(HOOK)
    console.log('gate hook: removed')
  }
} else if (action === 'status') {
  console.log(ours ? 'gate hook: installed → ' + HOOK : 'gate hook: not installed')
} else {
  console.error('gate hook: unknown action ' + action + ' — use install, status or remove')
  process.exit(2)
}
