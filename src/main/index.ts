import { app, BrowserWindow, clipboard, globalShortcut, ipcMain, Menu, nativeTheme, session, shell, type IpcMainInvokeEvent } from 'electron'
import { join } from 'path'
import { pathToFileURL } from 'url'
import icon from '../../resources/icon.png?asset'
import { OS_OPTIONS, type ChatEvent, type ChatRequest, type Conversation, type RepoContext, type SettingsUpdate, type TargetOS } from '@shared/types'
import { clearConversations, deleteConversation, listConversations, saveConversation } from './conversations'
import { exportChats } from './chatExport'
import { MINI_SHORTCUT, SUPPORT_EMAIL } from '@shared/app'
import { getPublicSettings, getSettings, takeFirstRun, updateSettings } from './settings'
import { isServiceId } from '@shared/providers'
import { listOllamaModels, listServiceModels, streamChat, testConnection, warmupOllama } from './ai'
import { fetchRepo } from './github'
import { hostOs } from './hostOs'
import { checkCodeBlock, refreshOldRepos, addRepo, listRepos, removeRepo, saveRepo } from './repoLibrary'
import { closeMini, miniDragEnd, miniDragMove, miniDragStart, miniMode, miniWindow, openMini, setMiniMode, type MiniMode } from './mini'

// NOTE: Zero never executes terminal commands. There is deliberately no child_process
// (or any other command-execution) code anywhere in this app. Users copy and run commands themselves.

if (process.platform === 'win32') app.setAppUserModelId('app.zero.desktop')

let mainWindow: BrowserWindow | null = null
const activeRequests = new Map<string, AbortController>()
/** Which chat each running answer belongs to (request id -> chat id). */
const busyChats = new Map<string, string>()
/** The chat both windows show; null is a new, empty chat. */
let currentChat: string | null = null

const isChatId = (id: unknown): id is string => typeof id === 'string' && id.length > 0 && id.length <= 100

/** Send a message to every Zero window, except `skip`. */
function broadcast(channel: string, payload?: unknown, skip?: Electron.WebContents): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed() && win.webContents !== skip) win.webContents.send(channel, payload)
  }
}

const busyList = (): string[] => [...new Set(busyChats.values())]

/** Set when the shortcut opened the mini chat: its page asks for it once it has loaded. */
let expandOnLoad = false

/** The shortcut: open the mini chat (and its panel), or shrink it back when it is already in front. */
function toggleMini(): void {
  const win = miniWindow()
  if (!win) {
    expandOnLoad = true
    openMini(preloadPath(), loadPage, guardWindow)
    return
  }
  if (miniMode() === 'panel' && win.isFocused()) {
    win.webContents.send('mini:toggle', 'collapse')
    return
  }
  win.show()
  win.focus()
  win.webContents.send('mini:toggle', 'expand')
}

/** Turn the shortcut on or off to match the setting. Another app may already own it. */
function applyShortcut(): void {
  const wanted = getSettings().miniShortcut
  const has = globalShortcut.isRegistered(MINI_SHORTCUT)
  if (wanted && !has) {
    try {
      globalShortcut.register(MINI_SHORTCUT, toggleMini)
    } catch (err) {
      console.error('[zero] could not register the mini chat shortcut:', err)
    }
  } else if (!wanted && has) {
    globalShortcut.unregister(MINI_SHORTCUT)
  }
}

function openExternalSafely(url: string): void {
  if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
}

const preloadPath = (): string => join(__dirname, '../preload/index.js')
const rendererFile = (): string => join(__dirname, '../renderer/index.html')

/**
 * Only Zero's own page, in the top frame of a Zero window, may use the bridge.
 * Anything else (a page that somehow got loaded, an embedded frame) is refused.
 */
function isTrustedSender(frame: Electron.WebFrameMain | null | undefined): boolean {
  if (!frame || frame.parent) return false
  const url = frame.url.split('#')[0]
  const dev = process.env['ELECTRON_RENDERER_URL']
  if (!app.isPackaged && dev) return url === dev || url === `${dev}/` || url.startsWith(`${dev}/index.html`)
  return url === pathToFileURL(rendererFile()).href
}

/** ipcMain.handle, but refuses calls that don't come from Zero's own page. */
function handle(channel: string, listener: (event: IpcMainInvokeEvent, ...args: any[]) => unknown): void { // eslint-disable-line @typescript-eslint/no-explicit-any
  ipcMain.handle(channel, (event, ...args) => {
    if (!isTrustedSender(event.senderFrame)) throw new Error('Blocked: this request did not come from Zero.')
    return listener(event, ...args)
  })
}

