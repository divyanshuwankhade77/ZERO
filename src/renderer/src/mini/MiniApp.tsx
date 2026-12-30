import { AnimatePresence, m } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import type { ChatMessage, Conversation, MiniAnchor, PublicSettings } from '@shared/types'
import Markdown from '../components/Markdown'
import SafetyNotice from '../components/SafetyNotice'
import { StreamingContext } from '../components/InstallBadge'
import { ChatIcon, CloseIcon, PlusIcon, SendIcon, StopIcon, WarningIcon } from '../components/icons'
import { checkMessage } from '../lib/risk'
import { osForMessage } from '../lib/osDetect'
import { newId, titleFrom } from '../lib/util'
import Mascot, { type Mood } from './Mascot'

type View = 'bubble' | 'panel' | 'switching'

const QUICK = [
  { label: 'What is using port 8080?', prompt: 'How do I find which process is using port 8080?' },
  { label: 'Wi-Fi connected, no internet', prompt: "My Wi-Fi says connected but websites won't load." },
  { label: 'Explain a command', prompt: 'Explain this command simply: ' }
]

function cleanIpcError(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err)
  return message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))

/**
 * Lets the user drag the whole window by this element. A press that barely moves counts as a click.
 * Reports the drag speed so the mascot can stretch with it.
 */
function useWindowDrag(onClick: () => void) {
  const state = useRef<{ x: number; y: number; moved: boolean; lx: number; lt: number } | null>(null)
  const [dragging, setDragging] = useState(false)
  const [speed, setSpeed] = useState(0)

  const onPointerDown = (e: PointerEvent<HTMLElement>): void => {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    state.current = { x: e.screenX, y: e.screenY, moved: false, lx: e.screenX, lt: performance.now() }
    void window.zero.mini.dragStart()
  }
  const onPointerMove = (e: PointerEvent<HTMLElement>): void => {
    const s = state.current
    if (!s) return
    const dx = e.screenX - s.x
    const dy = e.screenY - s.y
    if (!s.moved && Math.hypot(dx, dy) > 4) {
      s.moved = true
      setDragging(true)
    }
    if (!s.moved) return
    window.zero.mini.dragMove(dx, dy)
    const now = performance.now()
    const v = ((e.screenX - s.lx) / Math.max(8, now - s.lt)) * 16
    s.lx = e.screenX
    s.lt = now
    setSpeed(clamp(v, -14, 14))
  }
  const end = (e: PointerEvent<HTMLElement>): void => {
    const s = state.current
    if (!s) return
    state.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    void window.zero.mini.dragEnd()
    setDragging(false)
    setSpeed(0)
    if (!s.moved && e.type === 'pointerup') onClick()
  }
  return { dragging, speed, handlers: { onPointerDown, onPointerMove, onPointerUp: end, onPointerCancel: end } }
}

/** Eyes follow the mouse anywhere on screen (the main process reports where it is). */
function useLook(centerX: number, centerY: number): { x: number; y: number } {
  const [look, setLook] = useState({ x: 0, y: 0 })
  useEffect(
    () =>
      window.zero.mini.onCursor((p) => {
        setLook({ x: clamp((p.x - centerX) / 220, -1, 1), y: clamp((p.y - centerY) / 220, -1, 1) })
      }),
    [centerX, centerY]
  )
  return look
}

function ExpandIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" />
    </svg>
  )
}

function ListIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />
    </svg>
  )
}

/** "Today 14:05", "Yesterday", or a date. */
function when(time: number): string {
  const d = new Date(time)
  const day = (t: Date): number => new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime()
  const diff = Math.round((day(new Date()) - day(d)) / 86_400_000)
  if (diff === 0) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  if (diff === 1) return 'Yesterday'
  return d.toLocaleDateString([], { day: 'numeric', month: 'short' })
}

function MinimizeIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
      <path d="M6 12h12" />
    </svg>
  )
}

