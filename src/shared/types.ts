// Types shared by the main process, the preload bridge and the React UI.
import type { ProviderId, ServiceId } from './providers'

export type Role = 'user' | 'assistant'

export interface ChatMessage {
  id: string
  role: Role
  content: string
  createdAt: number
  /** True when this assistant message is an error notice rather than a model reply. */
  error?: boolean
  /** User messages: the exact text sent to the AI (with Zero's note). Re-sent unchanged so the AI can reuse its cache. */
  sent?: string
}

export type TargetOS = 'unknown' | 'windows' | 'kali' | 'ubuntu' | 'linux' | 'macos'

export const OS_OPTIONS: { value: TargetOS; label: string }[] = [
  { value: 'unknown', label: 'Not set' },
  { value: 'windows', label: 'Windows' },
  { value: 'kali', label: 'Kali Linux' },
  { value: 'ubuntu', label: 'Ubuntu / Debian' },
  { value: 'linux', label: 'Other Linux' },
  { value: 'macos', label: 'macOS' }
]

export function osLabel(os: TargetOS): string {
  return OS_OPTIONS.find((o) => o.value === os)?.label ?? 'Not set'
}

/**
 * Does an install command really install the project it claims to?
 * verified: yes. mismatch: a similar name, but it belongs to another project. other: a different tool, possibly a helper. missing: no such package. unknown: couldn't tell.
 */
export interface InstallCheck {
  command: string
  status: 'verified' | 'other' | 'mismatch' | 'missing' | 'unknown'
  /** One simple sentence for the user. */
  detail: string
}

/** A public GitHub repository attached to a conversation, read once and stored with the chat. */
export interface RepoContext {
  fullName: string
  url: string
  description: string
  language: string | null
  stars: number
  defaultBranch: string
  /** Key files that were read (README, requirements.txt, ...). */
  files: string[]
  /** The README's install command. Only set when Zero confirmed the package belongs to this project. */
  installHint?: string
  /** The README's install command and what Zero found out about it. */
  installCheck?: InstallCheck
  /** Packages the README tells people to install. */
  packages?: string[]
  /** Compact text summary of the repo given to the AI. */
  context: string
  fetchedAt: number
  /** Version of the summary format (see REPO_FORMAT). */
  format?: number
}

export interface Conversation {
  id: string
  title: string
  os: TargetOS
  /** True when Zero picked the system. False or missing when the user chose it. */
  osAuto?: boolean
  repo?: RepoContext
  messages: ChatMessage[]
  createdAt: number
  updatedAt: number
}

/** One online service or offline app, as the UI sees it. The API key itself is never sent to the renderer. */
export interface PublicService {
  baseUrl: string
  model: string
  /** Where the key comes from: saved encrypted on disk, ZERO_API_KEY env var, or memory only. */
  keySource: 'none' | 'stored' | 'env' | 'session'
}

export type ThemeChoice = 'light' | 'dark' | 'system'

export interface PublicSettings {
  theme: ThemeChoice
  provider: ProviderId
  ollamaUrl: string
  ollamaModel: string
  services: Record<ServiceId, PublicService>
  /** The model in use now, or empty. */
  modelName: string
  /** The chosen provider has everything it needs. */
  ready: boolean
  /** The keyboard shortcut that opens the mini chat from anywhere is turned on. */
  miniShortcut: boolean
  /** Open the mini chat, with its chat box, every time Zero starts. */
  miniOnStart: boolean
}

export interface ServiceUpdate {
  baseUrl?: string
  model?: string
  /** A new key to save, or null to delete the saved key. Omit to leave it unchanged. */
  apiKey?: string | null
}

export interface SettingsUpdate {
  theme?: ThemeChoice
  provider?: ProviderId
  ollamaUrl?: string
  ollamaModel?: string
  services?: Partial<Record<ServiceId, ServiceUpdate>>
  miniShortcut?: boolean
  miniOnStart?: boolean
}

/** Shown in Settings: version, support and the mini chat shortcut. */
export interface AppInfo {
  version: string
  supportEmail: string
  shortcut: string
  /** The shortcut works right now (false when it is off, or another app already uses it). */
  shortcutActive: boolean
}

/** What happened when the chats were saved to a file. */
export interface ExportResult {
  /** False when the user closed the save window. */
  saved: boolean
  count: number
  path?: string
}

export interface ChatRequest {
  requestId: string
  /** The chat this answer belongs to, so the other window can show that it is busy. */
  conversationId?: string
  os: TargetOS
  messages: { role: Role; content: string; sent?: string }[]
  repo?: { fullName: string; url: string; context: string; installHint?: string; installCheck?: InstallCheck }
}

