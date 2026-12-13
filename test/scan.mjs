#!/usr/bin/env node
/**
 * scan.mjs — the controls scan counts tap points and skips what it should.
 *
 * A blind scan is worse than no scan: if it quietly stops seeing a screen, the
 * lint stops guarding it. This builds a throwaway source tree and checks both
 * halves — what is counted, and what is skipped.
 */
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { controlsIn } from '../src/controls.mjs'

let fails = 0
const ok = (cond, label, detail = '') => {
  console.log((cond ? '✅' : '❌') + ' ' + label + (detail ? ' — ' + detail : ''))
  if (!cond) fails++
}

const app = mkdtempSync(path.join(tmpdir(), 'gate-scan-'))
const write = (rel, body) => {
  const full = path.join(app, rel)
  mkdirSync(path.dirname(full), { recursive: true })
  writeFileSync(full, body)
}

write('src/Screen.tsx', 'export const S = () => <button onClick={go}>Go</button>\n')
write('src/components/Press.tsx', 'export const P = () => <Pressable onPress={p} />\n')
write('src/deep/deeper/One.jsx', 'export const O = () => <div onClick={o} />\n')
write('src/plain.ts', 'const x = "onClick="\n')
write('src/Screen.test.tsx', 'export const T = () => <button onClick={t}>T</button>\n')
write('node_modules/pkg/Inside.tsx', 'export const I = () => <button onClick={i}>I</button>\n')
write('gate/Own.tsx', 'export const G = () => <button onClick={g}>G</button>\n')
write('build/Out.tsx', 'export const B = () => <button onClick={b}>B</button>\n')

const found = controlsIn(app)
const by = (rel) => found.find((f) => f.file === path.join('src', rel))?.controls

ok(found.length === 3, 'only the three real screens are found', 'found=' + found.length)
ok(by('Screen.tsx') === 2, 'a button with a handler counts twice', 'count=' + by('Screen.tsx'))
ok(by('components/Press.tsx') === 2, 'Pressable with onPress counts twice', 'count=' + by('components/Press.tsx'))
ok(by('deep/deeper/One.jsx') === 1, 'a nested jsx handler counts once', 'count=' + by('deep/deeper/One.jsx'))
ok(!found.some((f) => f.file.includes('.test.')), 'a test file is skipped')
ok(!found.some((f) => f.file.includes('node_modules')), 'node_modules is skipped')
ok(!found.some((f) => f.file.startsWith('gate/')), 'the gate folder is skipped')
ok(!found.some((f) => f.file.startsWith('build/')), 'build output is skipped')
ok(!found.some((f) => f.file === 'src/plain.ts'), 'a .ts file is not a screen')

const counts = found.map((f) => f.controls)
ok(counts.every((n, i) => i === 0 || counts[i - 1] >= n), 'the busiest screen comes first', counts.join(','))

const narrow = controlsIn(app, ['src/components'])
ok(narrow.length === 1 && narrow[0].file === path.join('src/components/Press.tsx'), 'cfg.scan narrows the walk', 'found=' + narrow.length)

rmSync(app, { recursive: true, force: true })
console.log('')
console.log(fails ? 'SCAN TEST: RED — ' + fails + ' failed' : 'SCAN TEST: GREEN — the scan sees every screen and no noise')
process.exit(fails ? 1 : 0)
