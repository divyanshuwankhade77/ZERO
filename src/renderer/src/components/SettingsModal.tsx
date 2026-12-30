import { useEffect, useRef, useState } from 'react'
import { providerName, SERVICE_IDS, SERVICES, type ProviderId, type ServiceId } from '@shared/providers'
import type { AppInfo, PublicSettings, ServiceUpdate, TestResult, ThemeChoice } from '@shared/types'
import { MINI_SHORTCUT_LABEL, RELEASES_URL, REPO_URL } from '@shared/app'
import { ArchiveIcon, ChipIcon, CloseIcon, InfoIcon, KeyboardIcon, MailIcon, RefreshIcon, ShieldIcon, SunIcon } from './icons'
import logo from '../assets/logo.png'
import { ModalShell } from './motion'

interface Props {
  settings: PublicSettings
  onClose: () => void
  onSaved: (settings: PublicSettings) => void
}

const inputClass =
  'w-full rounded-lg border border-ink-600 bg-ink-900 px-3 py-2 text-sm text-fog-100 placeholder:text-fog-400 focus:border-accent/60 focus:outline-none'

const OFFLINE: ProviderId[] = ['ollama', ...SERVICE_IDS.filter((id) => SERVICES[id].offline)]
const ONLINE: ProviderId[] = SERVICE_IDS.filter((id) => !SERVICES[id].offline)
const isOffline = (id: ProviderId): boolean => OFFLINE.includes(id)

type Tab = 'ai' | 'appearance' | 'mini' | 'chats' | 'privacy' | 'support' | 'about'

const TABS: { id: Tab; label: string; about: string; Icon: typeof ChipIcon }[] = [
  { id: 'ai', label: 'AI model', about: 'Choose the AI that answers you: offline on this computer, or online.', Icon: ChipIcon },
  { id: 'appearance', label: 'Appearance', about: 'Light or dark. It changes right away.', Icon: SunIcon },
  { id: 'mini', label: 'Mini chat', about: 'The small chat that floats above your other apps.', Icon: KeyboardIcon },
  { id: 'chats', label: 'Your chats', about: 'Keep a copy of your chats, or delete them.', Icon: ArchiveIcon },
  { id: 'privacy', label: 'Privacy', about: 'What Zero keeps, and where your messages go.', Icon: ShieldIcon },
  { id: 'support', label: 'Help & support', about: 'Found a problem or have a question? Write to us.', Icon: MailIcon },
  { id: 'about', label: 'About Zero', about: 'Version, license and updates.', Icon: InfoIcon }
]

const THEMES: { value: ThemeChoice; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'Same as system' }
]

interface Draft {
  baseUrl: string
  model: string
  key: string
}
interface ModelList {
  loading: boolean
  models: string[]
  error: string | null
}

const errorText = (err: unknown): string =>
  err instanceof Error ? err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(err)

