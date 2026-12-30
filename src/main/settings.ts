import { app, safeStorage } from 'electron'
import { join } from 'path'
import { isServiceId, SERVICE_IDS, SERVICES, type ProviderId, type ServiceId } from '@shared/providers'
import type { PublicService, PublicSettings, ServiceUpdate, SettingsUpdate, ThemeChoice } from '@shared/types'
import { readJson, writeJsonAtomic } from './jsonFile'

interface StoredService {
  baseUrl: string
  model: string
  /** API key encrypted by the OS (DPAPI on Windows, the desktop keyring on Linux). Never stored in plain text. */
  apiKeyEncrypted?: string
}

interface StoredSettings {
  theme: ThemeChoice
  provider: ProviderId
  ollamaUrl: string
  ollamaModel: string
  services: Record<ServiceId, StoredService>
  miniShortcut: boolean
  miniOnStart: boolean
  /** Zero has been opened before (the first start shows the full window). */
  firstRunDone: boolean
}

const file = (): string => join(app.getPath('userData'), 'settings.json')

let settings: StoredSettings | null = null
/** Used only when the OS cannot encrypt: keys are kept in memory for this session. */
const sessionKeys = new Map<ServiceId, string>()

type Raw = Record<string, unknown>
const isTheme = (value: unknown): value is ThemeChoice => value === 'light' || value === 'dark' || value === 'system'
const asText = (value: unknown, fallback = ''): string => (typeof value === 'string' ? value : fallback)

function load(): StoredSettings {
  if (!settings) {
    // Only keep values of the right type: a damaged or hand-edited file must not break the app.
    const raw = readJson<Raw | null>(file(), null) ?? {}
    const saved = (raw.services && typeof raw.services === 'object' ? raw.services : {}) as Record<string, Raw | undefined>
    // Before 0.21 there was one online API. Keep it, with its key, as "Other".
    if (!saved.custom && (raw.apiBaseUrl || raw.apiModel || raw.apiKeyEncrypted)) {
      saved.custom = { baseUrl: raw.apiBaseUrl, model: raw.apiModel, apiKeyEncrypted: raw.apiKeyEncrypted }
    }
    const services = {} as Record<ServiceId, StoredService>
    for (const id of SERVICE_IDS) {
      const s = saved[id]
      services[id] = {
        baseUrl: SERVICES[id].editableUrl ? asText(s?.baseUrl, SERVICES[id].baseUrl) : SERVICES[id].baseUrl,
        model: asText(s?.model),
        ...(typeof s?.apiKeyEncrypted === 'string' ? { apiKeyEncrypted: s.apiKeyEncrypted } : {})
      }
    }
    settings = {
      theme: isTheme(raw.theme) ? raw.theme : 'light',
      provider: raw.provider === 'openai' ? 'custom' : isServiceId(raw.provider) ? raw.provider : 'ollama',
      ollamaUrl: asText(raw.ollamaUrl, 'http://127.0.0.1:11434'),
      ollamaModel: asText(raw.ollamaModel),
      services,
      miniShortcut: raw.miniShortcut !== false,
      miniOnStart: raw.miniOnStart !== false,
      firstRunDone: raw.firstRunDone === true
    }
  }
  return settings
}

function save(): void {
  writeJsonAtomic(file(), load())
}

/** True only the very first time Zero starts on this computer. */
export function takeFirstRun(): boolean {
  const s = load()
  if (s.firstRunDone) return false
  s.firstRunDone = true
  save()
  return true
}

export function getSettings(): StoredSettings {
  return load()
}

/**
 * Can the OS really protect the key? On Linux without a keyring (GNOME Keyring, KWallet), Electron
 * falls back to "basic_text": encryption with a fixed, public password, which protects nothing.
 */
function canEncrypt(): boolean {
  if (!safeStorage.isEncryptionAvailable()) return false
  if (process.platform !== 'linux') return true
  const backend = safeStorage.getSelectedStorageBackend()
  return backend !== 'basic_text' && backend !== 'unknown'
}

/** ZERO_API_KEY belongs to "Other" only, so it is never sent to a company it wasn't made for. */
function envKey(id: ServiceId): string {
  return id === 'custom' ? (process.env['ZERO_API_KEY']?.trim() ?? '') : ''
}

/** Main-process only. The key never crosses the IPC bridge. */
export function getApiKey(id: ServiceId): string | null {
  const env = envKey(id)
  if (env) return env
  const s = load().services[id]
  if (s.apiKeyEncrypted && canEncrypt()) {
    try {
      return safeStorage.decryptString(Buffer.from(s.apiKeyEncrypted, 'base64'))
    } catch (err) {
      console.error('[zero] could not decrypt saved API key:', err)
    }
  }
  return sessionKeys.get(id) ?? null
}

function keySource(id: ServiceId): PublicService['keySource'] {
  if (envKey(id)) return 'env'
  if (load().services[id].apiKeyEncrypted && canEncrypt()) return 'stored'
  return sessionKeys.has(id) ? 'session' : 'none'
}

