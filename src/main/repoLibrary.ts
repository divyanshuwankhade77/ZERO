import { app } from 'electron'
import { join } from 'path'
import type { InstallCheck, RepoContext } from '@shared/types'
import { checkInstall } from './packageCheck'
import { readJson, writeJsonAtomic } from './jsonFile'
import { fetchRepo, REPO_FORMAT } from './github'

// The user's saved repositories, kept on this computer (repos.json in Zero's data folder).
// Any chat can use them: when a message names a saved repo, Zero answers from it.

const file = (): string => join(app.getPath('userData'), 'repos.json')
let cache: RepoContext[] | null = null

function load(): RepoContext[] {
  if (!cache) {
    const data = readJson<unknown>(file(), [])
    cache = Array.isArray(data)
      ? (data as RepoContext[]).filter((r) => r && typeof r.fullName === 'string' && typeof r.context === 'string')
      : []
  }
  return cache
}

export function listRepos(): RepoContext[] {
  return [...load()].sort((a, b) => a.fullName.localeCompare(b.fullName))
}

export function saveRepo(repo: RepoContext): RepoContext[] {
  if (!repo || typeof repo.fullName !== 'string' || typeof repo.context !== 'string') throw new Error('Invalid repository')
  const all = load()
  const index = all.findIndex((r) => r.fullName.toLowerCase() === repo.fullName.toLowerCase())
  if (index >= 0) all[index] = repo
  else all.push(repo)
  writeJsonAtomic(file(), all)
  return listRepos()
}

/** Read a repo from GitHub (again) and save it to the library. */
export async function addRepo(input: string): Promise<RepoContext> {
  const repo = await fetchRepo(input)
  saveRepo(repo)
  return repo
}

const SEVERITY = { missing: 4, mismatch: 3, unknown: 2, other: 1, verified: 0 }

/** Check every install command in a command block; the most worrying result wins. */
export async function checkCodeBlock(code: string, fullName?: string): Promise<InstallCheck | null> {
  const named = load().find((r) => r.fullName.toLowerCase() === fullName?.toLowerCase())?.packages ?? []
  const lines = code
    .replace(/\s*[\\`]\n\s*/g, ' ')
    .split(/\n|&&/)
    .slice(0, 8)
  const results = await Promise.all(lines.map((l) => checkInstall(l, fullName, named)))
  return results.reduce<InstallCheck | null>((worst, r) => (r && (!worst || SEVERITY[r.status] > SEVERITY[worst.status]) ? r : worst), null)
}

/** Re-read repos saved by an older version of Zero. If GitHub can't be reached, the old copy stays. */
export async function refreshOldRepos(): Promise<RepoContext[]> {
  for (const old of load().filter((r) => (r.format ?? 1) < REPO_FORMAT)) {
    try {
      const fresh = await fetchRepo(old.fullName)
      // Skip it if the user removed the repo in the meantime.
      if (load().some((r) => r.fullName.toLowerCase() === fresh.fullName.toLowerCase())) saveRepo(fresh)
    } catch {
      // Offline or rate-limited: try again at the next start.
    }
  }
  return listRepos()
}

export function removeRepo(fullName: string): RepoContext[] {
  cache = load().filter((r) => r.fullName.toLowerCase() !== String(fullName).toLowerCase())
  writeJsonAtomic(file(), cache)
  return listRepos()
}
