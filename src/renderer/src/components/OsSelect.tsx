import { OS_OPTIONS, type TargetOS } from '@shared/types'

interface Props {
  value: TargetOS
  onChange: (os: TargetOS) => void
}

export default function OsSelect({ value, onChange }: Props) {
  const host = window.zero.hostOs
  return (
    <label
      title="Zero picks this by itself. Change it if you need help with another computer."
      className="flex items-center gap-2 text-xs text-fog-400"
    >
      Operating system
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as TargetOS)}
        className="rounded-lg border border-ink-600 bg-ink-800 px-2.5 py-1.5 text-[13px] text-fog-100 transition hover:border-ink-500 focus:border-accent/60 focus:outline-none"
      >
        {OS_OPTIONS.filter((o) => o.value !== 'unknown' || host === 'unknown').map((o) => (
          <option key={o.value} value={o.value}>
            {o.value === 'unknown' ? 'Not set (Zero will ask)' : o.value === host ? `${o.label} (this computer)` : o.label}
          </option>
        ))}
      </select>
    </label>
  )
}