export default function SettingsModal({ settings, onClose, onSaved }: Props) {
  const [provider, setProvider] = useState<ProviderId>(settings.provider)
  const [ollamaUrl, setOllamaUrl] = useState(settings.ollamaUrl)
  const [ollamaModel, setOllamaModel] = useState(settings.ollamaModel)
  // Every service keeps what was typed, so switching between them loses nothing.
  const [drafts, setDrafts] = useState(
    () =>
      Object.fromEntries(
        SERVICE_IDS.map((id) => [id, { baseUrl: settings.services[id].baseUrl, model: settings.services[id].model, key: '' }])
      ) as Record<ServiceId, Draft>
  )
  const [lists, setLists] = useState<Partial<Record<ProviderId, ModelList>>>({})
  const [status, setStatus] = useState<TestResult | null>(null)
  const [busy, setBusy] = useState(false)
  const requests = useRef<Partial<Record<ProviderId, number>>>({})
  const [tab, setTab] = useState<Tab>('ai')
  const [info, setInfo] = useState<AppInfo | null>(null)
  /** How many chats "Delete all" would remove, while it asks to be sure. Null: not asking. */
  const [confirmClear, setConfirmClear] = useState<number | null>(null)
  const [chatNote, setChatNote] = useState('')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    void window.zero.getAppInfo().then(setInfo)
  }, [])

  const service = provider === 'ollama' ? null : provider
  const draft = service ? drafts[service] : null
  const list = lists[provider]
  const keySource = service ? settings.services[service].keySource : 'none'

  const edit = (id: ServiceId, change: Partial<Draft>): void => setDrafts((all) => ({ ...all, [id]: { ...all[id], ...change } }))

  const loadModels = async (id: ProviderId): Promise<void> => {
    // Only the newest request for a service counts: an older, slower reply must not replace it.
    const ticket = (requests.current[id] ?? 0) + 1
    requests.current[id] = ticket
    const finish = (models: string[], error: string | null): boolean => {
      if (requests.current[id] !== ticket) return false
      setLists((all) => ({ ...all, [id]: { loading: false, models, error } }))
      return true
    }
    setLists((all) => ({ ...all, [id]: { loading: true, models: all[id]?.models ?? [], error: null } }))
    try {
      if (id === 'ollama') {
        const models = await window.zero.listOllamaModels(ollamaUrl)
        if (!finish(models, models.length === 0 ? 'Ollama is running but no models are installed. Run: ollama pull llama3.1' : null)) return
        // "llama3.2" and "llama3.2:latest" are the same model: select the installed entry.
        const norm = (n: string): string => (n.includes(':') ? n : `${n}:latest`).toLowerCase()
        const match = models.find((m) => norm(m) === norm(ollamaModel))
        if (match) setOllamaModel(match)
        else if (models.length > 0) setOllamaModel(models[0])
      } else {
        const d = drafts[id]
        const models = await window.zero.listServiceModels(id, { baseUrl: d.baseUrl, apiKey: d.key.trim() })
        if (!finish(models, models.length === 0 ? `${providerName(id)} has no chat model ready.` : null)) return
        // Nothing chosen yet: take the first, which is the one Zero recommends. "Other" may cost money, so there the user picks.
        if (models.length > 0 && id !== 'custom') setDrafts((all) => (all[id].model ? all : { ...all, [id]: { ...all[id], model: models[0] } }))
      }
    } catch (err) {
      finish([], id === 'ollama' ? `Can't reach Ollama at ${ollamaUrl}. Install it from ollama.com and make sure it's running.` : errorText(err))
    }
  }

  const canList = (id: ProviderId): boolean =>
    isOffline(id) || id === 'openrouter' || settings.services[id as ServiceId].keySource !== 'none' || drafts[id as ServiceId].key.trim() !== ''

  useEffect(() => {
    setStatus(null)
    if (!lists[provider] && canList(provider)) void loadModels(provider)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [provider])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const save = async (andTest: boolean): Promise<void> => {
    setBusy(true)
    setStatus(null)
    try {
      const services: Partial<Record<ServiceId, ServiceUpdate>> = {}
      for (const id of SERVICE_IDS) {
        const d = drafts[id]
        const saved = settings.services[id]
        // Save the chosen service, and any other one that got a new key.
        if (id !== provider && !d.key.trim()) continue
        services[id] = {
          ...(d.baseUrl !== saved.baseUrl ? { baseUrl: d.baseUrl } : {}),
          model: d.model,
          ...(d.key.trim() ? { apiKey: d.key.trim() } : {})
        }
      }
      const updated = await window.zero.updateSettings({ provider, ...(provider === 'ollama' ? { ollamaUrl, ollamaModel } : {}), services })
      setDrafts((all) =>
        Object.fromEntries(
          SERVICE_IDS.map((id) => [id, services[id] ? { ...all[id], baseUrl: updated.services[id].baseUrl, key: '' } : all[id]])
        ) as Record<ServiceId, Draft>
      )
      onSaved(updated)
      if (andTest) setStatus(await window.zero.testConnection())
      else onClose()
    } catch (err) {
      setStatus({ ok: false, message: errorText(err) })
    } finally {
      setBusy(false)
    }
  }

  // Applies right away, so the user sees what they pick.
  const pickTheme = async (theme: ThemeChoice): Promise<void> => onSaved(await window.zero.updateSettings({ theme }))

  const removeKey = async (id: ServiceId): Promise<void> => {
    onSaved(await window.zero.updateSettings({ services: { [id]: { apiKey: null } } }))
    setLists((all) => ({ ...all, [id]: undefined }))
  }

  const toggleShortcut = async (): Promise<void> => {
    onSaved(await window.zero.updateSettings({ miniShortcut: !settings.miniShortcut }))
    setInfo(await window.zero.getAppInfo())
  }

  const toggleOnStart = async (): Promise<void> => onSaved(await window.zero.updateSettings({ miniOnStart: !settings.miniOnStart }))

  const exportChats = async (): Promise<void> => {
    setChatNote('')
    try {
      const result = await window.zero.exportChats()
      if (result.saved) setChatNote(`Saved ${result.count} ${result.count === 1 ? 'chat' : 'chats'} to ${result.path}`)
    } catch (err) {
      setChatNote(`Could not save the file: ${errorText(err)}`)
    }
  }

  const askClear = async (): Promise<void> => {
    setChatNote('')
    const count = (await window.zero.listConversations()).length
    if (count === 0) setChatNote('There are no saved chats.')
    else setConfirmClear(count)
  }

  const clearChats = async (): Promise<void> => {
    await window.zero.clearChats()
    setConfirmClear(null)
    setChatNote('All chats were deleted.')
  }

  const copyEmail = async (): Promise<void> => {
    if (!info?.supportEmail) return
    await window.zero.copyText(info.supportEmail)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1500)
  }

  const model = draft ? draft.model : ollamaModel
  const setModel = (value: string): void => (service ? edit(service, { model: value }) : setOllamaModel(value))
  const models = list?.models ?? []

  const tabInfo = TABS.find((t) => t.id === tab) ?? TABS[0]
  const btn = 'rounded-lg border border-ink-600 px-3 py-1.5 text-[13px] text-fog-100 transition hover:bg-ink-700'

  return (
    <ModalShell label="Settings" className="flex h-[min(640px,100%)] !max-w-3xl flex-col overflow-hidden" onClose={onClose}>
      <div className="flex items-center justify-between border-b border-ink-700 px-5 py-4">
        <h2 className="font-display text-lg font-semibold text-head">Settings</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="rounded-md p-1 text-fog-400 hover:bg-ink-700 hover:text-head">
          <CloseIcon />
        </button>
      </div>

      <div className="flex min-h-0 flex-1">
        <nav aria-label="Settings sections" className="w-48 shrink-0 space-y-0.5 overflow-y-auto border-r border-ink-700 p-2.5">
          {TABS.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              aria-current={tab === id ? 'page' : undefined}
              onClick={() => setTab(id)}
              className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] transition ${
                tab === id ? 'bg-accent/10 font-medium text-head' : 'text-fog-300 hover:bg-ink-700 hover:text-head'
              }`}
            >
              <Icon width={16} height={16} className={tab === id ? 'text-accent' : ''} />
              {label}
            </button>
          ))}
        </nav>

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
            <div>
              <h3 className="font-display text-base font-semibold text-head">{tabInfo.label}</h3>
              <p className="text-xs text-fog-400">{tabInfo.about}</p>
            </div>

            {tab === 'ai' && (
              <>
                {(
                  [
                    { title: 'Offline', note: 'free, private, runs on this computer', ids: OFFLINE },
                    { title: 'Online', note: 'fast, needs internet and a key', ids: ONLINE }
                  ] as const
                ).map((group) => (
                  <div key={group.title}>
                    <div className="mb-2 text-sm font-medium text-fog-100">
                      {group.title} <span className="text-xs font-normal text-fog-400">· {group.note}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {group.ids.map((id) => (
                        <button
                          key={id}
                          type="button"
                          aria-pressed={provider === id}
                          onClick={() => setProvider(id)}
                          className={`rounded-xl border px-3.5 py-2 text-left transition ${
                            provider === id ? 'border-accent/70 bg-accent/10' : 'border-ink-600 bg-ink-900 hover:border-ink-500'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-sm font-medium text-fog-100">
                            {providerName(id)}
                            {id !== 'ollama' && settings.services[id].keySource !== 'none' && (
                              <span className="shrink-0 text-[11px] font-normal text-emerald-700">Key saved</span>
                            )}
                          </div>
                          <div className="text-xs text-fog-400">{id === 'ollama' ? 'Free app · recommended' : SERVICES[id].sub}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}

          <div className="space-y-4 border-t border-ink-700 pt-4">
                  {service && draft && (
                    <p className="text-xs text-fog-300">
                      {SERVICES[service].help}{' '}
                      {SERVICES[service].link && (
                        <a href={SERVICES[service].link} target="_blank" rel="noreferrer noopener" className="font-medium text-accent-soft hover:underline">
                          {SERVICES[service].offline ? `Get ${providerName(service)}` : 'Get a free key'} ↗
                        </a>
                      )}
                    </p>
                  )}

                  {service && !SERVICES[service].offline && (
                    <p className="rounded-lg border border-ink-600 bg-ink-900 px-3 py-2 text-xs text-fog-300">
                      Online mode sends your messages (including pasted command output) to {service === 'custom' ? 'this service' : providerName(service)}.
                      Remove passwords, keys and personal data before pasting.
                    </p>
                  )}

                  {(!service || SERVICES[service].editableUrl) && (
                    <label className="block">
                      <span className="mb-1.5 block text-xs text-fog-300">Address</span>
                      <input
                        className={inputClass}
                        value={draft ? draft.baseUrl : ollamaUrl}
                        onChange={(e) => (service ? edit(service, { baseUrl: e.target.value }) : setOllamaUrl(e.target.value))}
                        onBlur={() => canList(provider) && void loadModels(provider)}
                      />
                    </label>
                  )}

                  {service && draft && (
                    <label className="block">
                      <span className="mb-1.5 block text-xs text-fog-300">
                        {providerName(service)} API key{SERVICES[service].offline ? ' (usually not needed)' : ''}
                      </span>
                      <input
                        className={inputClass}
                        type="password"
                        autoComplete="off"
                        value={draft.key}
                        placeholder={keySource !== 'none' ? '•••••••• saved (type to replace)' : SERVICES[service].offline ? 'Leave empty' : 'Paste your API key'}
                        onChange={(e) => edit(service, { key: e.target.value })}
                        onBlur={() => draft.key.trim() && void loadModels(service)}
                      />
                      <span className="mt-1 flex items-center justify-between gap-3 text-xs text-fog-400">
                        <span>
                          {keySource === 'env'
                            ? 'Using the ZERO_API_KEY environment variable.'
                            : keySource === 'session'
                              ? 'Kept in memory only (OS encryption unavailable).'
                              : `Saved encrypted, and only ever sent to ${service === 'custom' ? 'the address above' : providerName(service)}.`}
                        </span>
                        {(keySource === 'stored' || keySource === 'session') && (
                          <button type="button" onClick={() => void removeKey(service)} className="shrink-0 text-red-700 hover:underline">
                            Remove key
                          </button>
                        )}
                      </span>
                    </label>
                  )}

                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="text-xs text-fog-300">Model</span>
                      <button
                        type="button"
                        onClick={() => void loadModels(provider)}
                        className="flex items-center gap-1 text-xs text-fog-400 hover:text-fog-100"
                      >
                        <RefreshIcon width={13} height={13} className={list?.loading ? 'animate-spin' : ''} /> Refresh
                      </button>
                    </div>
                    {models.length > 0 ? (
                      <select aria-label="Model" className={inputClass} value={model} onChange={(e) => setModel(e.target.value)}>
                        {!model && <option value="">Choose a model</option>}
                        {model && !models.includes(model) && (
                          <option value={model}>
                            {model} {service ? '(not in the list)' : '(not installed)'}
                          </option>
                        )}
                        {models.map((name) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        aria-label="Model"
                        className={inputClass}
                        value={model}
                        placeholder={
                          list?.loading ? 'Loading models…' : !service ? 'e.g. llama3.1' : SERVICES[service].offline ? 'Start the app, then press Refresh' : 'Paste your key to see the models'
                        }
                        onChange={(e) => setModel(e.target.value)}
                      />
                    )}
                    {list?.error && <p className="mt-1.5 text-xs text-amber-800">{list.error}</p>}
                    {!service && (
                      <p className="mt-1.5 text-xs text-fog-400">
                        Runs fully on your computer. Get a model with <code className="rounded bg-ink-700 px-1">ollama pull llama3.1</code>.
                      </p>
                    )}
                  </div>
                </div>
              </>
            )}

            {tab === 'appearance' && (
              <div role="group" aria-label="Appearance" className="grid grid-cols-3 gap-2">
                {THEMES.map((t) => (
                  <button
                    key={t.value}
                    type="button"
                    aria-pressed={settings.theme === t.value}
                    onClick={() => void pickTheme(t.value)}
                    className={`rounded-xl border px-3 py-3 text-sm transition ${
                      settings.theme === t.value ? 'border-accent/70 bg-accent/10 font-medium text-head' : 'border-ink-600 bg-ink-900 text-fog-300 hover:border-ink-500'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            )}

            {tab === 'mini' && (
              <>
                <div className="flex items-start justify-between gap-4 rounded-xl border border-ink-600 bg-ink-900 p-4">
                  <div>
                    <div className="text-sm font-medium text-fog-100">Start as the mini chat</div>
                    <div className="mt-0.5 text-xs text-fog-400">
                      Zero opens as the mini chat, ready to type. Use "Open in Zero" in it for the full window. Turn this off to open the full
                      window every time.
                    </div>
                  </div>
                  <Switch label="Start as the mini chat" on={settings.miniOnStart} onChange={() => void toggleOnStart()} />
                </div>
                <div className="flex items-start justify-between gap-4 rounded-xl border border-ink-600 bg-ink-900 p-4">
                  <div>
                    <div className="text-sm font-medium text-fog-100">Keyboard shortcut</div>
                    <div className="mt-0.5 text-xs text-fog-400">
                      Press <kbd className="rounded border border-ink-600 bg-ink-850 px-1 font-mono text-[11px] text-fog-100">{MINI_SHORTCUT_LABEL}</kbd> in
                      any app to open or close the mini chat.
                    </div>
                    {settings.miniShortcut && info && !info.shortcutActive && (
                      <div className="mt-1 text-xs text-amber-800">Another app is already using this shortcut, so it can't work right now.</div>
                    )}
                  </div>
                  <Switch label="Mini chat shortcut" on={settings.miniShortcut} onChange={() => void toggleShortcut()} />
                </div>
                <div>
                  <button type="button" onClick={() => void window.zero.mini.open()} className={btn}>
                    Open the mini chat now
                  </button>
                  <p className="mt-2 text-xs text-fog-400">
                    You can also open it with the Mini chat button at the top of Zero. Drag it anywhere, and press Esc to shrink it.
                  </p>
                </div>
              </>
            )}

            {tab === 'chats' && (
              <>
                <div className="rounded-xl border border-ink-600 bg-ink-900 p-4">
                  <div className="text-sm font-medium text-fog-100">Export chats</div>
                  <p className="mt-0.5 text-xs text-fog-400">Save all your chats to one file you can read or keep as a backup.</p>
                  <button type="button" onClick={() => void exportChats()} className={`mt-3 ${btn}`}>
                    Export chats
                  </button>
                </div>
                <div className="rounded-xl border border-ink-600 bg-ink-900 p-4">
                  <div className="text-sm font-medium text-fog-100">Delete all chats</div>
                  <p className="mt-0.5 text-xs text-fog-400">Remove every saved chat from this computer.</p>
                  <button
                    type="button"
                    onClick={() => void askClear()}
                    className="mt-3 rounded-lg border border-red-600/70 px-3 py-1.5 text-[13px] font-medium text-red-700 transition hover:bg-red-50"
                  >
                    Delete all chats
                  </button>
                  {confirmClear !== null && (
                    <div role="alertdialog" aria-label="Delete all chats?" className="mt-3 rounded-lg border-l-4 border-red-600 bg-red-50 p-3 text-sm text-red-800">
                      <p>
                        <strong className="font-bold text-red-700">Warning:</strong> this deletes all {confirmClear}{' '}
                        {confirmClear === 1 ? 'chat' : 'chats'} for good. Export them first if you want a copy.
                      </p>
                      <div className="mt-2.5 flex justify-end gap-2">
                        <button type="button" onClick={() => setConfirmClear(null)} className="rounded-md border border-red-600/40 px-3 py-1 text-[13px] text-red-800 hover:bg-red-600/10">
                          Cancel
                        </button>
                        <button type="button" onClick={() => void clearChats()} className="rounded-md bg-red-600 px-3 py-1 text-[13px] font-semibold text-white hover:opacity-90 dark:text-ink-950">
                          Yes, delete all
                        </button>
                      </div>
                    </div>
                  )}
                </div>
                {chatNote && <p role="status" className="break-all text-xs text-fog-300">{chatNote}</p>}
              </>
            )}

            {tab === 'privacy' && (
              <ul className="space-y-2.5 text-sm text-fog-100">
                {[
                  'Your chats and settings are saved only on this computer.',
                  'API keys are saved encrypted, and are only sent to the company they belong to.',
                  isOffline(settings.provider)
                    ? `You use ${providerName(settings.provider)}, which runs on this computer: your messages never leave it.`
                    : `You use ${providerName(settings.provider)}: your messages are sent to it to get an answer. Remove passwords and personal data first.`,
                  'Zero never runs commands for you. You copy them and decide.',
                  'Zero has no tracking and no ads.'
                ].map((line) => (
                  <li key={line} className="flex gap-2.5 rounded-xl border border-ink-600 bg-ink-900 px-3.5 py-2.5">
                    <ShieldIcon width={16} height={16} className="mt-0.5 shrink-0 text-accent" />
                    {line}
                  </li>
                ))}
              </ul>
            )}

            {tab === 'support' && info?.supportEmail && (
              <div className="rounded-xl border border-ink-600 bg-ink-900 p-4">
                <div className="text-sm font-medium text-fog-100">Email</div>
                <div className="mt-0.5 font-medium text-accent-soft">{info.supportEmail}</div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void window.zero.emailSupport()}
                    className="rounded-lg bg-accent px-3 py-1.5 text-[13px] font-medium text-white transition hover:bg-accent-soft"
                  >
                    Write an email
                  </button>
                  <button type="button" onClick={() => void copyEmail()} className={btn}>
                    {copied ? 'Copied' : 'Copy address'}
                  </button>
                </div>
                <p className="mt-3 text-xs text-fog-400">
                  Tell us what happened and which system you use. You are on Zero {info.version}.
                </p>
              </div>
            )}

            {tab === 'about' && (
              <div className="flex flex-col items-center rounded-xl border border-ink-600 bg-ink-900 px-4 py-6 text-center">
                <img src={logo} alt="" className="h-14 w-14" />
                <div className="mt-2 font-display text-lg font-semibold text-head">Zero</div>
                <div className="text-xs text-fog-400">Your desktop mentor</div>
                <div className="mt-3 text-sm text-fog-100">Version {info?.version ?? '…'}</div>
                <div className="text-xs text-fog-400">MIT License · Free and open source</div>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <a
                    href={RELEASES_URL}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="rounded-lg bg-accent px-3 py-1.5 text-[13px] font-medium text-white transition hover:bg-accent-soft"
                  >
                    Check for updates ↗
                  </a>
                  <a href={REPO_URL} target="_blank" rel="noreferrer noopener" className={btn}>
                    GitHub page ↗
                  </a>
                </div>
              </div>
            )}
          </div>

          {tab === 'ai' && (
            <div className="space-y-3 border-t border-ink-700 bg-ink-800 px-6 py-4">
              {status && (
                <p
                  role="status"
                  className={`rounded-lg px-3 py-2 text-sm ${
                    status.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
                  }`}
                >
                  {status.message}
                </p>
              )}
              <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void save(true)}
                className="rounded-lg border border-ink-600 px-4 py-2 text-sm text-fog-100 transition hover:bg-ink-700 disabled:opacity-50"
              >
                Save & test
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void save(false)}
                className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white transition hover:bg-accent-soft disabled:opacity-50"
              >
                Save
              </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </ModalShell>
  )
}

function Switch({ label, on, onChange }: { label: string; on: boolean; onChange: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onChange}
      className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition ${on ? 'bg-accent' : 'bg-ink-600'}`}
    >
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? 'left-[22px]' : 'left-0.5'}`} />
    </button>
  )
}