const MAX_MESSAGES = 200
const MAX_MESSAGE_CHARS = 100_000
const OS_VALUES = new Set<string>(OS_OPTIONS.map((o) => o.value))

/** Accept only a well-formed chat request of a sensible size. */
function cleanChatRequest(raw: unknown): ChatRequest {
  const r = raw as Partial<ChatRequest> | null
  if (!r || typeof r.requestId !== 'string' || r.requestId.length > 100 || !Array.isArray(r.messages)) {
    throw new Error('Invalid chat request.')
  }
  const messages = r.messages
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .slice(-MAX_MESSAGES)
    .map((m) => ({
      role: m.role,
      content: m.content.slice(0, MAX_MESSAGE_CHARS),
      ...(typeof m.sent === 'string' ? { sent: m.sent.slice(0, MAX_MESSAGE_CHARS * 2) } : {})
    }))
  if (messages.length === 0) throw new Error('Invalid chat request.')
  const os: TargetOS = typeof r.os === 'string' && OS_VALUES.has(r.os) ? r.os : 'unknown'
  const repo =
    r.repo && typeof r.repo.fullName === 'string' && typeof r.repo.url === 'string' && typeof r.repo.context === 'string'
      ? {
          fullName: r.repo.fullName.slice(0, 200),
          url: r.repo.url.slice(0, 300),
          context: r.repo.context.slice(0, 20_000),
          ...(typeof r.repo.installHint === 'string' ? { installHint: r.repo.installHint.slice(0, 500) } : {}),
          ...(r.repo.installCheck ? { installCheck: r.repo.installCheck } : {})
        }
      : undefined
  const conversationId = isChatId(r.conversationId) ? r.conversationId : undefined
  return { requestId: r.requestId, os, messages, ...(repo ? { repo } : {}), ...(conversationId ? { conversationId } : {}) }
}

/** Load the UI. The mini chat uses the same page with "#mini". */
function loadPage(win: BrowserWindow, hash = ''): void {
  if (!app.isPackaged && process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL'] + (hash ? `#${hash}` : ''))
  } else {
    void win.loadFile(rendererFile(), hash ? { hash } : undefined)
  }
}

function showMain(): void {
  if (!mainWindow) {
    createWindow()
    return
  }
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

/** Tell the other window that the saved chats changed, so its history list stays current. */
function notifyOthers(sender: Electron.WebContents): void {
  broadcast('conversations:changed', undefined, sender)
}

/** Right-click menu, and links that open in the browser instead of inside the app. */
function guardWindow(win: BrowserWindow): void {
  // Right-click menu: Cut / Copy / Paste / Select All (Electron has none by default).
  win.webContents.on('context-menu', (_event, params) => {
    const { isEditable, editFlags, selectionText } = params
    const template: Electron.MenuItemConstructorOptions[] = []
    if (isEditable) {
      template.push(
        { role: 'undo', enabled: editFlags.canUndo },
        { role: 'redo', enabled: editFlags.canRedo },
        { type: 'separator' },
        { role: 'cut', enabled: editFlags.canCut },
        { role: 'copy', enabled: editFlags.canCopy },
        { role: 'paste', enabled: editFlags.canPaste },
        { type: 'separator' },
        { role: 'selectAll' }
      )
    } else if (selectionText.trim()) {
      template.push({ role: 'copy' }, { type: 'separator' }, { role: 'selectAll' })
    }
    if (template.length > 0 && !win.isDestroyed()) Menu.buildFromTemplate(template).popup({ window: win })
  })

  // Links open in the user's browser; the app window itself never navigates away.
  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternalSafely(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event, url) => {
    if (url !== win.webContents.getURL()) {
      event.preventDefault()
      openExternalSafely(url)
    }
  })
}