export function getPublicSettings(): PublicSettings {
  const s = load()
  const services = {} as Record<ServiceId, PublicService>
  for (const id of SERVICE_IDS) {
    services[id] = { baseUrl: s.services[id].baseUrl, model: s.services[id].model, keySource: keySource(id) }
  }
  const p = s.provider
  return {
    theme: s.theme,
    provider: p,
    ollamaUrl: s.ollamaUrl,
    ollamaModel: s.ollamaModel,
    services,
    modelName: p === 'ollama' ? s.ollamaModel : services[p].model,
    ready: p === 'ollama' ? Boolean(s.ollamaModel) : Boolean(services[p].model) && (services[p].keySource !== 'none' || !needsKey(services[p].baseUrl)),
    miniShortcut: s.miniShortcut,
    miniOnStart: s.miniOnStart
  }
}

export function normalizeHttpUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '')
  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    throw new Error(`"${trimmed.slice(0, 80)}" is not a valid web address.`)
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('Only http:// and https:// URLs are allowed.')
  }
  // A name and password inside the address would be sent with every request and saved in plain text.
  if (url.username || url.password) throw new Error('Remove the user name and password from the address.')
  return trimmed
}

function isLoopback(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase()
  return host === 'localhost' || host === '::1' || /^127\.\d+\.\d+\.\d+$/.test(host)
}

/**
 * The online API's address. The API key travels with every request, so it must be encrypted (https),
 * except for a server on this computer (LM Studio, a local proxy), where it never leaves the machine.
 */
export function normalizeApiUrl(raw: string): string {
  const value = normalizeHttpUrl(raw)
  const url = new URL(value)
  if (url.protocol !== 'https:' && !isLoopback(url.hostname)) {
    throw new Error('The API address must start with https:// so your API key is encrypted on the way. (http:// is only allowed for a server on this computer.)')
  }
  return value
}

/** A server on this computer works without a key. */
export function needsKey(baseUrl: string): boolean {
  try {
    return !isLoopback(new URL(baseUrl).hostname)
  } catch {
    return true
  }
}

/** Check an address typed for this service. Built-in online services always keep their own address. */
export function serviceUrl(id: ServiceId, raw: string): string {
  if (!SERVICES[id].editableUrl) return SERVICES[id].baseUrl
  const value = normalizeApiUrl(raw)
  if (SERVICES[id].offline && needsKey(value)) {
    throw new Error(`${SERVICES[id].name} runs on this computer, so its address must start with http://127.0.0.1 or http://localhost. For another server, use Online, then Other.`)
  }
  return value
}

export function sameOrigin(a: string, b: string): boolean {
  try {
    return new URL(a).origin === new URL(b).origin
  } catch {
    return false
  }
}

/** Check one service's changes without saving anything. Returns its new address. */
function checkService(id: ServiceId, update: ServiceUpdate): string {
  const s = load().services[id]
  if (typeof update.baseUrl !== 'string' || update.baseUrl.trim().replace(/\/+$/, '') === s.baseUrl) return s.baseUrl
  const baseUrl = serviceUrl(id, update.baseUrl)
  // A saved key is only ever sent to the address it was saved for. Moving it to a new
  // server needs the user to enter it again (so a changed address can't quietly receive it).
  const newKey = update.apiKey === null || (typeof update.apiKey === 'string' && update.apiKey.trim() !== '')
  if (!sameOrigin(baseUrl, s.baseUrl) && !newKey && (s.apiKeyEncrypted || sessionKeys.has(id))) {
    throw new Error('You changed the API address. Paste your API key again so it is only sent to the new address with your OK.')
  }
  return baseUrl
}

export function updateSettings(update: SettingsUpdate): PublicSettings {
  const s = load()
  // Check everything first, so a rejected change leaves the settings untouched.
  const ollamaUrl = typeof update.ollamaUrl === 'string' ? normalizeHttpUrl(update.ollamaUrl) : s.ollamaUrl
  const changes = SERVICE_IDS.flatMap((id) => {
    const change = update.services?.[id]
    return change ? [{ id, change, baseUrl: checkService(id, change) }] : []
  })

  if (update.provider === 'ollama' || isServiceId(update.provider)) s.provider = update.provider
  if (isTheme(update.theme)) s.theme = update.theme
  if (typeof update.miniShortcut === 'boolean') s.miniShortcut = update.miniShortcut
  if (typeof update.miniOnStart === 'boolean') s.miniOnStart = update.miniOnStart
  s.ollamaUrl = ollamaUrl
  if (typeof update.ollamaModel === 'string') s.ollamaModel = update.ollamaModel.trim().slice(0, 200)

  for (const { id, change, baseUrl } of changes) {
    const service = s.services[id]
    service.baseUrl = baseUrl
    if (typeof change.model === 'string') service.model = change.model.trim().slice(0, 200)
    const key = typeof change.apiKey === 'string' ? change.apiKey.trim() : ''
    if (change.apiKey !== null && !key) continue
    delete service.apiKeyEncrypted
    sessionKeys.delete(id)
    if (!key) continue
    if (canEncrypt()) service.apiKeyEncrypted = safeStorage.encryptString(key).toString('base64')
    // No OS encryption available: refuse to write the key to disk in plain text.
    else sessionKeys.set(id, key)
  }
  save()
  return getPublicSettings()
}
