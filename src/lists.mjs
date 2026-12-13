// Finding one list from the config, whichever shape the app uses.
// A copy lives in gate/lists/, lists/ or beside the config at the root.
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

export function readFirst(root, p, fallback) {
  if (!p) return fallback
  for (const candidate of [p, path.basename(p), path.join('lists', path.basename(p)), path.join('gate', p)]) {
    const full = path.join(root, candidate)
    if (existsSync(full)) return JSON.parse(readFileSync(full, 'utf8'))
  }
  return fallback
}
