import { useEffect, useRef, useState } from 'react'
import type { RepoContext } from '@shared/types'
import { CloseIcon, GithubIcon, RefreshIcon } from './icons'
import { ModalShell } from './motion'

interface Props {
  /** chat: attach to the current chat (and save). library: only save to "Saved repos". */
  mode: 'chat' | 'library'
  current?: RepoContext
  onClose: () => void
  onAttach: (repo: RepoContext) => void
  onDetach: () => void
}

function cleanError(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err)
  return message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

export default function RepoModal({ mode, current, onClose, onAttach, onDetach }: Props) {
  const [input, setInput] = useState(current?.url ?? '')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const load = async (): Promise<void> => {
    if (!input.trim() || loading) return
    setLoading(true)
    setError(null)
    try {
      onAttach(await window.zero.addRepo(input))
      onClose()
    } catch (err) {
      setError(cleanError(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <ModalShell label="Attach a GitHub repository" onClose={onClose}>
        <div className="flex items-center justify-between border-b border-ink-700 px-5 py-4">
          <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-head">
            <GithubIcon /> {mode === 'library' ? 'Save a GitHub repository' : 'GitHub repository'}
          </h2>
          <button type="button" onClick={onClose} className="rounded-md p-1 text-fog-400 hover:bg-ink-700 hover:text-head">
            <CloseIcon />
          </button>
        </div>

        <div className="space-y-4 px-5 py-5">
          <p className="text-sm text-fog-300">
            Paste the link to a public GitHub project. Zero reads its README and setup files, then you can ask about it in
            plain words, like <em className="text-fog-100">"how do I install this?"</em> or{' '}
            <em className="text-fog-100">"what does this tool do?"</em>
          </p>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              void load()
            }}
          >
            <input
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="https://github.com/owner/repository"
              className="flex-1 rounded-lg border border-ink-600 bg-ink-900 px-3 py-2 text-sm text-fog-100 placeholder:text-fog-400 focus:border-accent/60 focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white transition hover:bg-accent-soft disabled:opacity-50"
            >
              {loading && <RefreshIcon width={14} height={14} className="animate-spin" />}
              {loading ? 'Reading…' : current ? 'Reload' : mode === 'library' ? 'Save' : 'Attach'}
            </button>
          </form>

          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

          {current && (
            <div className="rounded-xl border border-ink-600 bg-ink-900 px-4 py-3 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="font-medium text-fog-100">{current.fullName}</span>
                <button type="button" onClick={onDetach} className="text-xs text-red-700 hover:underline">
                  Remove from this chat
                </button>
              </div>
              {current.description && <p className="mt-1 text-fog-300">{current.description}</p>}
              <p className="mt-2 text-xs text-fog-400">
                Read: {current.files.join(', ') || 'repository info only'} · {new Date(current.fetchedAt).toLocaleString()}
              </p>
            </div>
          )}

          <p className="text-xs text-fog-400">
            Public repositories only. The repo is saved to <strong className="text-fog-300">Saved repos</strong> in the
            sidebar: in any chat, just mention it by name (for example "how do I update sherlock?") and Zero will use it.
            Zero still never runs any commands.
          </p>
        </div>
    </ModalShell>
  )
}
