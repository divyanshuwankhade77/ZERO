import { createContext, useContext, useEffect, useState } from 'react'
import type { InstallCheck } from '@shared/types'
import { ShieldIcon, WarningIcon } from './icons'

/** The GitHub project attached to the open chat ("owner/repo"). */
export const RepoNameContext = createContext<string | undefined>(undefined)
/** True while the reply is still being written: commands may be incomplete. */
export const StreamingContext = createContext(false)

// Don't ask the package site again each time a chat is opened.
const cache = new Map<string, Promise<InstallCheck | null>>()

function check(code: string, repo?: string): Promise<InstallCheck | null> {
  const key = `${repo ?? ''}|${code}`
  let result = cache.get(key)
  if (!result) {
    result = window.zero.checkInstall(code, repo).catch(() => null)
    cache.set(key, result)
    // "Couldn't tell" may just mean offline: allow another try later.
    void result.then((r) => r?.status === 'unknown' && cache.delete(key))
  }
  return result
}

const LOOK = {
  verified: { box: 'border-emerald-300/60 bg-emerald-50 text-emerald-800', title: 'Package checked.' },
  unknown: { box: 'border-amber-300/60 bg-amber-50 text-amber-800', title: 'Not confirmed.' },
  other: { box: 'border-ink-700 bg-ink-800/60 text-fog-300', title: 'A separate tool.' },
  mismatch: { box: 'border-red-400/30 bg-red-50 text-red-800', title: "Don't run this: wrong package." },
  missing: { box: 'border-red-400/30 bg-red-50 text-red-800', title: "Don't run this: package not found." }
}

/** Tells the user whether an install command really belongs to the project they are asking about. */
export default function InstallBadge({ code }: { code: string }) {
  const repo = useContext(RepoNameContext)
  const streaming = useContext(StreamingContext)
  const [result, setResult] = useState<InstallCheck | null>(null)

  useEffect(() => {
    setResult(null)
    if (streaming) return
    let current = true
    void check(code, repo).then((r) => current && setResult(r))
    return () => {
      current = false
    }
  }, [code, repo, streaming])

  if (!result) return null
  const look = LOOK[result.status]
  const Icon = result.status === 'verified' || result.status === 'other' ? ShieldIcon : WarningIcon
  return (
    <div className={`flex animate-fade-in items-start gap-2 border-b px-3 py-2 text-xs ${look.box}`} role={result.status === 'verified' ? undefined : 'alert'}>
      <Icon width={15} height={15} className="mt-px shrink-0" />
      <span>
        <strong className="font-semibold">{look.title}</strong> {result.detail}
      </span>
    </div>
  )
}
