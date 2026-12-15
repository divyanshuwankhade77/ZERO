import type { InstallCheck, RepoContext } from '@shared/types'
import { checkInstall, packagesNamed, parseInstall } from './packageCheck'
import { readJsonCapped, readTextCapped } from './net'

/** Largest reply read from GitHub. Summaries use only a few KB; this just stops huge files. */
const MAX_REPLY = 2_000_000

// Reads a PUBLIC GitHub repository and builds a compact text summary for the AI:
// metadata, part of the file tree, setup files (requirements.txt, package.json, Dockerfile...)
// and the README. Sizes are capped so small local models stay fast.

/** Raise this when the way a repository is summarized improves: saved repos are then re-read once. */
export const REPO_FORMAT = 3

const API = 'https://api.github.com'
const RAW = 'https://raw.githubusercontent.com'
const HEADERS = { 'User-Agent': 'Zero-Desktop', Accept: 'application/vnd.github+json' }

// About 2,000 tokens in total: enough for setup questions, small enough for CPU-only local models.
const README_BUDGET = 4500
const FILES_BUDGET = 2400
const PER_FILE_BUDGET = 1200
const TREE_LINES = 35

/** Setup/usage files worth reading, in priority order (matched on the file name, top two levels). */
const KEY_FILES = [
  /^install(ation)?(\.md|\.txt)?$/i,
  /^requirements(-\w+)?\.txt$/i,
  /^pyproject\.toml$/i,
  /^setup\.py$/i,
  /^package\.json$/i,
  /^dockerfile$/i,
  /^(docker-)?compose\.ya?ml$/i,
  /^makefile$/i,
  /^go\.mod$/i,
  /^cargo\.toml$/i,
  /^\.env\.example$/i,
  /^config\.example\.\w+$/i,
  /^setup\.sh$/i,
  /^install\.sh$/i,
  /^gemfile$/i,
  /^pom\.xml$/i,
  /^build\.gradle(\.kts)?$/i,
  /^cmakelists\.txt$/i,
  /^composer\.json$/i
]

export function parseRepoInput(input: string): { owner: string; repo: string } {
  const text = input.trim()
  const fromUrl = /github\.com[/:]([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)/i.exec(text)
  const fromShort = /^([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)$/.exec(text)
  const m = fromUrl ?? fromShort
  if (!m) throw new Error('That doesn\'t look like a GitHub repository. Use a link like https://github.com/owner/repo')
  return { owner: m[1], repo: m[2].replace(/\.git$/i, '').replace(/[.,)]+$/, '') }
}

async function get(url: string, accept?: string): Promise<Response> {
  let res: Response
  try {
    res = await fetch(url, {
      headers: accept ? { ...HEADERS, Accept: accept } : HEADERS,
      signal: AbortSignal.timeout(15000)
    })
  } catch {
    throw new Error('Could not reach GitHub. Check your internet connection.')
  }
  if (res.status === 403 || res.status === 429) {
    const reset = Number(res.headers.get('x-ratelimit-reset'))
    const when = reset ? ` Try again after ${new Date(reset * 1000).toLocaleTimeString()}.` : ''
    throw new Error(`GitHub's limit for anonymous requests was reached (60 per hour).${when}`)
  }
  return res
}

/** Remove everything between two markers. An opening marker with no end is left alone. */
function cutBetween(text: string, open: string, close: string): string {
  let out = ''
  let at = 0
  for (;;) {
    const start = text.indexOf(open, at)
    const end = start < 0 ? -1 : text.indexOf(close, start + open.length)
    if (end < 0) return out + text.slice(at)
    out += text.slice(at, start)
    at = end + close.length
  }
}

/** Longer lines are never badges or links, and would make the checks below slow. */
const MAX_CHECKED_LINE = 2000
const ONLY_A_LINK = /^\s*[-*+]\s*\[[^\]]*\]\(#[^)]*\)\s*$/ // table of contents
const ONLY_BADGES = /^\s*(\[!\[[^\]]*\]\([^)]*\)\]\([^)]*\)\s*)+$/
const ONLY_IMAGES = /^\s*(!\[[^\]]*\]\([^)]*\)\s*)+$/

