import { useEffect, useRef, useState } from 'react'
import { providerName, SERVICE_IDS, SERVICES, type ProviderId, type ServiceId } from '@shared/providers'
import type { PublicSettings, ServiceUpdate, TestResult, ThemeChoice } from '@shared/types'
import { CloseIcon, RefreshIcon } from './icons'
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

  const model = draft ? draft.model : ollamaModel
  const setModel = (value: string): void => (service ? edit(service, { model: value }) : setOllamaModel(value))
  const models = list?.models ?? []

  return (
    <ModalShell label="Settings" className="max-h-full overflow-y-auto" onClose={onClose}>
        <div className="flex items-center justify-between border-b border-ink-700 px-5 py-4">
          <h2 className="font-display text-lg font-semibold text-head">Settings</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-md p-1 text-fog-400 hover:bg-ink-700 hover:text-head">
            <CloseIcon />
          </button>
        </div>

        <div className="space-y-5 px-5 py-5">
          <div className="flex items-center justify-between gap-3">
            <div className="text-sm font-medium text-fog-100">Appearance</div>
            <div role="group" aria-label="Appearance" className="flex rounded-lg border border-ink-600 bg-ink-900 p-0.5">
              {THEMES.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  aria-pressed={settings.theme === t.value}
                  onClick={() => void pickTheme(t.value)}
                  className={`rounded-md px-3 py-1 text-[13px] transition ${
                    settings.theme === t.value ? 'bg-accent font-medium text-white' : 'text-fog-300 hover:text-head'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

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
        </div>

        <div className="sticky bottom-0 space-y-3 border-t border-ink-700 bg-ink-800 px-5 py-4">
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
    </ModalShell>
  )
}
