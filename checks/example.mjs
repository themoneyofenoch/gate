#!/usr/bin/env node
/**
 * example.mjs — the shape every check follows.
 *
 * Rules: live seam only, throwaway members only, delete every row you write,
 * one line per rule, and a red line names the rule and what came back.
 * Exit non-zero if any rule is red.
 */
const API = process.env.GATE_API_BASE || 'https://example.invalid/api'

let reds = 0
function say(ok, name, detail) {
  console.log((ok ? '✅' : '❌') + ' ' + name + (detail ? ' — ' + detail : ''))
  if (!ok) reds++
}

async function health() {
  const r = await fetch(API + '/health').catch((e) => ({
    ok: false,
    status: 'network',
    text: async () => String(e),
  }))
  say(r.ok, 'the app answers on its health route', 'status=' + r.status)
}

await health()
console.log('')
console.log(reds ? 'VERDICT: RED — ' + reds + ' rule(s) failed' : 'VERDICT: GREEN')
process.exit(reds ? 1 : 0)
