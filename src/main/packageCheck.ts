import { readJsonCapped } from './net'
import type { InstallCheck } from '@shared/types'

// Checks that an install command really installs the GitHub project it claims to.
// Anyone can publish a package under a name that looks right, and small AI models sometimes invent
// package names, so Zero looks the package up in the public registry (PyPI, npm, crates.io...)
// and compares the project link published there with the GitHub repository.
//
// "verified" needs BOTH directions: the project's own page names the package, and the package
// links back to the project. It proves who the package belongs to, not that the code is harmless.

export interface Install {
  registry: string
  /** Package names. Empty when the command can't be understood well enough to check. */
  packages: string[]
  /** The command names the GitHub repository itself (go install github.com/owner/repo, pip install git+https...). */
  githubRepo?: string
  /** Why the command can't be checked. */
  unclear?: string
}

const REPO_LINK = /github\.com[/:]([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)/gi
/** Flags followed by a value, so the value isn't mistaken for a package. */
const VALUE_FLAGS = /^(-c|--constraint|-t|--target|--python|-p|--version|--features|--branch|--tag|--rev|--platform|--name|--with)$/
const DOCKER_VALUE_FLAGS = /^(-v|--volume|-e|--env|-w|--workdir|-u|--user|--network|--entrypoint)$/
/** Flags that fetch packages from somewhere other than the official registry. */
const OTHER_SOURCE = /^(-i|--index-url|--extra-index-url|-f|--find-links|--registry|--index|--source|-s)(=|$)/

/** Understand one install command. Returns null when the line isn't an install command. */
export function parseInstall(command: string): Install | null {
  const line = command
    .trim()
    .replace(/^[$>#]\s+/, '')
    .replace(/^sudo\s+(-\S+\s+)*/, '')
  const m =
    /^(?:(uv\s+pip|uv\s+tool|pipx|pip3?|python3?\s+-m\s+pip|py\s+-m\s+pip)\s+install|(uvx)|(npm)\s+(?:install|i|add)|(yarn|pnpm|bun)\s+(?:global\s+)?add|(npx)|(go)\s+install|(cargo)\s+install|(gem)\s+install|(brew)\s+install|(docker)\s+(?:pull|run)|(apt|apt-get|dnf|yum|pacman|snap|winget|choco|scoop)\s+(?:install|-S))(?:\s+(.*))?$/i.exec(
      line
    )
  if (!m) return null
  const [, py, uvx, npm, yarn, npx, go, cargo, gem, brew, docker, system, restRaw = ''] = m
  const registry = py || uvx ? 'pypi' : npm || yarn || npx ? 'npm' : go ? 'go' : cargo ? 'cargo' : gem ? 'gem' : brew ? 'brew' : docker ? 'docker' : `system:${system}`
  const rest = restRaw.replace(/\s+#.*$/, '').trim()

  if (/[|;&`]|\$\(|\$\{?\w/.test(rest)) return { registry, packages: [], unclear: 'the command does more than one thing' }

  const args = rest.split(/\s+/).filter(Boolean).map((a) => a.replace(/^(['"])(.*)\1$/, '$2'))
  const packages: string[] = []
  let githubRepo: string | undefined
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (OTHER_SOURCE.test(a) && !(registry === 'cargo' && a === '-f')) return { registry, packages: [], unclear: 'it downloads from a different source' }
    if (/^(-r|--requirement|--editable)$/.test(a) || (registry === 'pypi' && a === '-e') || /^\.{0,2}(\/|\\|$)/.test(a) || /^\.(\[|$)/.test(a)) return null // local files: nothing to look up
    if (a.startsWith('-')) {
      if (VALUE_FLAGS.test(a) || (registry === 'docker' && DOCKER_VALUE_FLAGS.test(a))) i++
      continue
    }
    const link = [...a.matchAll(REPO_LINK)][0]
    const short = /^github:([\w.-]+\/[\w.-]+)/i.exec(a)
    if (link || short) {
      githubRepo = short ? short[1] : `${link![1]}/${link![2]}`
      githubRepo = githubRepo.replace(/\.git$/i, '').replace(/@.*$/, '')
      continue
    }
    if (/:\/\//.test(a)) return { registry, packages: [], unclear: 'it downloads from a web address' }
    packages.push(cleanName(registry, a))
    if (registry === 'docker' || uvx || npx) break // what follows are arguments for the program itself
  }
  if (packages.length === 0 && !githubRepo) return null // "npm install" in a folder
  return { registry, packages, githubRepo }
}

/** Drop versions and extras: "mitsu[all]>=1.2" -> "mitsu", "@scope/pkg@1.0" -> "@scope/pkg". */
function cleanName(registry: string, arg: string): string {
  if (registry === 'pypi') return arg.replace(/\[.*$/, '').replace(/[=<>!~@;].*$/, '')
  if (registry === 'npm' || registry === 'cargo') return arg.replace(/(.)@.*$/, '$1')
  return arg
}

type Lookup = { found: false } | { found: true; links: string[] }

async function getJson(url: string): Promise<{ status: number; body: unknown }> {
  const res = await fetch(url, { headers: { 'User-Agent': 'Zero-Desktop', Accept: 'application/json' }, signal: AbortSignal.timeout(10000) })
  if (res.status === 404) return { status: 404, body: null }
  if (!res.ok) throw new Error(`status ${res.status}`)
  return { status: res.status, body: await readJsonCapped(res, 3_000_000) }
}

const NAME: Record<string, string> = { pypi: 'PyPI', npm: 'npm', cargo: 'crates.io', gem: 'RubyGems', brew: 'Homebrew' }

/** Find the package and the GitHub links its publisher put on it. */
async function lookup(registry: string, pkg: string): Promise<Lookup> {
  const e = encodeURIComponent(pkg)
  /* eslint-disable @typescript-eslint/no-explicit-any */
  let text: unknown[]
  if (registry === 'pypi') {
    const r = await getJson(`https://pypi.org/pypi/${e}/json`)
    if (r.status === 404) return { found: false }
    const info = (r.body as any).info
    text = [info.home_page, info.download_url, ...Object.values(info.project_urls ?? {})]
  } else if (registry === 'npm') {
    const r = await getJson(`https://registry.npmjs.org/${pkg.startsWith('@') ? pkg.replace('/', '%2f') : e}/latest`)
    if (r.status === 404) return { found: false }
    const b = r.body as any
    // npm's repository field may be the short form "owner/repo" or "github:owner/repo".
    const repo = typeof b.repository === 'string' ? b.repository : b.repository?.url
    text = [/^(github:)?[\w.-]+\/[\w.-]+$/.test(repo ?? '') ? `github.com/${repo.replace(/^github:/, '')}` : repo, b.homepage, b.bugs?.url]
  } else if (registry === 'cargo') {
    const r = await getJson(`https://crates.io/api/v1/crates/${e}`)
    if (r.status === 404) return { found: false }
    const c = (r.body as any).crate
    text = [c.repository, c.homepage]
  } else if (registry === 'gem') {
    const r = await getJson(`https://rubygems.org/api/v1/gems/${e}.json`)
    if (r.status === 404) return { found: false }
    const g = r.body as any
    text = [g.source_code_uri, g.homepage_uri, g.bug_tracker_uri]
  } else {
    const r = await getJson(`https://formulae.brew.sh/api/formula/${e}.json`)
    if (r.status === 404) return { found: false }
    const f = r.body as any
    text = [f.homepage, f.urls?.stable?.url, f.urls?.head?.url]
  }
  /* eslint-enable @typescript-eslint/no-explicit-any */
  return { found: true, links: githubLinks(text.filter(Boolean).join('\n')) }
}

function githubLinks(text: string): string[] {
  return [...new Set([...text.matchAll(REPO_LINK)].filter((m) => m[1].toLowerCase() !== 'sponsors').map((m) => `${m[1]}/${m[2].replace(/\.git$/i, '')}`.toLowerCase()))]
}

/** A renamed repository keeps its old links working: ask GitHub what the old name points to now. */
async function currentName(fullName: string): Promise<string> {
  try {
    const r = await getJson(`https://api.github.com/repos/${fullName}`)
    return ((r.body as { full_name?: string } | null)?.full_name ?? fullName).toLowerCase()
  } catch {
    return fullName
  }
}

/** Every package name in the project's own install commands. */
export function packagesNamed(commands: string[]): string[] {
  return [...new Set(commands.flatMap((c) => parseInstall(c)?.packages ?? []).map(normalize))]
}

// PyPI treats "My_Pkg", "my.pkg" and "my-pkg" as the same name.
const normalize = (name: string): string => name.toLowerCase().replace(/[._]+/g, '-')

/** Could this name be mistaken for the project's own? ("sherlock" for sherlock-project/sherlock) */
function looksLike(pkg: string, repo: string): boolean {
  const simple = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '')
  const a = simple(pkg.split('/').pop() ?? pkg)
  const b = simple(repo.split('/')[1] ?? repo)
  return a.length > 2 && b.length > 2 && (a.includes(b) || b.includes(a))
}

/**
 * Check one command against a repository. `named` lists the packages the project's own page tells people to install.
 * Without a repository it can only tell whether the package exists.
 */
export async function checkInstall(command: string, fullName?: string, named: string[] = []): Promise<InstallCheck | null> {
  const install = parseInstall(command)
  if (!install) return null
  const repo = fullName?.toLowerCase()
  const result = (status: InstallCheck['status'], detail: string): InstallCheck => ({ command: command.trim(), status, detail })
  const { registry, packages, githubRepo, unclear } = install

  if (unclear) return repo ? result('unknown', `Zero couldn't check this command, because ${unclear}.`) : null
  if (githubRepo && packages.length === 0) {
    if (!repo) return null
    const same = githubRepo.toLowerCase() === repo || (await currentName(githubRepo.toLowerCase())) === repo
    return same ? result('verified', `It installs straight from ${fullName} on GitHub.`) : result('mismatch', `It installs a different project: ${githubRepo}.`)
  }
  if (githubRepo) return repo ? result('unknown', 'It installs several things at once, so Zero couldn\'t check them all.') : null
  // Tools like docker images, python3 or git from the system store are only worth a note if they pose as the project.
  const posing = repo ? packages.some((p) => looksLike(p, repo)) : false
  if (registry === 'docker') {
    if (!repo || !posing) return null
    const image = packages[0].toLowerCase()
    return image.startsWith(`ghcr.io/${repo.split('/')[0]}/`)
      ? result('verified', `The image is published by ${fullName!.split('/')[0]} on GitHub.`)
      : result('unknown', "Zero can't check who published this Docker image.")
  }
  if (registry.startsWith('system:')) {
    return posing ? result('unknown', `It comes from your system's own app store (${registry.slice(7)}), so Zero can't compare it with this project.`) : null
  }
  if (!NAME[registry]) return repo ? result('unknown', "Zero can't check this kind of package.") : null

  try {
    const where = NAME[registry]
    const unsure: string[] = []
    for (const pkg of packages.slice(0, 5)) {
      const found = await lookup(registry, pkg)
      if (!found.found) return result('missing', `There is no package called "${pkg}" on ${where}. Someone could create a harmful one with that name.`)
      if (!repo) continue
      let matches = found.links.includes(repo)
      if (!matches) {
        for (const link of found.links.slice(0, 3)) if ((await currentName(link)) === repo) matches = true
      }
      if (!matches && found.links.length > 0) {
        return looksLike(pkg, repo)
          ? result('mismatch', `"${pkg}" on ${where} belongs to a different project: ${found.links[0]}.`)
          : result('other', `"${pkg}" is not part of ${fullName}. It comes from ${found.links[0]}. That is fine if it's a helper tool.`)
      }
      if (!matches) unsure.push(`"${pkg}" on ${where} doesn't say which project it belongs to.`)
      else if (!named.includes(normalize(pkg))) unsure.push(`"${pkg}" says it belongs to this project, but the project's page doesn't mention it.`)
    }
    if (!repo) return null
    if (packages.length > 5) unsure.push('It installs many packages at once.')
    return unsure.length ? result('unknown', unsure[0]) : result('verified', `"${packages.join('", "')}" on ${where} belongs to ${fullName}.`)
  } catch {
    return repo ? result('unknown', "Zero couldn't reach the package site to check it.") : null
  }
}
