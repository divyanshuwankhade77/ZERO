import { AnimatePresence, m } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ChatMessage, Conversation, PublicSettings, RepoContext, TargetOS } from '@shared/types'
import { findGithubRepo } from '@shared/types'
import RepoModal from './components/RepoModal'
import Splash from './components/Splash'
import Aurora from './components/Aurora'
import { ChatIcon, CloseIcon, GithubIcon, RefreshIcon } from './components/icons'
import Sidebar from './components/Sidebar'
import MessageList from './components/MessageList'
import Composer from './components/Composer'
import EmptyState from './components/EmptyState'
import SettingsModal from './components/SettingsModal'
import ConfirmModal, { type ConfirmRequest } from './components/ConfirmModal'
import { RepoNameContext } from './components/InstallBadge'
import OsSelect from './components/OsSelect'
import { EASE, SPRING } from './components/motion'
import { newId, titleFrom } from './lib/util'
import { osForMessage } from './lib/osDetect'
import { matchRepo } from './lib/repoMatch'

interface ActiveStream {
  requestId: string
  conversationId: string
  messageId: string
  userMessageId: string
}

function cleanIpcError(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err)
  return message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

export default function App() {
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [draftOs, setDraftOs] = useState<TargetOS>(window.zero.hostOs)
  const [settings, setSettings] = useState<PublicSettings | null>(null)
  const [ready, setReady] = useState(false) // startup animation finished
  const onSplashDone = useCallback(() => setReady(true), [])
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null)
  const closeConfirm = useCallback(() => setConfirm(null), [])
  const [showSettings, setShowSettings] = useState(false)
  const [stream, setStreamState] = useState<ActiveStream | null>(null)
  const [draftRepo, setDraftRepo] = useState<RepoContext | undefined>(undefined)
  const [showRepo, setShowRepo] = useState(false)
  const [repoLoading, setRepoLoading] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ text: string; kind: 'info' | 'warn' } | null>(null)
  const [savedRepos, setSavedRepos] = useState<RepoContext[]>([])
  const [repoModalMode, setRepoModalMode] = useState<'chat' | 'library'>('chat')
  /** Chats getting an answer right now, in either window. */
  const [busyChats, setBusyChats] = useState<string[]>([])

  // Refs mirror state for use inside IPC event handlers.
  const streamRef = useRef<ActiveStream | null>(null)
  const conversationsRef = useRef<Conversation[]>([])
  const dirty = useRef(new Set<string>())
  conversationsRef.current = conversations

  const setStream = (value: ActiveStream | null): void => {
    streamRef.current = value
    setStreamState(value)
  }

  // ---------- Loading ----------
  useEffect(() => {
    void (async () => {
      const [list, repos] = await Promise.all([window.zero.listConversations(), window.zero.listRepos()])
      setConversations(list)
      // Repos attached to older chats become saved repos too.
      let library = repos
      for (const c of list) {
        if (c.repo && !library.some((r) => r.fullName.toLowerCase() === c.repo!.fullName.toLowerCase())) {
          library = await window.zero.saveRepo(c.repo)
        }
      }
      setSavedRepos(library)
      setSavedRepos(await window.zero.refreshRepos())
    })()
    void window.zero.getSettings().then((s) => {
      setSettings(s)
      if (!s.ready) setShowSettings(true)
    })
  }, [])

  // The mini chat saved a chat: reload the list, keeping chats this window is still changing.
  useEffect(() => {
    const offChanged = window.zero.onConversationsChanged(() => {
      void window.zero.listConversations().then((list) => {
        setConversations((prev) => {
          const busy = new Map(
            prev.filter((c) => dirty.current.has(c.id) || streamRef.current?.conversationId === c.id).map((c) => [c.id, c])
          )
          const merged = list.map((c) => busy.get(c.id) ?? c)
          for (const c of busy.values()) if (!list.some((l) => l.id === c.id)) merged.push(c)
          return merged
        })
      })
    })
    // The mini chat opened a chat, or started a new one: show the same.
    const offCurrent = window.zero.onCurrentChat((id) => {
      if (id === null) {
        newChatRef.current()
        return
      }
      setActiveId(id)
      void window.zero.listConversations().then((list) => {
        const found = list.find((c) => c.id === id)
        if (!found) return // not saved yet: it arrives with the next change
        setConversations((prev) =>
          prev.some((c) => c.id === id) ? prev.map((c) => (c.id === id && !dirty.current.has(id) ? found : c)) : [found, ...prev]
        )
      })
    })
    const offBusy = window.zero.onBusyChats(setBusyChats)
    void window.zero.getBusyChats().then(setBusyChats)
    // Opened from the mini chat: start on the chat it shows.
    void window.zero.getCurrentChat().then((id) => {
      if (id) setActiveId(id)
      synced.current = true
    })
    return () => {
      offChanged()
      offCurrent()
      offBusy()
    }
  }, [])

  // Tell the mini chat which chat is open here.
  const synced = useRef(false)
  useEffect(() => {
    if (synced.current) void window.zero.setCurrentChat(activeId)
  }, [activeId])

  // ---------- Saving (debounced, only conversations that changed) ----------
  const flush = useCallback((): void => {
    for (const id of dirty.current) {
      const conversation = conversationsRef.current.find((c) => c.id === id)
      if (conversation) void window.zero.saveConversation(conversation)
    }
    dirty.current.clear()
  }, [])

  useEffect(() => {
    if (dirty.current.size === 0) return
    const timer = window.setTimeout(flush, 400)
    return () => window.clearTimeout(timer)
  }, [conversations, flush])

  useEffect(() => {
    window.addEventListener('beforeunload', flush)
    return () => window.removeEventListener('beforeunload', flush)
  }, [flush])

  const updateConversation = useCallback((id: string, change: (c: Conversation) => Conversation): void => {
    dirty.current.add(id)
    setConversations((prev) => prev.map((c) => (c.id === id ? change(c) : c)))
  }, [])

  const updateMessage = useCallback(
    (conversationId: string, messageId: string, change: (m: ChatMessage) => ChatMessage): void => {
      updateConversation(conversationId, (c) => ({
        ...c,
        messages: c.messages.map((m) => (m.id === messageId ? change(m) : m))
      }))
    },
    [updateConversation]
  )

  const failStream = useCallback(
    (s: ActiveStream, message: string): void => {
      updateConversation(s.conversationId, (c) => {
        const target = c.messages.find((m) => m.id === s.messageId)
        if (target && !target.content) {
          return {
            ...c,
            messages: c.messages.map((m) => (m.id === s.messageId ? { ...m, content: message, error: true } : m))
          }
        }
        // Part of the answer already arrived: keep it and add the error below.
        const errorMessage: ChatMessage = { id: newId(), role: 'assistant', content: message, error: true, createdAt: Date.now() }
        return { ...c, messages: [...c.messages, errorMessage] }
      })
    },
    [updateConversation]
  )

  // ---------- Streaming events from the main process ----------
  useEffect(() => {
    return window.zero.onChatEvent((event) => {
      const s = streamRef.current
      if (!s || event.requestId !== s.requestId) return
      if (event.type === 'sent') {
        updateMessage(s.conversationId, s.userMessageId, (m) => ({ ...m, sent: event.text }))
      } else if (event.type === 'delta') {
        updateMessage(s.conversationId, s.messageId, (m) => ({ ...m, content: m.content + event.text }))
      } else if (event.type === 'done') {
        updateConversation(s.conversationId, (c) => ({ ...c, updatedAt: Date.now() }))
        setStream(null)
      } else {
        failStream(s, event.message)
        setStream(null)
      }
    })
  }, [updateConversation, updateMessage, failStream])

  // ---------- Actions ----------
  const active = useMemo(() => conversations.find((c) => c.id === activeId) ?? null, [conversations, activeId])

  // Chats from older versions may have no system saved: show this computer's.
  const currentOs = active && active.os !== 'unknown' ? active.os : active ? window.zero.hostOs : draftOs

  const currentRepo = active ? active.repo : draftRepo

  const rememberRepo = (repo: RepoContext): void => {
    setSavedRepos((prev) =>
      [...prev.filter((r) => r.fullName.toLowerCase() !== repo.fullName.toLowerCase()), repo].sort((a, b) =>
        a.fullName.localeCompare(b.fullName)
      )
    )
  }

  const forgetRepo = (fullName: string): void => {
    setConfirm({
      title: 'Remove saved repo?',
      message: `${fullName} will be removed from your saved repos. Chats that used it keep their copy.`,
      confirmLabel: 'Remove',
      onConfirm: () => void window.zero.removeRepo(fullName).then(setSavedRepos)
    })
  }

  /** Start a new chat about a saved repo. */
  const openRepoChat = (repo: RepoContext): void => {
    setActiveId(null)
    setDraftRepo(repo)
    setNotice(null)
    void window.zero.warmup({ os: draftOs, repo: { fullName: repo.fullName, url: repo.url, context: repo.context } })
  }

  const attachRepo = (repo: RepoContext | undefined): void => {
    if (repo) rememberRepo(repo)
    if (active) updateConversation(active.id, (c) => ({ ...c, repo }))
    else setDraftRepo(repo)
    if (repo) {
      void window.zero.warmup({
        os: currentOs,
        repo: { fullName: repo.fullName, url: repo.url, context: repo.context }
      })
    }
  }

  const send = async (text: string): Promise<void> => {
    if (streamRef.current || repoLoading || otherBusy) return
    setNotice(null)

    // Prefer the saved copy of the attached repo: it may be newer than the one stored in an old chat.
    let repo = currentRepo && (savedRepos.find((r) => r.fullName === currentRepo.fullName) ?? currentRepo)
    const linked = findGithubRepo(text)
    if (linked && !repo) {
      // A GitHub link in the message: use the saved copy, or read it and save it to the library.
      // (Links inside pasted command output never replace an attached repo; use the header button for that.)
      const saved = savedRepos.find((r) => r.fullName.toLowerCase() === linked.toLowerCase())
      if (saved) {
        repo = saved
      } else {
        setRepoLoading(linked)
        try {
          repo = await window.zero.addRepo(linked)
          rememberRepo(repo)
          setNotice({ text: `Saved ${repo.fullName} to your repos. Mention "${repo.fullName.split('/')[1]}" in any chat to use it.`, kind: 'info' })
        } catch (err) {
          setNotice({ text: `Couldn't read ${linked}: ${cleanIpcError(err)}`, kind: 'warn' })
        } finally {
          setRepoLoading(null)
        }
      }
    } else if (!linked) {
      // The message names one of the saved repos ("how do I update sherlock?"): answer from it.
      const matched = matchRepo(text, savedRepos)
      if (matched && matched.fullName !== repo?.fullName) {
        repo = matched
        setNotice({ text: `Using your saved repo ${matched.fullName}.`, kind: 'info' })
      }
    }
    if (streamRef.current) return

    const now = Date.now()
    // Chats started from a link are titled after the repo, e.g. "subfinder: how do I install it?"
    const withoutLink = text.replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim()
    const base: Conversation = active ? { ...active } : {
      id: newId(),
      title:
        linked && repo
          ? withoutLink.length < 3
            ? repo.fullName
            : titleFrom(`${repo.fullName.split('/')[1]}: ${withoutLink}`)
          : titleFrom(text),
      os: draftOs,
      osAuto: draftOs === window.zero.hostOs,
      messages: [],
      createdAt: now,
      updatedAt: now
    }
    if (repo) base.repo = repo
    // Zero picked the system: follow the user if this message is clearly about another one.
    if (base.os === 'unknown') base.osAuto = true
    base.os = osForMessage(base, text, window.zero.hostOs)
    const userMessage: ChatMessage = { id: newId(), role: 'user', content: text, createdAt: now }
    const assistantMessage: ChatMessage = { id: newId(), role: 'assistant', content: '', createdAt: now }
    const history = [...base.messages.filter((m) => !m.error && m.content.trim()), userMessage]
    const updated: Conversation = {
      ...base,
      messages: [...base.messages, userMessage, assistantMessage],
      updatedAt: now
    }

    dirty.current.add(updated.id)
    setConversations((prev) => [updated, ...prev.filter((c) => c.id !== updated.id)])
    setActiveId(updated.id)

    void window.zero.setCurrentChat(updated.id)
    const s: ActiveStream = {
      requestId: newId(),
      conversationId: updated.id,
      messageId: assistantMessage.id,
      userMessageId: userMessage.id
    }
    setStream(s)
    window.zero
      .startChat({
        requestId: s.requestId,
        conversationId: updated.id,
        os: updated.os,
        messages: history.map((m) => ({ role: m.role, content: m.content, sent: m.sent })),
        repo: updated.repo
          ? {
              fullName: updated.repo.fullName,
              url: updated.repo.url,
              context: updated.repo.context,
              installHint: updated.repo.installHint,
              installCheck: updated.repo.installCheck
            }
          : undefined
      })
      .catch((err: unknown) => {
        if (streamRef.current?.requestId !== s.requestId) return
        failStream(s, cleanIpcError(err))
        setStream(null)
      })
  }

  const stop = (): void => {
    const s = streamRef.current
    if (!s) return
    void window.zero.stopChat(s.requestId)
    updateConversation(s.conversationId, (c) => ({ ...c, updatedAt: Date.now() }))
    setStream(null)
  }

  const newChat = (): void => {
    setActiveId(null)
    // Keep a system the user chose; otherwise go back to this computer.
    if (active) setDraftOs(active.os === 'unknown' || active.osAuto ? window.zero.hostOs : active.os)
    setDraftRepo(undefined)
    setNotice(null)
  }
  const newChatRef = useRef(newChat)
  newChatRef.current = newChat

  // The open chat is being answered in the mini chat: show it thinking, and don't send a second question.
  const otherBusy = !!active && busyChats.includes(active.id) && stream?.conversationId !== active.id
  const otherReplyId = otherBusy ? [...active.messages].reverse().find((m) => m.role === 'assistant')?.id ?? null : null

  const remove = (id: string): void => {
    const conversation = conversations.find((c) => c.id === id)
    setConfirm({
      title: 'Delete chat?',
      message: `"${conversation?.title ?? 'This conversation'}" will be deleted. This can't be undone.`,
      confirmLabel: 'Delete',
      onConfirm: () => {
        if (streamRef.current?.conversationId === id) stop()
        dirty.current.delete(id)
        setConversations((prev) => prev.filter((c) => c.id !== id))
        void window.zero.deleteConversation(id)
        if (activeId === id) setActiveId(null)
      }
    })
  }

  const changeOs = (os: TargetOS): void => {
    if (active) updateConversation(active.id, (c) => ({ ...c, os, osAuto: os === window.zero.hostOs }))
    else setDraftOs(os)
  }

  const sorted = useMemo(() => [...conversations].sort((a, b) => b.updatedAt - a.updatedAt), [conversations])

  return (
    <div className="flex h-full">
      <Splash onDone={onSplashDone} />
      <Sidebar
        conversations={sorted}
        activeId={activeId}
        streamingId={stream?.conversationId ?? null}
        settings={settings}
        onSelect={setActiveId}
        onNew={newChat}
        onDelete={remove}
        onOpenSettings={() => setShowSettings(true)}
        onPickTheme={(theme) => void window.zero.updateSettings({ theme }).then(setSettings)}
        savedRepos={savedRepos}
        activeRepoName={currentRepo?.fullName ?? null}
        onOpenRepo={openRepoChat}
        onRemoveRepo={forgetRepo}
        onAddRepo={() => {
          setRepoModalMode('library')
          setShowRepo(true)
        }}
      />

      <main className="relative isolate flex min-w-0 flex-1 flex-col bg-ink-900">
        <Aurora grid={!active || active.messages.length === 0} paused={stream !== null} />
        <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-ink-700 px-6">
          <m.h2
            key={active?.id ?? 'new'}
            initial={{ opacity: 0, y: 8, filter: 'blur(6px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            transition={{ duration: 0.35, ease: EASE }}
            className="truncate text-[15px] font-medium text-fog-100"
          >
            {active?.title ?? 'New chat'}
          </m.h2>
          <div className="flex shrink-0 items-center gap-3">
            <button
              type="button"
              // Re-mounts when the repo changes, so the chip glows briefly when a repo is picked up.
              key={currentRepo?.fullName ?? repoLoading ?? 'none'}
              onClick={() => {
                setRepoModalMode('chat')
                setShowRepo(true)
              }}
              title={currentRepo ? `${currentRepo.fullName}: click to reload or remove` : 'Ask about a GitHub project'}
              className={`flex max-w-[260px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[13px] transition ${
                currentRepo || repoLoading
                  ? 'animate-chip-glow border-accent/50 bg-accent/10 text-accent-soft hover:bg-accent/20'
                  : 'border-ink-600 bg-ink-800 text-fog-200 hover:border-ink-500'
              }`}
            >
              {repoLoading ? (
                <RefreshIcon width={14} height={14} className="shrink-0 animate-spin" />
              ) : (
                <GithubIcon width={15} height={15} className="shrink-0" />
              )}
              <span className="truncate">
                {repoLoading ? `Reading ${repoLoading}…` : currentRepo ? currentRepo.fullName : 'GitHub repo'}
              </span>
            </button>
            <OsSelect value={currentOs} onChange={changeOs} />
            <button
              type="button"
              onClick={() => void window.zero.mini.open()}
              title="Open the mini chat: a small Zero you can drag anywhere on screen"
              className="flex items-center gap-1.5 rounded-lg border border-ink-600 bg-ink-800 px-2.5 py-1.5 text-[13px] text-fog-200 transition hover:-translate-y-0.5 hover:border-accent/50 hover:text-head active:translate-y-0"
            >
              <ChatIcon width={15} height={15} className="shrink-0" />
              Mini chat
            </button>
          </div>
        </header>

        {active && active.messages.length > 0 ? (
          <RepoNameContext.Provider value={active.repo?.fullName}>
          <MessageList
            key={active.id}
            messages={active.messages}
            streamingMessageId={stream?.conversationId === active.id ? stream.messageId : otherReplyId}
            onOpenSettings={() => setShowSettings(true)}
          />
          </RepoNameContext.Provider>
        ) : (
          <div className="flex-1 overflow-y-auto">
            {ready && <EmptyState
              key={currentRepo?.fullName ?? 'home'}
              settings={settings}
              repo={currentRepo}
              onPick={(t) => void send(t)}
              onOpenSettings={() => setShowSettings(true)}
            />}
          </div>
        )}

        <AnimatePresence mode="popLayout">
        {notice && (
          <m.div
            key={notice.text}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={SPRING}
            className={`mx-auto -mb-1 mt-2 flex w-full max-w-3xl items-start justify-between gap-3 rounded-lg border px-3 py-2 text-[13px] ${
              notice.kind === 'warn'
                ? 'border-amber-400/30 bg-amber-50 text-amber-800'
                : 'border-accent/30 bg-accent/[0.07] text-fog-200'
            }`}
          >
            <span className="flex items-center gap-2">
              {notice.kind === 'info' && <GithubIcon width={14} height={14} className="shrink-0 text-accent-soft" />}
              {notice.text}
            </span>
            <button type="button" onClick={() => setNotice(null)} className="text-fog-400 hover:text-head">
              <CloseIcon width={14} height={14} />
            </button>
          </m.div>
        )}
        </AnimatePresence>

        <Composer
          streaming={stream !== null || repoLoading !== null || otherBusy}
          onSend={(t) => void send(t)}
          onStop={() => (otherBusy && active ? void window.zero.stopChat(active.id) : stop())}
          focusKey={activeId ?? 'new'}
        />
      </main>

      <AnimatePresence>
        {confirm && <ConfirmModal key="confirm" request={confirm} onClose={closeConfirm} />}
      </AnimatePresence>

      <AnimatePresence>
      {showSettings && settings && (
        <SettingsModal settings={settings} onClose={() => setShowSettings(false)} onSaved={setSettings} />
      )}
      </AnimatePresence>

      <AnimatePresence>
      {showRepo && (
        <RepoModal
          mode={repoModalMode}
          current={repoModalMode === 'chat' ? currentRepo : undefined}
          onClose={() => setShowRepo(false)}
          onAttach={(repo) => (repoModalMode === 'chat' ? attachRepo(repo) : rememberRepo(repo))}
          onDetach={() => {
            attachRepo(undefined)
            setShowRepo(false)
          }}
        />
      )}
      </AnimatePresence>
    </div>
  )
}
