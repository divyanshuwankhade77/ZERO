import { providerName, SERVICES } from '@shared/providers'
import { AnimatePresence, m } from 'motion/react'
import { useEffect, useState } from 'react'
import type { Conversation, PublicSettings, RepoContext, ThemeChoice } from '@shared/types'
import logo from '../assets/logo.png'
import { relativeDay } from '../lib/util'
import { EASE, SPRING } from './motion'
import { ChatIcon, CloseIcon, GithubIcon, MoonIcon, PlusIcon, SettingsIcon, SunIcon, TrashIcon } from './icons'

interface Props {
  conversations: Conversation[]
  activeId: string | null
  streamingId: string | null
  settings: PublicSettings | null
  onSelect: (id: string) => void
  onNew: () => void
  onDelete: (id: string) => void
  onOpenSettings: () => void
  onPickTheme: (theme: ThemeChoice) => void
  savedRepos: RepoContext[]
  activeRepoName: string | null
  onOpenRepo: (repo: RepoContext) => void
  onRemoveRepo: (fullName: string) => void
  onAddRepo: () => void
}

function SavedRepos(props: Props) {
  const [open, setOpen] = useState(true)
  const { savedRepos, activeRepoName } = props
  return (
    <div className="border-t border-ink-700 px-2 py-2">
      <div className="flex items-center justify-between px-3 py-1">
        <button
          type="button"
          onClick={() => setOpen(!open)}
          className="text-[11px] font-medium uppercase tracking-wider text-fog-400/80 hover:text-fog-200"
          title="Repos saved here are used automatically when you mention them by name"
        >
          <span className={`inline-block transition-transform duration-300 ${open ? 'rotate-90' : ''}`}>▸</span> Saved repos ({savedRepos.length})
        </button>
        <button
          type="button"
          onClick={props.onAddRepo}
          className="rounded-md p-1 text-fog-400 transition hover:bg-ink-700 hover:text-head"
          title="Save a GitHub repo"
        >
          <PlusIcon width={14} height={14} />
        </button>
      </div>
      <AnimatePresence initial={false}>
      {open && (
        <m.ul
          className="max-h-44 space-y-0.5 overflow-y-auto"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.3, ease: EASE }}
        >
          {savedRepos.length === 0 && (
            <li className="px-3 py-1.5 text-[11.5px] leading-snug text-fog-400">
              Save a GitHub project with + and Zero will use it whenever you mention it.
            </li>
          )}
          {savedRepos.map((repo) => {
            const [owner, name] = repo.fullName.split('/')
            const active = repo.fullName === activeRepoName
            return (
              <li key={repo.fullName} className="animate-fade-in">
                <div
                  className={`group flex items-center rounded-lg transition ${
                    active ? 'bg-accent/10 text-accent-soft' : 'text-fog-200 hover:bg-ink-800'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => props.onOpenRepo(repo)}
                    className="flex min-w-0 flex-1 items-center gap-2 px-3 py-1.5 text-left text-[13px]"
                    title={`${repo.fullName}${repo.description ? `: ${repo.description}` : ''}\nClick to start a chat about it.`}
                  >
                    <GithubIcon width={14} height={14} className="shrink-0 text-fog-400" />
                    <span className="truncate">
                      {name}
                      <span className="text-fog-400"> · {owner}</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => props.onRemoveRepo(repo.fullName)}
                    className="mr-1.5 rounded-md p-1 text-fog-400 opacity-0 transition hover:bg-ink-600 hover:text-red-700 focus:opacity-100 group-hover:opacity-100"
                    title="Remove from saved repos"
                  >
                    <CloseIcon width={13} height={13} />
                  </button>
                </div>
              </li>
            )
          })}
        </m.ul>
      )}
      </AnimatePresence>
    </div>
  )
}

/** One click between light and dark. "Same as system" is in Settings. */
function ThemeButton({ onPick }: { onPick: (theme: ThemeChoice) => void }) {
  const [dark, setDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches)
  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (): void => setDark(query.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])
  const title = dark ? 'Switch to light mode' : 'Switch to dark mode'
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={() => onPick(dark ? 'light' : 'dark')}
      className="shrink-0 rounded-lg p-2 text-fog-300 transition hover:bg-ink-800 hover:text-head active:scale-90"
    >
      {dark ? <SunIcon width={17} height={17} /> : <MoonIcon width={17} height={17} />}
    </button>
  )
}

const GROUP_ORDER = ['Today', 'Yesterday', 'Previous 7 days', 'Older']

export default function Sidebar(props: Props) {
  const { conversations, activeId, streamingId, settings } = props

  const groups = new Map<string, Conversation[]>()
  for (const c of conversations) {
    const key = relativeDay(c.updatedAt)
    groups.set(key, [...(groups.get(key) ?? []), c])
  }

  const modelName = settings ? settings.modelName || 'No model selected' : '…'
  const online = settings && settings.provider !== 'ollama' && !SERVICES[settings.provider].offline

  return (
    <aside className="flex h-full w-[264px] shrink-0 flex-col border-r border-ink-700 bg-ink-950">
      <div className="flex items-center gap-2.5 px-4 pb-3 pt-4">
        <img src={logo} alt="" className="h-8 w-8 rounded-lg" />
        <div className="leading-tight">
          <div className="font-display text-[17px] font-semibold text-head">Zero</div>
          <div className="text-[11px] text-fog-400">Your desktop mentor</div>
        </div>
      </div>

      <div className="px-3 pb-2">
        <button
          type="button"
          onClick={props.onNew}
          className="group flex w-full items-center gap-2 rounded-lg border border-ink-600 bg-ink-800 px-3 py-2 text-sm font-medium text-fog-100 transition duration-200 hover:border-accent/50 hover:bg-ink-700 hover:shadow-lg hover:shadow-accent/10 active:scale-[0.98]"
        >
          <PlusIcon width={16} height={16} className="transition-transform duration-300 group-hover:rotate-90" />
          New chat
        </button>
      </div>

      <m.nav layoutScroll className="flex-1 overflow-y-auto px-2 pb-2">
        {conversations.length === 0 && (
          <p className="px-3 py-6 text-center text-xs text-fog-400">Your conversations are saved on this computer and will appear here.</p>
        )}
        {GROUP_ORDER.filter((g) => groups.has(g)).map((group) => (
          <div key={group} className="mt-3">
            <div className="px-3 pb-1 text-[11px] font-medium uppercase tracking-wider text-fog-400/80">{group}</div>
            <ul className="space-y-0.5">
              <AnimatePresence initial={false}>
              {groups.get(group)!.map((c) => {
                const active = c.id === activeId
                return (
                  <m.li
                    key={c.id}
                    className="overflow-hidden"
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0, x: -24 }}
                    transition={{ duration: 0.28, ease: EASE }}
                  >
                    <div
                      className={`group relative isolate flex items-center rounded-lg transition-colors ${
                        active ? 'text-head' : 'text-fog-200 hover:bg-ink-800'
                      }`}
                    >
                      {active && (
                        // One shared highlight that glides from chat to chat.
                        <m.span
                          layoutId="active-chat"
                          layoutDependency={activeId}
                          className="absolute inset-0 -z-10 rounded-lg border-l-2 border-accent bg-gradient-to-r from-accent/20 to-ink-700"
                          transition={SPRING}
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => props.onSelect(c.id)}
                        className="flex min-w-0 flex-1 items-center gap-2 px-3 py-2 text-left text-[13.5px]"
                        title={c.title}
                      >
                        <ChatIcon width={15} height={15} className="shrink-0 text-fog-400" />
                        <span className="truncate">{c.title}</span>
                        {c.id === streamingId && (
                          <span className="ml-auto h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-accent-soft" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => props.onDelete(c.id)}
                        className="mr-1.5 rounded-md p-1.5 text-fog-400 opacity-0 transition hover:bg-ink-600 hover:text-red-700 focus:opacity-100 group-hover:opacity-100"
                        title="Delete conversation"
                      >
                        <TrashIcon width={15} height={15} />
                      </button>
                    </div>
                  </m.li>
                )
              })}
              </AnimatePresence>
            </ul>
          </div>
        ))}
      </m.nav>

      <SavedRepos {...props} />

      <div className="border-t border-ink-700 p-3">
        <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={props.onOpenSettings}
          className="group flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-3 py-2 text-left transition hover:bg-ink-800"
        >
          <SettingsIcon width={17} height={17} className="shrink-0 text-fog-300 transition-transform duration-500 group-hover:rotate-90" />
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] text-fog-100">Settings</span>
            <span className="block truncate text-[11px] text-fog-400">
              {settings ? `${providerName(settings.provider)} (${online ? 'online' : 'offline'}) · ` : ''}{modelName}
            </span>
          </span>
        </button>
        <ThemeButton onPick={props.onPickTheme} />
        </div>
      </div>
    </aside>
  )
}
