import type { SafetyReport } from '../lib/risk'
import { WarningIcon } from './icons'

const sentence = (reason: string): string => `This command ${reason}.`

/** The result of Zero's command safety checker, shown on a command block or under a pasted command. */
export default function SafetyNotice({ report, pasted = false }: { report: SafetyReport; pasted?: boolean }) {
  if (report.level === 'safe') return null
  if (report.level === 'danger') {
    return (
      <div className="bg-red-50">
      <div className="hazard" aria-hidden="true" />
      <div className="flex items-start gap-2 px-3 py-2.5 text-xs leading-5 text-red-800">
        <WarningIcon width={15} height={15} className="mt-0.5 shrink-0 text-red-600" />
        <div className="min-w-0">
          <strong className="font-semibold text-red-700">{pasted ? 'Zero safety check: dangerous command' : 'Dangerous command'}</strong>
          <ul className="mt-0.5 space-y-0.5">
            {report.danger.map((r) => (
              <li key={r}>{sentence(r)}</li>
            ))}
          </ul>
          <p className="mt-1 text-red-700">
            {pasted
              ? "Don't run it until you know exactly what it does. Zero will explain it."
              : 'Run it only if you understand every part, on your own machine or lab, with a backup.'}
          </p>
        </div>
      </div>
      </div>
    )
  }
  return (
    <div className="flex items-start gap-2 border-amber-300/60 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">
      <WarningIcon width={15} height={15} className="mt-0.5 shrink-0 text-amber-600" />
      <span>
        <strong className="font-semibold text-amber-800">{pasted ? 'Zero safety check: changes your system.' : 'Changes your system.'}</strong>{' '}
        {report.caution.map(sentence).join(' ')}
      </span>
    </div>
  )
}
