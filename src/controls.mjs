// controls — every place the code makes something a member can tap.
//
// The lists can only be checked against the code if we can see the code's own
// controls. This walks the app's source, counts the tap points per file, and
// returns them so lint can refuse a screen that has controls but no row.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

const SKIP_DIRS = new Set(['node_modules', 'dist', 'dist-server', 'build', '.git', 'coverage', 'gate'])

export function walk(dir, out = []) {
  if (!existsSync(dir)) return out
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name)
    let st
    try {
      st = statSync(full)
    } catch {
      continue
    }
    if (st.isDirectory()) {
      if (!SKIP_DIRS.has(name)) walk(full, out)
    } else if (/\.(tsx|jsx)$/.test(name) && !/\.(test|spec)\.(tsx|jsx)$/.test(name)) {
      out.push(full)
    }
  }
  return out
}

// A tap point is a click handler or a literal button element. Counted, not
// interpreted: the question lint asks is "does this file have controls at all".
const TAP = /onClick\s*=|onPress\s*=|<button\b|<Pressable\b/g

export function controlsIn(root, scan = ['src']) {
  const files = []
  const perFile = []
  for (const entry of scan) {
    for (const f of walk(path.join(root, entry))) files.push(f)
  }
  for (const f of files) {
    let text
    try {
      text = readFileSync(f, 'utf8')
    } catch {
      continue
    }
    const n = (text.match(TAP) || []).length
    if (n) perFile.push({ file: path.relative(root, f), controls: n })
  }
  return perFile.sort((a, b) => b.controls - a.controls)
}
