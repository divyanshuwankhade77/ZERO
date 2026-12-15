import { m as motion } from 'motion/react'
import { useEffect, useMemo, useRef } from 'react'
import type { ChatMessage } from '@shared/types'
import logo from '../assets/logo.png'
import { checkMessage } from '../lib/risk'
import Markdown from './Markdown'
import SafetyNotice from './SafetyNotice'
import { WarningIcon } from './icons'
import { StreamingContext } from './InstallBadge'
import { EASE, SPRING, Thinking } from './motion'

/** A dangerous command the user pasted gets a warning right away, before the AI answers. */
function PastedCommandCheck({ text }: { text: string }) {
  const report = useMemo(() => checkMessage(text), [text])
  if (report.level !== 'danger') return null
  return (
    <div className="w-full max-w-md overflow-hidden rounded-xl border border-red-400/40">
      <SafetyNotice report={report} pasted />
    </div>
  )
}

interface Props {
  messages: ChatMessage[]
  streamingMessageId: string | null
  onOpenSettings: () => void
}

export default function MessageList({ messages, streamingMessageId, onOpenSettings }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const stickToBottom = useRef(true)

  const onScroll = (): void => {
    const el = scrollRef.current
    if (!el) return
    stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
  }

  // Follow the reply as it streams, unless the user scrolled up to read.
  useEffect(() => {
    const el = scrollRef.current
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight
  }, [messages])

  return (
    <div ref={scrollRef} onScroll={onScroll} className="flex-1 overflow-y-auto">
      <div className="mx-auto max-w-3xl space-y-7 px-6 py-8">
        {messages.map((m) =>
          m.role === 'user' ? (
            <motion.div
              key={m.id}
              className="flex origin-bottom-right justify-end"
              initial={{ opacity: 0, y: 26, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={SPRING}
            >
              <div className="flex max-w-[85%] flex-col items-end gap-2">
                <div className="max-w-full whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-bubble px-4 py-2.5 text-[15px] text-white shadow-md shadow-shade/15">
                  {m.content}
                </div>
                <PastedCommandCheck text={m.content} />
              </div>
            </motion.div>
          ) : (
            <motion.div
              key={m.id}
              className="flex gap-3.5"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: EASE }}
            >
              <div className="relative mt-0.5 h-7 w-7 shrink-0">
                {m.id === streamingMessageId && (
                  <div className="motion-decor orb-ring orb-ring-sm absolute -inset-[5px] animate-orbit-fast" />
                )}
                <img src={logo} alt="" className="relative h-7 w-7 rounded-lg" />
              </div>
              <div className="min-w-0 flex-1">
                {m.error ? (
                  <div className="rounded-xl border border-red-400/30 bg-red-50 px-4 py-3 text-sm text-red-800">
                    <div className="flex items-center gap-2 font-medium text-red-700">
                      <WarningIcon width={16} height={16} /> Couldn't get a reply
                    </div>
                    <p className="mt-1.5 whitespace-pre-wrap text-red-800">{m.content}</p>
                    <button
                      type="button"
                      onClick={onOpenSettings}
                      className="mt-2.5 rounded-md border border-red-300 px-2.5 py-1 text-xs text-red-800 transition hover:bg-red-50"
                    >
                      Open settings
                    </button>
                  </div>
                ) : m.content ? (
                  <StreamingContext.Provider value={m.id === streamingMessageId}>
                    <Markdown content={m.content} streaming={m.id === streamingMessageId} />
                  </StreamingContext.Provider>
                ) : m.id === streamingMessageId ? (
                  <Thinking />
                ) : (
                  <p className="text-sm italic text-fog-400">(stopped)</p>
                )}
              </div>
            </motion.div>
          )
        )}
      </div>
    </div>
  )
}
