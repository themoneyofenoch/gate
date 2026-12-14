#!/usr/bin/env node
/**
 * gate page — one HTML file from the app's three lists plus the last run.
 *
 *   node src/page.mjs
 *
 * The lists are plain JSON so a Bot or a person can add a row:
 *   actions: { id, name, where, calls, enforced, proven, face, verdict }
 *   systems: { id, name, rule, check, face, verdict }
 *   rules:   { id, route, status, error, line, check, face }
 *
 * Every row carries one of the ten faces, and one verdict: REAL / FAKE / UNTESTED.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { MARKS } from './marks.mjs'
import { proofsFile, readProofs } from './proofs.mjs'
import { FACES } from './faces.mjs'
import { readFirst } from './lists.mjs'

const ROOT = process.cwd()
const cfg = JSON.parse(readFileSync(path.join(ROOT, 'gate.config.json'), 'utf8'))
const read = (p, fallback) => readFirst(ROOT, p, fallback)

const actions = read(cfg.lists?.actions, [])
const rules = read(cfg.lists?.rules, [])
const systems = read(cfg.lists?.systems, [])
const last = read(path.join(cfg.reportDir ?? 'gate/.runs', 'last-run.json'), null)
const proofs = readProofs(proofsFile(cfg, ROOT))
const queue = read(path.join(path.dirname(cfg.reportDir ?? 'gate/.runs'), 'queue.json'), { items: [] })
const qItems = Array.isArray(queue?.items) ? queue.items : []
const day = (s) => (s ? String(s).slice(0, 10) : '—')

const esc = (s) =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

const greenNow = new Set(
  (last?.checks ?? []).filter((c) => c.verdict === 'GREEN').map((c) => path.basename(c.file)),
)
function checkedBy(r) {
  const named = `${r.check ?? ''} ${r.proven ?? ''}`
  const m = named.match(/([A-Za-z0-9._-]+\.mjs)/)
  return m ? m[1] : ''
}
function verdictFor(r) {
  const by = checkedBy(r)
  if (!by) return r.claimed === 'FAKE' ? 'FAKE' : 'UNTESTED'
  if (!last) return 'UNTESTED'
  if (!greenNow.has(by)) return 'FAKE'
  // REAL needs both: green in the last run, and a red run behind it.
  // Green today but never seen red stays 🟡 — that is the honest mark.
  return proofs.checks[by]?.provedAt ? 'REAL' : 'UNTESTED'
}

const rows = [
  ...actions.map((r) => ({ ...r, kind: 'button' })),
  ...systems.map((r) => ({ ...r, kind: 'system' })),
  ...rules.map((r) => ({
    ...r,
    kind: 'rule',
    name: r.route,
    proven: r.check || 'no check',
  })),
]
  .map((r) => ({ ...r, claimed: r.verdict }))
  .map((r) => {
    const by = checkedBy(r)
    const p = by ? proofs.checks[by] : null
    return {
      ...r,
      by,
      green: Boolean(by) && greenNow.has(by),
      evidence: !by
        ? ''
        : p?.provedAt
          ? 'seen red ' + day(p.firstRed) + ', green since ' + day(p.provedAt)
          : p
            ? 'green today, never seen red'
            : 'never ran',
      verdict: verdictFor(r),
    }
  })
const count = (v) => rows.filter((r) => r.verdict === v).length
const greenOnly = rows.filter((r) => r.green && r.verdict !== 'REAL').length

const cards = FACES.map(([face, title, sub]) => {
  const fr = rows.filter((r) => (r.face ?? 'action') === face)
  if (!fr.length) return ''
  const good = fr.filter((r) => r.verdict === 'REAL').length
  const body = fr
    .map((r) => {
      const mark = r.verdict === 'REAL' ? MARKS.real : r.verdict === 'FAKE' ? MARKS.broken : MARKS.untried
      const lines = [
        r.where ? `<div class="m"><span>where</span>${esc(r.where)}</div>` : '',
        r.calls ? `<div class="m"><span>calls</span>${esc(r.calls)}</div>` : '',
        r.enforced ? `<div class="m"><span>enforced by</span>${esc(r.enforced)}</div>` : '',
        r.proven ? `<div class="m"><span>proven by</span>${esc(r.proven)}</div>` : '',
        r.evidence ? `<div class="m"><span>proof</span>${esc(r.evidence)}</div>` : '',
        r.rule ? `<div class="m"><span>rule</span>${esc(r.rule)}</div>` : '',
        r.status ? `<div class="m"><span>refuses with</span>${r.status} at line ${esc(r.line ?? '?')}</div>` : '',
      ]
        .filter(Boolean)
        .join('\n')
      return `<article class="row ${String(r.verdict).toLowerCase()}"><div class="rn">${mark} <b>${esc(r.name)}</b> <span class="tag">${r.kind}</span></div>
${lines}
<div class="v">verdict: <b>${esc(r.verdict)}</b></div></article>`
    })
    .join('\n')
  return `<section class="face" data-face="${face}"><h2>${esc(title)} <span class="muted">${esc(sub)}</span></h2>
<p class="fc">${fr.length} here · ${good} proven · ${fr.length - good} not</p>
${body}</section>`
}).join('\n')

const run = last
  ? `<div class="counts"><div class="box good"><b>${last.green}</b><span>${MARKS.ran} green</span></div><div class="box bad"><b>${last.red}</b><span>red</span></div></div><p class="fc">last run ${esc(last.at)}</p>`
  : `<p class="fc">the gate has not run yet — run <code>node src/runner.mjs</code></p>`

const todo = qItems.length
  ? qItems
      .map(
        (it, i) =>
          `<article class="row todo"><div class="rn">${i + 1}. <b>${esc(it.rule)}</b></div>` +
          `<div class="m"><span>expected</span>${esc(it.expected)}</div>` +
          `<div class="m"><span>got now</span>${esc(it.got)}</div>` +
          `<div class="m"><span>check</span>${esc(it.check)}</div>` +
          (it.rows?.length ? `<div class="m"><span>rows</span>${esc(it.rows.join(', '))}</div>` : '') +
          `</article>`,
      )
      .join('\n')
  : '<p class="fc">The queue is empty — nothing red and nothing dead.</p>'

const provedList = Object.entries(proofs.checks ?? {}).filter(([, v]) => v?.provedAt)
const done = provedList.length
  ? provedList
      .map(
        ([file, v]) =>
          `<article class="row done"><div class="rn">${MARKS.real} <b>${esc(file)}</b></div>` +
          `<div class="m"><span>seen red</span>${esc(String(v.firstRed ?? '').slice(0, 10) || '—')}</div>` +
          `<div class="m"><span>green after</span>${esc(String(v.provedAt).slice(0, 10))}</div></article>`,
      )
      .join('\n')
  : '<p class="fc">Nothing is proved yet — no check has been seen red and then green.</p>'

const doc = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(cfg.app)} — the Gate</title><style>
:root{--pink:#F25495;--ink:#1B181C;--body:#4A4A4A;--chip:#FFE8F1;--grey:#8A8A8A;--ok:#2FA36B;--bad:#E5484D}
*{box-sizing:border-box}body{margin:0;font:16px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:var(--ink);background:linear-gradient(160deg,#FFD8E7 0%,#FBE7F0 40%,#CFEEEA 100%);min-height:100vh}
.wrap{max-width:1060px;margin:0 auto;padding:40px 22px 80px}h1{font-size:40px;margin:0 0 6px;font-weight:800;letter-spacing:-.5px}
.sub{color:var(--body);margin:0 0 22px;max-width:720px}.counts{display:flex;gap:12px;flex-wrap:wrap;margin:0 0 18px}
.box{background:#fff;border-radius:18px;padding:14px 18px;min-width:120px}.box b{display:block;font-size:30px;line-height:1}.box span{color:var(--grey);font-size:13px}
.good b{color:var(--ok)}.bad b{color:var(--bad)}
.controls{position:sticky;top:0;z-index:5;background:rgba(255,255,255,.82);backdrop-filter:blur(10px);border-radius:16px;padding:12px;display:flex;gap:8px;flex-wrap:wrap;margin:0 0 24px}
input{flex:1 1 240px;padding:11px 14px;border:0;border-radius:12px;background:var(--chip);font:inherit;outline:none}
.vf{border:0;background:var(--chip);padding:8px 12px;border-radius:999px;font:inherit;font-size:14px;cursor:pointer}.vf.sel{background:var(--pink);color:#fff}
.face h2{font-size:22px;margin:34px 0 2px;font-weight:800}.face h2 .muted{display:block;font-size:14px;font-weight:500;color:var(--body)}
.fc{margin:0 0 12px;color:var(--grey);font-size:13px}.row{background:#fff;border-radius:18px;padding:16px 18px;margin:0 0 10px}.row.fake{outline:2px solid rgba(229,72,77,.35)}
.rn{font-size:17px;margin:0 0 8px}.tag{font-size:11px;color:var(--grey);background:var(--chip);border-radius:999px;padding:2px 8px;margin-left:6px;vertical-align:2px}
.m{display:grid;grid-template-columns:110px 1fr;gap:10px;font-size:13px;color:var(--body);padding:2px 0;word-break:break-word}.m span{color:var(--grey)}
.v{margin-top:8px;font-size:13px;color:var(--grey)}.v b{color:var(--ink)}.foot{margin-top:40px;color:var(--body);font-size:13px}.hidden{display:none!important}
</style></head><body><div class="wrap"><h1>${esc(cfg.app)} — the Gate</h1>
<p class="sub" id="built">built ${esc(new Date().toISOString().slice(0, 16).replace('T', ' '))} UTC</p>
<p class="sub">Every button, every rule and every system in this app, with what enforces it and what proves it. A row is REAL only when its check was green in the last run and had been seen red once before that. Green today but never seen red stays \u201cnever tried\u201d — a green line that has never gone red proves nothing.</p>
<div class="counts"><div class="box"><b>${rows.length}</b><span>entries</span></div><div class="box good"><b>${count('REAL')}</b><span>real</span></div><div class="box bad"><b>${count('FAKE')}</b><span>dead behind</span></div><div class="box"><b>${count('UNTESTED')}</b><span>never tried</span></div><div class="box"><b>${greenOnly}</b><span>green today, not proved</span></div></div>
${run}
<div class="controls"><button class="vf" id="refresh" title="reload this file from disk">⟳ refresh</button><button class="vf tab sel" data-tab="rows">buttons</button><button class="vf tab" data-tab="todo">to do (${qItems.length})</button><button class="vf tab" data-tab="done">done (${provedList.length})</button><input id="q" placeholder="search a button, a rule, a route…"><button class="vf" data-v="">all</button><button class="vf" data-v="REAL">real</button><button class="vf" data-v="FAKE">dead</button><button class="vf" data-v="UNTESTED">never tried</button></div>
<div id="pane-rows">${cards}</div>
<div id="pane-todo" class="hidden"><h2>To do — the queue, top first</h2><p class="fc">Each line is what must become true. The top one is the next piece of work.</p>${todo}</div>
<div id="pane-done" class="hidden"><h2>Done — seen red, then green</h2><p class="fc">A check is only ever counted here after it has failed once.</p>${done}</div>
<p class="foot">Built by the Gate. Every row was read out of the code or seen on the app; nothing here is guessed.</p></div>
<script>const q=document.getElementById('q');let vf='';
function apply(){const t=q.value.toLowerCase();document.querySelectorAll('.row').forEach(r=>{const okV=!vf||r.classList.contains(vf.toLowerCase());const okT=!t||r.textContent.toLowerCase().includes(t);r.classList.toggle('hidden',!(okV&&okT))});document.querySelectorAll('.face').forEach(s=>{s.classList.toggle('hidden',![...s.querySelectorAll('.row')].some(r=>!r.classList.contains('hidden')))})}
q.addEventListener('input',apply);document.querySelectorAll('.vf').forEach(b=>b.addEventListener('click',()=>{document.querySelectorAll('.vf').forEach(x=>x.classList.remove('sel'));b.classList.add('sel');vf=b.dataset.v;apply()}));
document.getElementById('refresh').addEventListener('click',()=>{
  const u=new URL(location.href); u.searchParams.set('v',Date.now()); location.replace(u.toString());
});
document.querySelectorAll('.tab').forEach(b=>b.addEventListener('click',()=>{
  document.getElementById('refresh').addEventListener('click',()=>{
  const u=new URL(location.href); u.searchParams.set('v',Date.now()); location.replace(u.toString());
});
document.querySelectorAll('.tab').forEach(x=>x.classList.remove('sel'));b.classList.add('sel');
  const t=b.dataset.tab;
  for (const pane of ['rows','todo','done']) document.getElementById('pane-'+pane).classList.toggle('hidden',pane!==t);
}));
</script></body></html>`

const out = path.join(ROOT, cfg.page ?? 'gate/gate.html')
writeFileSync(out, doc)
console.log('gate page → ' + out + ' (' + rows.length + ' entries)')
