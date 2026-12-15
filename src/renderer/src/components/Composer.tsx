import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { SendIcon, StopIcon } from './icons'

interface Props {
  streaming: boolean
  onSend: (text: string) => void
  onStop: () => void
  focusKey: string
}

export default function Composer({ streaming, onSend, onStop, focusKey }: Props) {
  const [text, setText] = useState('')
  const ref = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    ref.current?.focus()
  }, [focusKey])

  // Grow with content, up to a limit.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`
  }, [text])

  const submit = (): void => {
    const value = text.trim()
    if (!value || streaming) return
    onSend(value)
    setText('')
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      submit()
    }
  }

  return (
    <div className="px-6 pb-4 pt-2">
      <div className="mx-auto max-w-3xl">
        <div className="composer relative flex items-end gap-2 rounded-2xl border border-ink-600 bg-ink-800 px-3 py-2.5 shadow-lg shadow-shade/[0.06] transition duration-300 focus-within:border-accent/50 focus-within:shadow-accent/10">
          {streaming && <span className="motion-decor beam" aria-hidden="true" />}
          <textarea
            ref={ref}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKeyDown}
            rows={1}
            placeholder="Ask anything, or paste a command's output…"
            className="max-h-60 flex-1 resize-none bg-transparent px-1 py-1.5 text-[15px] text-fog-100 placeholder:text-fog-400 focus:outline-none focus-visible:ring-0"
          />
          {streaming ? (
            <button
              type="button"
              onClick={onStop}
              className="flex h-9 w-9 shrink-0 animate-scale-in items-center justify-center rounded-xl bg-ink-600 text-head transition hover:bg-ink-500 active:scale-95"
              title="Stop generating"
            >
              <StopIcon />
            </button>
          ) : (
            <button
              type="button"
              onClick={submit}
              disabled={!text.trim()}
              className="group flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent text-white transition duration-200 hover:-translate-y-0.5 hover:bg-accent-soft hover:shadow-lg hover:shadow-accent/30 active:translate-y-0 active:scale-95 disabled:translate-y-0 disabled:cursor-not-allowed disabled:bg-ink-600 disabled:text-fog-400 disabled:shadow-none"
              title="Send (Enter)"
            >
              <SendIcon key="send" className="transition-transform duration-200 group-hover:-translate-y-0.5 group-disabled:translate-y-0" />
            </button>
          )}
        </div>
        <p className="mt-2 text-center text-[11.5px] text-fog-400">
          Zero never runs commands for you. Use it only on systems you own or may test.
        </p>
      </div>
    </div>
  )
}