/** Shown before the page is drawn: the same colour as the page, so the window doesn't flash. */
const pageColor = (): string => (nativeTheme.shouldUseDarkColors ? '#14172c' : '#fbf9f4')

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1240,
    height: 820,
    minWidth: 820,
    minHeight: 560,
    show: false,
    title: 'Zero',
    icon,
    backgroundColor: pageColor(),
    autoHideMenuBar: true,
    webPreferences: {
      preload: preloadPath(),
      additionalArguments: [`--zero-os=${hostOs()}`],
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: true
    }
  })

  const win = mainWindow
  const show = (): void => {
    if (!win.isDestroyed() && !win.isVisible()) win.show()
  }
  win.once('ready-to-show', show)
  // Never leave the user with nothing on screen: show the window even if the page is slow to draw.
  const late = setTimeout(show, 8000)
  win.once('closed', () => clearTimeout(late))
  // If the page fails to load or crashes, load it again. At most twice, so it can't loop forever.
  let retries = 0
  const reload = (): void => {
    if (win.isDestroyed() || retries++ >= 2) return
    loadPage(win)
  }
  win.webContents.on('did-fail-load', (_event, code, _text, _url, isMainFrame) => {
    if (isMainFrame && code !== -3) setTimeout(reload, 500) // -3: replaced by another load, not an error
  })
  win.webContents.on('render-process-gone', (_event, details) => {
    if (details.reason !== 'clean-exit') setTimeout(reload, 500)
  })
  mainWindow.setMenuBarVisibility(false)

  guardWindow(mainWindow)

  loadPage(mainWindow)

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

