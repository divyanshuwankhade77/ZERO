import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { dirname } from 'path'

/** Read a saved file. A damaged file is kept as a copy next to it, so the next save can't wipe out what is left in it. */
export function readJson<T>(path: string, fallback: T): T {
  try {
    if (!existsSync(path)) return fallback
    return JSON.parse(readFileSync(path, 'utf8')) as T
  } catch (err) {
    console.error(`[zero] could not read ${path}:`, err)
    try {
      copyFileSync(path, `${path}.damaged-${Date.now()}`)
    } catch {
      // The file can't be read at all, so there is nothing to keep.
    }
    return fallback
  }
}

/** Write to a temp file then rename, so a crash mid-write never corrupts the file. Only this user may read it (Linux/macOS). */
export function writeJsonAtomic(path: string, data: unknown): void {
  mkdirSync(dirname(path), { recursive: true })
  const tmp = `${path}.tmp`
  writeFileSync(tmp, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 })
  renameSync(tmp, path)
}