function HeaderButton({ title, onClick, children }: { title: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onClick}
      className="flex h-8 w-8 items-center justify-center rounded-lg text-fog-300 transition hover:bg-ink-700 hover:text-head active:scale-90"
    >
      {children}
    </button>
  )
}

/** A dangerous command the user pasted gets a warning right away. */
function PastedCheck({ text }: { text: string }) {
  const report = useMemo(() => checkMessage(text), [text])
  if (report.level !== 'danger') return null
  return (
    <div className="mt-2 w-full overflow-hidden rounded-xl border border-red-400/40 text-[13px]">
      <SafetyNotice report={report} pasted />
    </div>
  )
}

function Dots() {
  return (
    <div className="flex h-6 items-center gap-1" aria-label="Thinking">
      {[0, 1, 2].map((i) => (
        <m.span
          key={i}
          className="h-1.5 w-1.5 rounded-full bg-accent"
          animate={{ y: [0, -4, 0], opacity: [0.4, 1, 0.4] }}
          transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15 }}
        />
      ))}
    </div>
  )
}

export default function MiniApp() {
  const [view, setView] = useState<View>('bubble')
  const [anchor, setAnchor] = useState<MiniAnchor>({ right: true, bottom: true })
  const [settings, setSettings] = useState<PublicSettings | null>(null)
  // The chat shown here is always the one the main window shows (null: a new chat).
  const [currentId, setCurrentId] = useState<string | null>(null)
  // The shown chat as saved, and the chat being answered here (kept up to date word by word).
  const [loaded, setLoaded] = useState<Conversation | null>(null)
  const [live, setLiveState] = useState<Conversation | null>(null)
  const [busyChats, setBusyChats] = useState<string[]>([])
  // All saved chats, for the chat list.
  const [chats, setChats] = useState<Conversation[]>([])
  const [showList, setShowList] = useState(false)
  const [streamId, setStreamId] = useState<{ requestId: string; messageId: string } | null>(null)
  const [text, setText] = useState('')
  const [unread, setUnread] = useState(false)
  const [hover, setHover] = useState(false)
  const [cheer, setCheer] = useState(false)

  const liveRef = useRef<Conversation | null>(null)
  const setLive = (c: Conversation | null): void => {
    liveRef.current = c
    setLiveState(c)
  }
  const currentRef = useRef(currentId)
  currentRef.current = currentId
  const conversation = live && live.id === currentId ? live : loaded && loaded.id === currentId ? loaded : null
  const conversationRef = useRef<Conversation | null>(null)
  conversationRef.current = conversation
  const streamRef = useRef(streamId)
  streamRef.current = streamId
  const viewRef = useRef(view)
  viewRef.current = view
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    void window.zero.getSettings().then(setSettings)
  }, [])

  const save = useCallback((c: Conversation | null): void => {
    if (c && c.messages.length > 0) void window.zero.saveConversation(c)
  }, [])

  /** Load the saved chats, and the shown chat from them. */
  const reload = useCallback((): void => {
    const id = currentRef.current
    void window.zero.listConversations().then((list) => {
      setChats(list)
      if (currentRef.current === id) setLoaded(id ? list.find((c) => c.id === id) ?? null : null)
    })
  }, [])

  // Follow the main window: the chat it opens, new chats, and changes saved there.
  useEffect(() => {
    void window.zero.getCurrentChat().then((id) => {
      currentRef.current = id
      setCurrentId(id)
      reload()
    })
    void window.zero.getBusyChats().then(setBusyChats)
    const offCurrent = window.zero.onCurrentChat((id) => {
      currentRef.current = id
      setCurrentId(id)
      setText('')
      reload()
    })
    const offChanged = window.zero.onConversationsChanged(reload)
    const offBusy = window.zero.onBusyChats(setBusyChats)
    return () => {
      offCurrent()
      offChanged()
      offBusy()
    }
  }, [reload])

  /** Show a chat here and in the main window. */
  const showChat = (id: string | null): void => {
    currentRef.current = id
    setCurrentId(id)
    void window.zero.setCurrentChat(id)
  }

  /** Open a saved chat from the list. */
  const openChat = (id: string): void => {
    setShowList(false)
    setText('')
    showChat(id)
    reload()
  }

  // ---------- Streaming ----------
  useEffect(
    () =>
      window.zero.onChatEvent((event) => {
        const s = streamRef.current
        if (!s || event.requestId !== s.requestId) return
        const patch = (change: (msg: ChatMessage) => ChatMessage): void => {
          const c = liveRef.current
          if (c) setLive({ ...c, messages: c.messages.map((msg) => (msg.id === s.messageId ? change(msg) : msg)) })
        }
        if (event.type === 'sent') {
          const c = liveRef.current
          if (c) {
            const userMsg = [...c.messages].reverse().find((msg) => msg.role === 'user')
            setLive({ ...c, messages: c.messages.map((msg) => (msg === userMsg ? { ...msg, sent: event.text } : msg)) })
          }
        } else if (event.type === 'delta') {
          patch((msg) => ({ ...msg, content: msg.content + event.text }))
        } else {
          if (event.type === 'error') patch((msg) => ({ ...msg, content: msg.content || event.message, error: !msg.content }))
          setStreamId(null)
          if (viewRef.current !== 'panel') setUnread(true)
          if (event.type === 'done') {
            setCheer(true)
            window.setTimeout(() => setCheer(false), 1600)
          }
          // Save once the answer is complete. (The live copy is always current, so nothing is lost.)
          const c = liveRef.current
          if (c) {
            const done = { ...c, updatedAt: Date.now() }
            save(done)
            setLive(null)
            setLoaded((prev) => (done.id === currentRef.current ? done : prev))
          }
        }
      }),
    [save]
  )

  // Follow the answer as it streams.
  useEffect(() => {
    const el = scrollRef.current
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 120) el.scrollTop = el.scrollHeight
  }, [conversation])

  // Grow the input with its text.
  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`
  }, [text, view])

  // ---------- Open / close ----------
  const openPanel = async (): Promise<void> => {
    setView('switching')
    setUnread(false)
    // Let the bubble disappear before the window grows, so nothing flickers.
    await new Promise((r) => requestAnimationFrame(() => r(null)))
    setAnchor(await window.zero.mini.setMode('panel'))
    setView('panel')
    void window.zero.getSettings().then(setSettings)
  }
  const collapse = (): void => setView('switching')
  const onPanelGone = (): void => {
    if (viewRef.current !== 'switching') return
    void window.zero.mini.setMode('bubble').then(() => setView('bubble'))
  }

  useEffect(() => {
    if (view !== 'panel') return
    const t = window.setTimeout(() => inputRef.current?.focus(), 120)
    const onKey = (e: globalThis.KeyboardEvent): void => {
      if (e.key === 'Escape') collapse()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.clearTimeout(t)
      window.removeEventListener('keydown', onKey)
    }
  }, [view])

  // The keyboard shortcut (Ctrl + Alt + Z): open the chat from anywhere, or shrink it back.
  const openPanelRef = useRef(openPanel)
  openPanelRef.current = openPanel
  useEffect(() => {
    const toggle = (action: 'expand' | 'collapse'): void => {
      if (action === 'collapse') {
        if (viewRef.current === 'panel') collapse()
      } else if (viewRef.current === 'bubble') {
        void openPanelRef.current()
      } else {
        inputRef.current?.focus()
      }
    }
    const off = window.zero.mini.onToggle(toggle)
    // The shortcut opened this window: show the chat at once, not just the mascot.
    void window.zero.mini.takeExpand().then((yes) => yes && toggle('expand'))
    return off
  }, [])

  // ---------- Chat ----------
  const needsSetup = settings && !settings.ready
  const modelName = settings?.modelName ?? ''

  const send = (raw: string): void => {
    const value = raw.trim()
    if (!value || streamRef.current || otherBusy) return
    const now = Date.now()
    const base: Conversation = conversationRef.current ? { ...conversationRef.current } : {
      id: newId(),
      title: titleFrom(value),
      os: 'unknown',
      messages: [],
      createdAt: now,
      updatedAt: now
    }
    if (base.os === 'unknown') base.osAuto = true
    base.os = osForMessage(base, value, window.zero.hostOs)
    const userMessage: ChatMessage = { id: newId(), role: 'user', content: value, createdAt: now }
    const reply: ChatMessage = { id: newId(), role: 'assistant', content: '', createdAt: now }
    const history = [...base.messages.filter((msg) => !msg.error && msg.content.trim()), userMessage]
    const next: Conversation = { ...base, messages: [...base.messages, userMessage, reply], updatedAt: now }
    setLive(next)
    save(next)
    setShowList(false)
    setChats((prev) => [next, ...prev.filter((c) => c.id !== next.id)])
    if (next.id !== currentRef.current) showChat(next.id)
    setText('')
    const requestId = newId()
    setStreamId({ requestId, messageId: reply.id })
    requestAnimationFrame(() => {
      const el = scrollRef.current
      if (el) el.scrollTop = el.scrollHeight
    })
    window.zero
      .startChat({
        requestId,
        conversationId: next.id,
        os: next.os,
        messages: history.map((msg) => ({ role: msg.role, content: msg.content, sent: msg.sent }))
      })
      .catch((err: unknown) => {
        if (streamRef.current?.requestId !== requestId) return
        const c = liveRef.current
        if (c) {
          const failed = { ...c, messages: c.messages.map((msg) => (msg.id === reply.id ? { ...msg, content: cleanIpcError(err), error: true } : msg)) }
          save(failed)
          setLive(null)
          setLoaded((prev) => (failed.id === currentRef.current ? failed : prev))
        }
        setStreamId(null)
      })
  }

  const stop = (): void => {
    const s = streamRef.current
    // The answer is coming in the main window: stop it there.
    if (!s) {
      if (otherBusy && currentId) void window.zero.stopChat(currentId)
      return
    }
    void window.zero.stopChat(s.requestId)
    setStreamId(null)
    const c = liveRef.current
    if (c) {
      save(c)
      setLive(null)
      setLoaded((prev) => (c.id === currentRef.current ? c : prev))
    }
  }

  // Like the main window: a new chat doesn't stop an answer that is still coming; it is saved when done.
  const newChat = (): void => {
    setShowList(false)
    showChat(null)
    setLoaded(null)
    setText('')
    inputRef.current?.focus()
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      send(text)
    }
  }

  // The shown chat is being answered in the main window.
  const otherBusy = !!currentId && busyChats.includes(currentId) && live?.id !== currentId
  const otherReplyId = otherBusy ? [...(conversation?.messages ?? [])].reverse().find((msg) => msg.role === 'assistant')?.id : undefined
  const replyId = streamId && live?.id === currentId ? streamId.messageId : otherReplyId
  const streaming = streamId !== null || otherBusy
  const streamingMsg = conversation?.messages.find((msg) => msg.id === replyId)
  const mood: Mood = cheer ? 'happy' : streaming ? (streamingMsg?.content ? 'talking' : 'thinking') : hover ? 'happy' : 'idle'
  const status = streaming ? (streamingMsg?.content ? 'Typing…' : 'Thinking…') : needsSetup ? 'Needs setup' : modelName ? `Ready · ${modelName}` : 'Ready'

  // ---------- Bubble ----------
  const bubbleDrag = useWindowDrag(() => void openPanel())
  const bubbleLook = useLook(56, 56)
  const headerDrag = useWindowDrag(() => undefined)
  const panelLook = useLook(42, 36)

  const origin = `${anchor.bottom ? 'bottom' : 'top'} ${anchor.right ? 'right' : 'left'}`
  const messages = conversation?.messages ?? []

  return (
    <div className="h-full w-full select-none overflow-hidden">
      <AnimatePresence>
        {view === 'bubble' && (
          <m.div
            key="bubble"
            className="flex h-full w-full items-center justify-center"
            initial={{ scale: 0.3, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.3, opacity: 0, transition: { duration: 0.12 } }}
            transition={{ type: 'spring', stiffness: 380, damping: 16 }}
            onHoverStart={() => setHover(true)}
            onHoverEnd={() => setHover(false)}
          >
            <m.div
              {...bubbleDrag.handlers}
              className="relative cursor-grab touch-none active:cursor-grabbing"
              title="Drag to move · Click to chat"
              // Stretch with the drag, then wobble back like jelly.
              animate={{
                skewX: -bubbleDrag.speed * 1.4,
                scaleX: 1 + Math.abs(bubbleDrag.speed) * 0.012,
                scaleY: bubbleDrag.dragging ? 0.94 : 1,
                y: bubbleDrag.dragging ? -4 : 0
              }}
              transition={{ type: 'spring', stiffness: 300, damping: bubbleDrag.dragging ? 20 : 7 }}
              whileHover={{ scale: 1.06 }}
              whileTap={{ scale: 0.92 }}
              style={{ transformOrigin: '50% 90%' }}
            >
              <Mascot size={78} mood={bubbleDrag.dragging ? 'happy' : mood} look={bubbleLook} />
              <AnimatePresence>
                {(unread || streaming) && (
                  <m.span
                    key="badge"
                    className="absolute right-0.5 top-2 flex h-4 w-4 items-center justify-center rounded-full border-2 border-ink-850 bg-accent shadow"
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    exit={{ scale: 0 }}
                  >
                    {streaming && <span className="absolute inset-0 animate-ping rounded-full bg-accent/60" />}
                  </m.span>
                )}
              </AnimatePresence>
            </m.div>
          </m.div>
        )}
      </AnimatePresence>

      <AnimatePresence onExitComplete={onPanelGone}>
        {view === 'panel' && (
          <m.section
            key="panel"
            aria-label="Zero mini chat"
            className="absolute inset-2 flex flex-col overflow-hidden rounded-[22px] border border-ink-600 bg-ink-900 shadow-[0_10px_30px_-8px_rgba(27,31,59,0.35)]"
            style={{ transformOrigin: origin }}
            initial={{ scale: 0.2, opacity: 0, borderRadius: 60 }}
            animate={{ scale: 1, opacity: 1, borderRadius: 22 }}
            exit={{ scale: 0.2, opacity: 0, transition: { duration: 0.18, ease: [0.4, 0, 1, 1] } }}
            transition={{ type: 'spring', stiffness: 360, damping: 30 }}
          >
            {/* Header: drag it to move the chat. */}
            <header
              {...headerDrag.handlers}
              className="relative flex h-[60px] shrink-0 cursor-grab touch-none items-center gap-2.5 border-b border-ink-700 bg-ink-850/70 pl-3 pr-2 active:cursor-grabbing"
            >
              <div className="-mb-1 -mt-1.5">
                <Mascot size={42} mood={mood} look={panelLook} shadow={false} />
              </div>
              <div className="min-w-0 flex-1 leading-tight">
                <div className="font-display text-[15px] font-semibold text-head">Zero</div>
                <div className="flex items-center gap-1.5 text-[11.5px] text-fog-400">
                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                      streaming ? 'animate-pulse bg-accent' : needsSetup ? 'bg-amber-500' : 'bg-emerald-500'
                    }`}
                  />
                  <span className="truncate">{status}</span>
                </div>
              </div>
              <HeaderButton
                title={showList ? 'Back to chat' : 'All chats'}
                onClick={() => {
                  if (!showList) reload()
                  setShowList(!showList)
                }}
              >
                {showList ? <ChatIcon width={16} height={16} /> : <ListIcon />}
              </HeaderButton>
              <HeaderButton title="New chat" onClick={newChat}>
                <PlusIcon width={16} height={16} />
              </HeaderButton>
              <HeaderButton title="Open in Zero" onClick={() => void window.zero.mini.openMain(currentId ?? undefined)}>
                <ExpandIcon />
              </HeaderButton>
              <HeaderButton title="Minimize (Esc)" onClick={collapse}>
                <MinimizeIcon />
              </HeaderButton>
              <HeaderButton title="Close mini chat" onClick={() => void window.zero.mini.close()}>
                <CloseIcon width={15} height={15} />
              </HeaderButton>
            </header>

            {/* Messages */}
            <div ref={scrollRef} className="mini-scroll min-h-0 flex-1 select-text overflow-y-auto px-4 py-4">
              {showList ? (
                <div aria-label="All chats">
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-fog-400">All chats ({chats.length})</p>
                    <button
                      type="button"
                      onClick={newChat}
                      className="flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] text-accent-soft transition hover:bg-accent/10"
                    >
                      <PlusIcon width={13} height={13} /> New chat
                    </button>
                  </div>
                  {chats.length === 0 ? (
                    <p className="mt-6 text-center text-[12.5px] text-fog-400">No saved chats yet. Ask something to start one.</p>
                  ) : (
                    <div className="space-y-1">
                      {[...chats]
                        .sort((a, b) => b.updatedAt - a.updatedAt)
                        .map((c, i) => (
                          <m.button
                            key={c.id}
                            type="button"
                            title={c.title}
                            onClick={() => openChat(c.id)}
                            className={`flex w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition ${
                              c.id === currentId
                                ? 'border-accent/50 bg-accent/10'
                                : 'border-transparent hover:border-ink-600 hover:bg-ink-850'
                            }`}
                            initial={{ opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: Math.min(i, 10) * 0.025 }}
                          >
                            <ChatIcon width={14} height={14} className="shrink-0 text-fog-400" />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[13px] text-head">{c.title}</span>
                              <span className="block text-[11px] text-fog-400">
                                {when(c.updatedAt)} · {Math.ceil(c.messages.length / 2)} {c.messages.length > 2 ? 'questions' : 'question'}
                              </span>
                            </span>
                            {busyChats.includes(c.id) && <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-accent" />}
                          </m.button>
                        ))}
                    </div>
                  )}
                </div>
              ) : needsSetup ? (
                <div className="flex h-full flex-col items-center justify-center text-center">
                  <Mascot size={84} mood="sleepy" />
                  <p className="mt-3 text-[14px] font-medium text-head">Zero needs an AI model first</p>
                  <p className="mt-1 text-[12.5px] text-fog-400">Choose one in the full app's settings.</p>
                  <button
                    type="button"
                    onClick={() => void window.zero.mini.openMain()}
                    className="mt-4 rounded-xl bg-accent px-4 py-2 text-[13px] font-medium text-white transition hover:bg-accent-soft active:scale-95"
                  >
                    Open Zero
                  </button>
                </div>
              ) : messages.length === 0 ? (
                <div className="flex h-full flex-col justify-end">
                  <m.p
                    className="font-display text-[19px] font-semibold leading-snug text-head"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.15 }}
                  >
                    Hi, I'm Zero.
                    <br />
                    <span className="text-fog-300">What's not working?</span>
                  </m.p>
                  <div className="mt-4 flex flex-col items-start gap-2">
                    {QUICK.map((q, i) => (
                      <m.button
                        key={q.label}
                        type="button"
                        onClick={() => {
                          if (q.prompt.endsWith(': ')) {
                            setText(q.prompt)
                            inputRef.current?.focus()
                          } else send(q.prompt)
                        }}
                        className="rounded-full border border-ink-600 bg-ink-850 px-3.5 py-1.5 text-[12.5px] text-fog-200 shadow-sm transition hover:-translate-y-0.5 hover:border-accent/50 hover:text-head"
                        initial={{ opacity: 0, x: -10 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: 0.25 + i * 0.07, type: 'spring', stiffness: 400, damping: 28 }}
                      >
                        {q.label}
                      </m.button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {messages.map((msg) =>
                    msg.role === 'user' ? (
                      <m.div
                        key={msg.id}
                        className="flex origin-bottom-right flex-col items-end"
                        initial={{ opacity: 0, y: 14, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        transition={{ type: 'spring', stiffness: 420, damping: 30 }}
                      >
                        <div className="max-w-[88%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-bubble px-3.5 py-2 text-[13.5px] text-white">
                          {msg.content}
                        </div>
                        <PastedCheck text={msg.content} />
                      </m.div>
                    ) : (
                      <m.div
                        key={msg.id}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.3 }}
                      >
                        {msg.error ? (
                          <div className="rounded-xl border border-red-400/30 bg-red-50 px-3 py-2.5 text-[12.5px] text-red-800">
                            <div className="flex items-center gap-1.5 font-medium text-red-700">
                              <WarningIcon width={14} height={14} /> Couldn't get a reply
                            </div>
                            <p className="mt-1 whitespace-pre-wrap">{msg.content}</p>
                          </div>
                        ) : msg.content ? (
                          <StreamingContext.Provider value={msg.id === replyId}>
                            <div className="mini-markdown">
                              <Markdown content={msg.content} streaming={msg.id === replyId} />
                            </div>
                          </StreamingContext.Provider>
                        ) : msg.id === replyId ? (
                          <Dots />
                        ) : (
                          <p className="text-[12.5px] italic text-fog-400">(stopped)</p>
                        )}
                      </m.div>
                    )
                  )}
                </div>
              )}
            </div>

            {/* Input */}
            <div className="shrink-0 px-3 pb-2.5 pt-1">
              <div className="flex items-end gap-2 rounded-2xl border border-ink-600 bg-ink-850 px-2.5 py-2 shadow-sm transition focus-within:border-accent/50 focus-within:shadow-md focus-within:shadow-accent/10">
                <textarea
                  ref={inputRef}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={onKeyDown}
                  rows={1}
                  disabled={!!needsSetup}
                  placeholder="Ask, or paste an error…"
                  className="max-h-[120px] flex-1 resize-none bg-transparent px-1 py-1 text-[13.5px] text-fog-100 placeholder:text-fog-400 focus:outline-none focus-visible:ring-0 disabled:cursor-not-allowed"
                />
                <AnimatePresence mode="popLayout" initial={false}>
                  {streaming ? (
                    <m.button
                      key="stop"
                      type="button"
                      onClick={stop}
                      title="Stop"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink-600 text-head transition hover:bg-ink-500"
                      initial={{ scale: 0, rotate: -90 }}
                      animate={{ scale: 1, rotate: 0 }}
                      exit={{ scale: 0 }}
                    >
                      <StopIcon width={14} height={14} />
                    </m.button>
                  ) : (
                    <m.button
                      key="send"
                      type="button"
                      onClick={() => send(text)}
                      disabled={!text.trim()}
                      title="Send (Enter)"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent text-white shadow-md shadow-accent/30 transition hover:bg-accent-soft disabled:bg-ink-600 disabled:text-fog-400 disabled:shadow-none"
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      exit={{ scale: 0 }}
                      whileTap={{ scale: 0.85 }}
                    >
                      <SendIcon width={15} height={15} />
                    </m.button>
                  )}
                </AnimatePresence>
              </div>
              <p className="mt-1.5 text-center text-[10.5px] text-fog-400">Zero never runs commands for you.</p>
            </div>
          </m.section>
        )}
      </AnimatePresence>
    </div>
  )
}