function registerIpc(): void {
  handle('conversations:list', () => listConversations())
  handle('conversations:save', (e, conversation: Conversation) => {
    // If the other window had added messages, the sender reloads too.
    if (saveConversation(conversation)) broadcast('conversations:changed')
    else notifyOthers(e.sender)
  })
  handle('conversations:delete', (e, id: string) => {
    deleteConversation(String(id))
    notifyOthers(e.sender)
  })
  handle('conversations:clear', () => {
    // Stop running answers first, so none of them saves its chat again afterwards.
    for (const controller of activeRequests.values()) controller.abort()
    clearConversations()
    currentChat = null
    broadcast('chat:current', null)
    broadcast('conversations:changed')
  })
  handle('conversations:export', (e) => exportChats(BrowserWindow.fromWebContents(e.sender)))

  handle('app:info', () => ({
    version: app.getVersion(),
    supportEmail: SUPPORT_EMAIL,
    shortcut: MINI_SHORTCUT,
    shortcutActive: globalShortcut.isRegistered(MINI_SHORTCUT)
  }))
  // The address is fixed here, so the page can't make Zero open any other link.
  handle('support:email', () => {
    if (!SUPPORT_EMAIL) return
    const subject = encodeURIComponent(`Zero ${app.getVersion()}: help`)
    void shell.openExternal(`mailto:${SUPPORT_EMAIL}?subject=${subject}`)
  })

  handle('mini:open', () => openMini(preloadPath(), loadPage, guardWindow))
  handle('mini:close', () => closeMini())
  handle('mini:mode', (_e, mode: MiniMode) => setMiniMode(mode === 'panel' ? 'panel' : 'bubble'))
  handle('mini:dragStart', () => miniDragStart())
  ipcMain.on('mini:dragMove', (e, dx: number, dy: number) => {
    if (isTrustedSender(e.senderFrame) && Number.isFinite(dx) && Number.isFinite(dy)) miniDragMove(dx, dy)
  })
  handle('mini:dragEnd', () => miniDragEnd())
  handle('mini:takeExpand', () => {
    const value = expandOnLoad
    expandOnLoad = false
    return value
  })
  handle('mini:openMain', (e, conversationId?: string) => {
    if (conversationId === undefined || isChatId(conversationId)) {
      currentChat = conversationId ?? null
      broadcast('chat:current', currentChat, e.sender)
    }
    // A main window that opens now asks for the current chat when its page loads.
    showMain()
  })

  // Both windows show the same chat: when one opens a chat or starts a new one, the other follows.
  handle('chat:getCurrent', () => currentChat)
  handle('chat:setCurrent', (e, id: unknown) => {
    const next = isChatId(id) ? id : null
    if (next === currentChat) return
    currentChat = next
    broadcast('chat:current', next, e.sender)
  })
  handle('chat:getBusy', () => busyList())

  handle('settings:get', () => getPublicSettings())
  handle('settings:update', (_e, update: SettingsUpdate) => {
    const updated = updateSettings(update ?? {})
    // Light or dark: every window follows at once.
    if (nativeTheme.themeSource !== updated.theme) nativeTheme.themeSource = updated.theme
    applyShortcut()
    return updated
  })

  handle('ollama:models', (_e, url?: string) => listOllamaModels(typeof url === 'string' ? url : undefined))
  handle('service:models', (_e, id: unknown, typed?: { baseUrl?: unknown; apiKey?: unknown }) => {
    if (!isServiceId(id)) throw new Error('Unknown service.')
    return listServiceModels(id, {
      ...(typeof typed?.baseUrl === 'string' ? { baseUrl: typed.baseUrl.slice(0, 500) } : {}),
      ...(typeof typed?.apiKey === 'string' ? { apiKey: typed.apiKey.slice(0, 1000) } : {})
    })
  })
  handle('ai:test', () => testConnection())
  handle('github:fetch', (_e, input: string) => fetchRepo(String(input)))
  handle('repos:list', () => listRepos())
  handle('repos:refresh', () => refreshOldRepos())
  handle('repos:add', (_e, input: string) => addRepo(String(input)))
  handle('repos:save', (_e, repo: RepoContext) => saveRepo(repo))
  handle('repos:remove', (_e, fullName: string) => removeRepo(String(fullName)))
  handle('install:check', (_e, code: string, fullName?: string) =>
    checkCodeBlock(String(code).slice(0, 4000), fullName ? String(fullName) : undefined)
  )
  handle('ai:warmup', (_e, raw: Pick<ChatRequest, 'os' | 'repo'>) => {
    const { os, repo } = cleanChatRequest({ requestId: 'warmup', os: raw?.os, repo: raw?.repo, messages: [{ role: 'user', content: '.' }] })
    void warmupOllama({ os, repo })
  })

  handle('clipboard:write', (_e, text: string) => clipboard.writeText(String(text).slice(0, 200_000)))

  handle('chat:start', (event, raw: unknown) => {
    const request = cleanChatRequest(raw)
    const sender = event.sender
    const send = (payload: ChatEvent): void => {
      if (!sender.isDestroyed()) sender.send('chat:event', payload)
    }
    const controller = new AbortController()
    activeRequests.set(request.requestId, controller)
    if (request.conversationId) {
      busyChats.set(request.requestId, request.conversationId)
      broadcast('chat:busy', busyList())
    }

    // Stream in the background; the invoke resolves immediately.
    streamChat(
      request,
      controller.signal,
      (text) => send({ requestId: request.requestId, type: 'delta', text }),
      (text) => send({ requestId: request.requestId, type: 'sent', text })
    )
      .then(() => send({ requestId: request.requestId, type: 'done' }))
      .catch((err: unknown) => {
        if (err instanceof Error && err.name === 'AbortError') {
          send({ requestId: request.requestId, type: 'done' })
        } else {
          send({
            requestId: request.requestId,
            type: 'error',
            message: err instanceof Error ? err.message : String(err)
          })
        }
      })
      .finally(() => {
        activeRequests.delete(request.requestId)
        if (busyChats.delete(request.requestId)) broadcast('chat:busy', busyList())
      })
  })

  // Stop an answer by its request id, or by its chat's id (an answer the other window started).
  handle('chat:stop', (_e, id: string) => {
    for (const [requestId, chatId] of busyChats) if (chatId === id) activeRequests.get(requestId)?.abort()
    activeRequests.get(id)?.abort()
    activeRequests.delete(id)
  })
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => showMain())

  // Every page Zero ever creates: no embedded <webview>s, no pop-up windows.
  app.on('web-contents-created', (_event, contents) => {
    contents.on('will-attach-webview', (event) => event.preventDefault())
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  })

  app.whenReady().then(() => {
    // Keep an Edit menu so Ctrl+C / Ctrl+V / Ctrl+X / Ctrl+A / Ctrl+Z work (removing the menu
    // entirely can break them). The menu bar itself stays hidden.
    if (app.isPackaged) {
      Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'editMenu' }]))
    }
    // Zero needs no camera, microphone, location, notifications or other browser permissions.
    session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false))
    session.defaultSession.setPermissionCheckHandler(() => false)
    nativeTheme.themeSource = getSettings().theme
    nativeTheme.on('updated', () => mainWindow?.setBackgroundColor(pageColor()))
    registerIpc()
    applyShortcut()
    // The first start shows the full window, to set up the AI. After that Zero opens as the mini
    // chat, ready to type (the user can turn this off in Settings). "Open in Zero" shows the full window.
    const firstRun = takeFirstRun()
    if (!firstRun && getSettings().miniOnStart) {
      expandOnLoad = true
      openMini(preloadPath(), loadPage, guardWindow)
    } else {
      createWindow()
    }
    // Load the local model in the background now, so the first question doesn't wait for it.
    void warmupOllama({ os: hostOs() })
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('will-quit', () => globalShortcut.unregisterAll())

  app.on('window-all-closed', () => {
    for (const controller of activeRequests.values()) controller.abort()
    if (process.platform !== 'darwin') app.quit()
  })
}