/**
 * Strip what the AI can't use: diagrams, badges, images and HTML tags.
 * A README is written by strangers, so this works line by line and stays fast whatever it contains.
 * Exported for tests.
 */
export function cleanReadme(md: string): string {
  const text = cutBetween(md.replace(/\r\n?/g, '\n'), '<!--', '-->')
    .replace(/<\/?(img|p|div|picture|source|br|a|h\d|span|sup|sub|details|summary|center)\b[^<>]{0,2000}>/gi, '')
    .replace(/&nbsp;|&#\d{1,7};|&#x[0-9a-f]{1,6};/gi, ' ')
  const kept: string[] = []
  let diagram = '' // the fence that ends the diagram being skipped
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd()
    if (diagram) {
      if (line === diagram) diagram = ''
      continue
    }
    const fence = /^(```|~~~)[ \t]*(mermaid|plantuml|dot)\b/i.exec(line)
    if (fence) {
      diagram = fence[1]
      continue
    }
    if (line.length <= MAX_CHECKED_LINE && (ONLY_A_LINK.test(line) || ONLY_BADGES.test(line) || ONLY_IMAGES.test(line))) continue
    kept.push(/^[ \t•|·]+$/.test(line) ? '' : line)
  }
  return kept.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

/** The install commands the README shows in code blocks and `inline code`, in order. Exported for tests. */
export function findInstallCommands(readme: string): string[] {
  const found: string[] = []
  const add = (text: string): void => {
    const command = text.trim().replace(/^[$>]\s+/, '')
    if (found.length < 12 && command.length <= 500 && !found.includes(command) && parseInstall(command)) found.push(command)
  }
  let inCode = false
  for (const line of readme.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) inCode = !inCode
    else if (inCode) add(line)
    else if (line.length <= MAX_CHECKED_LINE) for (const m of line.matchAll(/`([^`]+)`/g)) add(m[1])
  }
  return found
}

/** The first install command proven to belong to this project; otherwise the first one, marked as not proven. */
async function pickInstall(commands: string[], fullName: string, named: string[]): Promise<InstallCheck | undefined> {
  let first: InstallCheck | undefined
  for (const command of commands.slice(0, 5)) {
    const check = await checkInstall(command, fullName, named)
    if (check?.status === 'verified') return check
    first ??= check ?? undefined
  }
  return first
}

function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max)}\n…(truncated)`
}

function summarizePackageJson(raw: string): string {
  try {
    const pkg = JSON.parse(raw) as Record<string, unknown>
    const pick: Record<string, unknown> = {}
    for (const key of ['name', 'description', 'bin', 'main', 'scripts', 'engines', 'dependencies']) {
      if (pkg[key] !== undefined) pick[key] = pkg[key]
    }
    if (pick['dependencies'] && typeof pick['dependencies'] === 'object') {
      pick['dependencies'] = Object.keys(pick['dependencies'] as object).slice(0, 25)
    }
    return JSON.stringify(pick, null, 1)
  } catch {
    return raw
  }
}

function buildTree(paths: string[]): string {
  // Show shallow paths first: that's where setup files and entry points live.
  const sorted = [...paths].sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b))
  const shown = sorted.slice(0, TREE_LINES)
  const more = paths.length - shown.length
  return shown.join('\n') + (more > 0 ? `\n…and ${more} more files` : '')
}

export async function fetchRepo(input: string): Promise<RepoContext> {
  const { owner, repo } = parseRepoInput(input)

  const metaRes = await get(`${API}/repos/${owner}/${repo}`)
  if (metaRes.status === 404) {
    throw new Error(`Repository ${owner}/${repo} was not found. Check the link. (Private repositories are not supported.)`)
  }
  if (!metaRes.ok) throw new Error(`GitHub answered with status ${metaRes.status}.`)
  const meta = (await readJsonCapped(metaRes, MAX_REPLY)) as {
    full_name: string
    html_url: string
    description: string | null
    language: string | null
    stargazers_count: number
    default_branch: string
    topics?: string[]
    license?: { spdx_id?: string } | null
    archived?: boolean
  }
  const branch = meta.default_branch

  // README and file tree in parallel.
  const [readmeRes, treeRes] = await Promise.all([
    get(`${API}/repos/${meta.full_name}/readme`, 'application/vnd.github.raw'),
    get(`${API}/repos/${meta.full_name}/git/trees/${encodeURIComponent(branch)}?recursive=1`)
  ])
  const readme = readmeRes.ok ? cleanReadme(await readTextCapped(readmeRes, 300_000)) : ''
  // A very large repository's file list may pass the size limit: then go on without it.
  const tree = treeRes.ok
    ? (((await readJsonCapped(treeRes, MAX_REPLY * 4).catch(() => null)) as { tree?: { path: string; type: string }[] } | null)?.tree ?? [])
    : []
  // Skip hidden folders (.github, .vscode, ...): CI and editor files don't help a beginner set the project up.
  const filePaths = tree.filter((t) => t.type === 'blob' && !/(^|\/)\.[^/]+\//.test(t.path)).map((t) => t.path)

  // Pick setup files from the top two directory levels.
  const candidates: { path: string; rank: number }[] = []
  for (const path of filePaths) {
    if (path.split('/').length > 2) continue
    const name = path.split('/').pop() ?? ''
    const rank = KEY_FILES.findIndex((re) => re.test(name))
    if (rank >= 0) candidates.push({ path, rank: rank + (path.includes('/') ? 50 : 0) })
  }
  candidates.sort((a, b) => a.rank - b.rank)

  const fileSections: string[] = []
  const readFiles: string[] = []
  let used = 0
  for (const { path } of candidates.slice(0, 5)) {
    if (used >= FILES_BUDGET) break
    const res = await get(`${RAW}/${meta.full_name}/${encodeURIComponent(branch)}/${path.split('/').map(encodeURIComponent).join('/')}`)
    if (!res.ok) continue
    let body = await readTextCapped(res, 200_000)
    if (/package\.json$/i.test(path)) body = summarizePackageJson(body)
    body = clip(body.trim(), Math.min(PER_FILE_BUDGET, FILES_BUDGET - used))
    used += body.length
    readFiles.push(path)
    fileSections.push(`--- FILE: ${path} ---\n${body}`)
  }

  const commands = findInstallCommands(readme)
  const packages = packagesNamed(commands)
  const installCheck = await pickInstall(commands, meta.full_name, packages)
  const installHint = installCheck?.status === 'verified' ? installCheck.command : null
  const folder = meta.full_name.split('/')[1]
  const info = [
    `Repository: ${meta.full_name} (${meta.html_url})`,
    installHint ? `Install command (checked: it really belongs to this project): ${installHint}` : '',
    `If cloned with git, the project folder is: ${folder}`,
    meta.description ? `Description: ${meta.description}` : '',
    `Main language: ${meta.language ?? 'unknown'} | Stars: ${meta.stargazers_count} | License: ${meta.license?.spdx_id ?? 'none listed'} | Default branch: ${branch}${meta.archived ? ' | ARCHIVED (no longer maintained)' : ''}`,
    meta.topics?.length ? `Topics: ${meta.topics.join(', ')}` : '',
    `Clone with: git clone ${meta.html_url}.git`
  ]
    .filter(Boolean)
    .join('\n')

  const context = [
    info,
    // README first: it says what the project is and how it works.
    readme ? `--- README ---\n${clip(readme, README_BUDGET)}` : '--- README ---\n(no README found)',
    ...fileSections,
    filePaths.length ? `--- FILE TREE (partial) ---\n${buildTree(filePaths)}` : ''
  ]
    .filter(Boolean)
    .join('\n\n')

  return {
    fullName: meta.full_name,
    url: meta.html_url,
    description: meta.description ?? '',
    language: meta.language,
    stars: meta.stargazers_count,
    defaultBranch: branch,
    files: readme ? ['README', ...readFiles] : readFiles,
    installHint: installHint ?? undefined,
    installCheck,
    packages,
    context,
    format: REPO_FORMAT,
    fetchedAt: Date.now()
  }
}
