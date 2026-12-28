import { useEffect, useMemo, useState } from 'react'
import { blockKind, checkCommand, shellLabel } from '../lib/risk'
import InstallBadge from './InstallBadge'
import SafetyNotice from './SafetyNotice'
import { CheckIcon, CopyIcon, TerminalIcon, WarningIcon } from './icons'

interface Props {
  lang: string
  code: string
}

const SAFE = { level: 'safe', danger: [], caution: [], safer: [] } as const

export default function CommandBlock({ lang, code }: Props) {
  const [copied, setCopied] = useState(false)
  // Dangerous commands need a second click to copy, so they are never copied by accident.
  const [armed, setArmed] = useState(false)
  const kind = blockKind(lang)
  const safety = useMemo(() => (kind === 'command' ? checkCommand(code) : SAFE), [kind, code])
  const danger = safety.level === 'danger'

  useEffect(() => {
    if (!armed) return
    const t = window.setTimeout(() => setArmed(false), 4000)
    return () => window.clearTimeout(t)
  }, [armed])

  const copy = async (): Promise<void> => {
    if (danger && !armed) {
      setArmed(true)
      return
    }
    setArmed(false)
    await window.zero.copyText(code)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1600)
  }

  const label = kind === 'output' ? 'Example output' : kind === 'command' ? shellLabel(lang) : lang
  const border = danger
    ? 'border-red-400/50'
    : safety.level === 'caution'
      ? 'border-[#dc2626] shadow-[0_0_0_1px_#dc2626]'
      : kind === 'output'
        ? 'border-ink-600'
        : 'border-term-edge'

  return (
    <div
      className={`not-prose animate-fade-up overflow-hidden rounded-xl border ${border} ${
        kind === 'output'
          ? 'bg-ink-850'
          : `bg-term shadow-md shadow-shade/10 transition duration-300 hover:shadow-lg hover:shadow-accent/15 ${safety.level === 'safe' ? 'hover:border-accent/60' : ''}`
      }`}
    >
      <div
        className={`relative flex items-center justify-between gap-3 overflow-hidden border-b px-3 py-1.5 text-xs ${
          kind === 'output' ? 'border-ink-700 bg-ink-950 text-fog-400' : 'border-term-line bg-term-head text-term-dim'
        }`}
      >
        {kind === 'command' && (
          // one-time light scan across the header when the command appears
          <span className="motion-decor pointer-events-none absolute inset-y-0 left-0 w-full animate-scan bg-gradient-to-r from-transparent via-accent/30 to-transparent" />
        )}
        <span className="flex items-center gap-1.5 font-medium">
          {kind === 'command' && <TerminalIcon width={14} height={14} className="text-accent" />}
          {label}
        </span>
        <button
          type="button"
          onClick={copy}
          className={`relative flex items-center gap-1.5 rounded-md px-2 py-1 transition active:scale-95 ${
            armed ? 'bg-red-500/20 text-red-200 hover:bg-red-500/30' : kind === 'output' ? 'text-fog-300 hover:bg-ink-700 hover:text-head' : 'text-term-dim hover:bg-white/10 hover:text-white'
          }`}
          title={danger ? 'Dangerous command: click twice to copy' : 'Copy to clipboard'}
        >
          {copied ? (
            <>
              <CheckIcon width={14} height={14} className="animate-pop text-emerald-400" />
              <span className="animate-fade-in text-emerald-300">Copied</span>
            </>
          ) : armed ? (
            <>
              <WarningIcon width={14} height={14} className="text-red-400" /> Click again to copy
            </>
          ) : (
            <>
              <CopyIcon width={14} height={14} /> {kind === 'command' ? 'Copy command' : 'Copy'}
            </>
          )}
        </button>
      </div>

      {safety.level !== 'safe' && (
        <div className="border-b border-inherit">
          <SafetyNotice report={safety} />
        </div>
      )}

      {kind === 'command' && <InstallBadge code={code} />}

      <pre
        className={`overflow-x-auto px-4 py-3 font-mono text-[13.5px] leading-6 ${
          kind === 'output' ? 'text-fog-300' : 'text-term-text'
        }`}
      >
        <code>{code}</code>
      </pre>
    </div>
  )
}