/** Finds a GitHub repository link in text, e.g. "https://github.com/owner/repo". */
export function findGithubRepo(text: string): string | null {
  const match = /\bgithub\.com\/([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)/i.exec(text)
  if (!match) return null
  const repo = match[2].replace(/\.git$/i, '').replace(/[.,)]+$/, '')
  return `${match[1]}/${repo}`
}

export type ChatEvent =
  | { requestId: string; type: 'delta'; text: string }
  | { requestId: string; type: 'sent'; text: string }
  | { requestId: string; type: 'done' }
  | { requestId: string; type: 'error'; message: string }

export interface TestResult {
  ok: boolean
  message: string
}

/** The API exposed to the renderer as window.zero (see src/preload/index.ts). */
export interface ZeroApi {
  /** The system Zero is running on. */
  hostOs: TargetOS
  listConversations(): Promise<Conversation[]>
  saveConversation(conversation: Conversation): Promise<void>
  deleteConversation(id: string): Promise<void>
  getSettings(): Promise<PublicSettings>
  updateSettings(update: SettingsUpdate): Promise<PublicSettings>
  listOllamaModels(url?: string): Promise<string[]>
  /** Models a service offers, best choice first. Uses the typed key if given, otherwise the saved one. */
  listServiceModels(id: ServiceId, typed?: { baseUrl?: string; apiKey?: string }): Promise<string[]>
  testConnection(): Promise<TestResult>
  /** Read a public GitHub repo ("owner/repo" or a github.com URL). */
  fetchRepo(input: string): Promise<RepoContext>
  /** Saved repositories: available to every chat. */
  listRepos(): Promise<RepoContext[]>
  /** Re-read saved repos that an older version of Zero summarized. */
  refreshRepos(): Promise<RepoContext[]>
  /** Read a repo from GitHub and save it (or refresh it) in the library. */
  addRepo(input: string): Promise<RepoContext>
  saveRepo(repo: RepoContext): Promise<RepoContext[]>
  removeRepo(fullName: string): Promise<RepoContext[]>
  /** Check the install commands in a command block. Null when there is nothing to check. */
  checkInstall(code: string, fullName?: string): Promise<InstallCheck | null>
  /** Ask the local model to pre-process an attached repo so the first answer is faster. */
  warmup(request: Pick<ChatRequest, 'os' | 'repo'>): Promise<void>
  startChat(request: ChatRequest): Promise<void>
  stopChat(requestId: string): Promise<void>
  onChatEvent(listener: (event: ChatEvent) => void): () => void
  copyText(text: string): Promise<void>
  /** Another window saved or deleted a chat. */
  onConversationsChanged(listener: () => void): () => void
  /** The chat both windows show (null: a new, empty chat). */
  getCurrentChat(): Promise<string | null>
  setCurrentChat(id: string | null): Promise<void>
  /** The other window opened a chat, or started a new one (null). */
  onCurrentChat(listener: (id: string | null) => void): () => void
  /** Chats that are getting an answer right now, in any window. */
  getBusyChats(): Promise<string[]>
  onBusyChats(listener: (ids: string[]) => void): () => void
  /** Version, support email and the shortcut's state. */
  getAppInfo(): Promise<AppInfo>
  /** Save every chat to a Markdown file the user picks. */
  exportChats(): Promise<ExportResult>
  /** Delete every saved chat (the Settings screen asks first). */
  clearChats(): Promise<void>
  /** Open the user's email app with a message to the support address. */
  emailSupport(): Promise<void>
  /** The floating mini chat window. */
  mini: MiniApi
}

/** Which corner of the panel the bubble sits at. */
export interface MiniAnchor {
  right: boolean
  bottom: boolean
}

export interface MiniApi {
  open(): Promise<void>
  close(): Promise<void>
  setMode(mode: 'bubble' | 'panel'): Promise<MiniAnchor>
  dragStart(): Promise<void>
  /** Move the window by this much since dragStart (screen pixels). */
  dragMove(dx: number, dy: number): void
  dragEnd(): Promise<void>
  /** Show the full app, optionally on this conversation. */
  openMain(conversationId?: string): Promise<void>
  /** Mouse position relative to the mini window's top-left corner. */
  onCursor(listener: (point: { x: number; y: number }) => void): () => void
  /** The keyboard shortcut was pressed: open the chat, or shrink it back. */
  onToggle(listener: (action: 'expand' | 'collapse') => void): () => void
  /** True once if the shortcut opened this window, so the chat should open right away. */
  takeExpand(): Promise<boolean>
}
