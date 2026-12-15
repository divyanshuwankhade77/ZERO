import type { RepoContext } from '@shared/types'

// Decides which saved repository (if any) a message is about, by the names people actually use:
// the repo name ("sherlock", "subfinder"), "owner/repo", or the installed package name
// ("sherlock-project"). Runs instantly on this computer; no AI call needed.

// Names too common to mean a specific project on their own.
const GENERIC = new Set([
  'app', 'api', 'cli', 'tool', 'tools', 'test', 'tests', 'core', 'web', 'site', 'docs', 'server', 'client',
  'bot', 'lib', 'src', 'main', 'project', 'demo', 'config', 'scripts', 'utils', 'agent', 'ai', 'linux',
  'windows', 'python', 'install', 'setup', 'network', 'security', 'scanner', 'dotfiles', 'awesome'
])

export function repoAliases(repo: RepoContext): string[] {
  const aliases = new Set<string>()
  const [, name = ''] = repo.fullName.toLowerCase().split('/')
  aliases.add(repo.fullName.toLowerCase())
  const add = (value: string | undefined): void => {
    const v = value?.trim().toLowerCase()
    if (v && v.length >= 3 && !GENERIC.has(v)) aliases.add(v)
  }
  add(name)
  if (/[-_.]/.test(name)) add(name.replace(/[-_.]+/g, ' ')) // "social-analyzer" -> "social analyzer"
  // Package name from the README's install command:
  //   "pipx install sherlock-project" -> sherlock-project
  //   "go install github.com/projectdiscovery/subfinder/v2/cmd/subfinder@latest" -> subfinder
  const pkg = repo.installHint?.split(/\s+/).pop()?.replace(/@.*$/, '').split('/').pop()
  add(pkg)
  return [...aliases]
}

function escape(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** The saved repo the text mentions by name; the longest (most specific) match wins. */
export function matchRepo(text: string, repos: RepoContext[]): RepoContext | null {
  const lower = text.toLowerCase()
  let best: { repo: RepoContext; score: number } | null = null
  for (const repo of repos) {
    for (const alias of repoAliases(repo)) {
      const re = new RegExp(`(^|[^a-z0-9])${escape(alias)}([^a-z0-9]|$)`, 'i')
      if (re.test(lower) && (!best || alias.length > best.score)) best = { repo, score: alias.length }
    }
  }
  return best?.repo ?? null
}
