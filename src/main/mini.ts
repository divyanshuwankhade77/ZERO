import { hostOs } from './hostOs'
import { app, BrowserWindow, screen, type Rectangle } from 'electron'
import { join } from 'path'
import { readJson, writeJsonAtomic } from './jsonFile'

// The mini chat: a small window that floats above other apps and can be dragged anywhere.
// It is either a bubble (just the mascot) or a compact chat panel.

export type MiniMode = 'bubble' | 'panel'

const BUBBLE = { width: 112, height: 112 }
const PANEL = { width: 392, height: 580 }
const MARGIN = 16

let mini: BrowserWindow | null = null
let mode: MiniMode = 'bubble'
let dragStart: { x: number; y: number } | null = null
let cursorTimer: NodeJS.Timeout | null = null
let lastCursor = ''
/** Where the bubble sits; the panel opens next to it. */
let bubblePos: { x: number; y: number } | null = null

const posFile = (): string => join(app.getPath('userData'), 'mini.json')

function workAreaAt(x: number, y: number): Rectangle {
  return screen.getDisplayNearestPoint({ x, y }).workArea
}

function clamp(rect: Rectangle): Rectangle {
  const area = workAreaAt(rect.x + rect.width / 2, rect.y + rect.height / 2)
  return {
    ...rect,
    x: Math.round(Math.min(Math.max(rect.x, area.x), area.x + area.width - rect.width)),
    y: Math.round(Math.min(Math.max(rect.y, area.y), area.y + area.height - rect.height))
  }
}

function defaultBubble(): { x: number; y: number } {
  const area = screen.getPrimaryDisplay().workArea
  return { x: area.x + area.width - BUBBLE.width - MARGIN, y: area.y + area.height - BUBBLE.height - MARGIN * 2 }
}

/** Which corner of the panel the bubble sits at, so the panel grows away from the screen edge. */
function anchorFor(pos: { x: number; y: number }): { right: boolean; bottom: boolean } {
  const area = workAreaAt(pos.x + BUBBLE.width / 2, pos.y + BUBBLE.height / 2)
  return {
    right: pos.x + BUBBLE.width / 2 > area.x + area.width / 2,
    bottom: pos.y + BUBBLE.height / 2 > area.y + area.height / 2
  }
}

function panelBounds(pos: { x: number; y: number }): Rectangle {
  const { right, bottom } = anchorFor(pos)
  const x = right ? pos.x + BUBBLE.width - PANEL.width : pos.x
  const y = bottom ? pos.y + BUBBLE.height - PANEL.height : pos.y
  return clamp({ x, y, ...PANEL })
}

function trackCursor(): void {
  if (cursorTimer) return
  // The mascot's eyes follow the mouse anywhere on screen.
  cursorTimer = setInterval(() => {
    if (!mini || mini.isDestroyed() || !mini.isVisible()) return
    const p = screen.getCursorScreenPoint()
    const b = mini.getBounds()
    const key = `${p.x},${p.y},${b.x},${b.y}`
    if (key === lastCursor) return
    lastCursor = key
    mini.webContents.send('mini:cursor', { x: p.x - b.x, y: p.y - b.y })
  }, 50)
}

export function openMini(
  preload: string,
  loadPage: (win: BrowserWindow, hash: string) => void,
  guard: (win: BrowserWindow) => void
): void {
  if (mini && !mini.isDestroyed()) {
    mini.show()
    mini.focus()
    return
  }
  const saved = readJson<{ x?: unknown; y?: unknown } | null>(posFile(), null)
  bubblePos =
    saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)
      ? { x: Number(saved.x), y: Number(saved.y) }
      : defaultBubble()
  const start = clamp({ ...bubblePos, ...BUBBLE })
  bubblePos = { x: start.x, y: start.y }
  mode = 'bubble'

  mini = new BrowserWindow({
    ...start,
    frame: false,
    transparent: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    // skipTaskbar does nothing on Linux; desktops keep tool windows out of the taskbar instead.
    ...(process.platform === 'linux' ? { type: 'toolbar' } : {}),
    hasShadow: false,
    alwaysOnTop: true,
    show: false,
    title: 'Zero mini',
    backgroundColor: '#00000000',
    webPreferences: {
      preload,
      additionalArguments: [`--zero-os=${hostOs()}`],
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: true
    }
  })
  mini.setAlwaysOnTop(true, 'floating')
  mini.setVisibleOnAllWorkspaces(true)
  mini.once('ready-to-show', () => {
    if (!mini || mini.isDestroyed()) return
    mini.showInactive()
    if (process.platform === 'linux') {
      // Linux window managers forget these when they are set before the window is on screen.
      const win = mini
      setTimeout(() => {
        if (win.isDestroyed()) return
        win.setVisibleOnAllWorkspaces(true)
        win.setAlwaysOnTop(true, 'floating')
      }, 150)
    }
  })
  guard(mini)
  mini.on('closed', () => {
    mini = null
    if (cursorTimer) clearInterval(cursorTimer)
    cursorTimer = null
  })
  loadPage(mini, 'mini')
  trackCursor()
}

export function miniMode(): MiniMode {
  return mode
}

export function miniWindow(): BrowserWindow | null {
  return mini && !mini.isDestroyed() ? mini : null
}

export function closeMini(): void {
  miniWindow()?.close()
}

/** Switch between bubble and panel. Returns which corner the bubble is anchored to. */
export function setMiniMode(next: MiniMode): { right: boolean; bottom: boolean } {
  const win = miniWindow()
  if (!win || !bubblePos) return { right: true, bottom: true }
  mode = next
  if (next === 'panel') {
    win.setBounds(panelBounds(bubblePos))
    win.focus()
  } else {
    win.setBounds(clamp({ ...bubblePos, ...BUBBLE }))
  }
  return anchorFor(bubblePos)
}

export function miniDragStart(): void {
  const win = miniWindow()
  if (!win) return
  const b = win.getBounds()
  dragStart = { x: b.x, y: b.y }
}

export function miniDragMove(dx: number, dy: number): void {
  const win = miniWindow()
  if (!win || !dragStart) return
  const b = win.getBounds()
  win.setBounds({ x: Math.round(dragStart.x + dx), y: Math.round(dragStart.y + dy), width: b.width, height: b.height })
}

export function miniDragEnd(): void {
  const win = miniWindow()
  dragStart = null
  if (!win) return
  const b = clamp(win.getBounds())
  win.setBounds(b)
  // Remember where the bubble is. When dragging the panel, keep the bubble at the same corner of it.
  if (mode === 'bubble') {
    bubblePos = { x: b.x, y: b.y }
  } else if (bubblePos) {
    const { right, bottom } = anchorFor(bubblePos)
    bubblePos = {
      x: right ? b.x + b.width - BUBBLE.width : b.x,
      y: bottom ? b.y + b.height - BUBBLE.height : b.y
    }
  }
  writeJsonAtomic(posFile(), bubblePos)
}
