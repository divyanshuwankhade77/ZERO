import { useEffect, useState, type MouseEvent, type ReactNode } from 'react'
import { m } from 'motion/react'

export const EASE = [0.16, 1, 0.3, 1] as const
export const SPRING = { type: 'spring', stiffness: 420, damping: 34 } as const

/** Headline whose words come into focus one after another. */
export function BlurText({ text, className = '' }: { text: string; className?: string }) {
  return (
    <h1 className={className} aria-label={text}>
      {text.split(' ').map((word, i) => (
        <m.span
          key={`${word}-${i}`}
          aria-hidden="true"
          className="inline-block whitespace-pre"
          initial={{ opacity: 0, y: 14, filter: 'blur(10px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          transition={{ delay: 0.12 + i * 0.07, duration: 0.6, ease: EASE }}
        >
          {word + ' '}
        </m.span>
      ))}
    </h1>
  )
}

/** Start-screen logo: a slowly turning ring of light; the tile tilts towards the pointer. */
export function LogoOrb() {
  const [tilt, setTilt] = useState({ x: 0, y: 0 })
  const onMove = (e: MouseEvent<HTMLDivElement>): void => {
    const box = e.currentTarget.getBoundingClientRect()
    setTilt({ x: (e.clientX - box.left) / box.width - 0.5, y: (e.clientY - box.top) / box.height - 0.5 })
  }
  return (
    <m.div
      className="relative p-5"
      style={{ perspective: 600 }}
      onMouseMove={onMove}
      onMouseLeave={() => setTilt({ x: 0, y: 0 })}
      initial={{ opacity: 0, scale: 0.7 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ type: 'spring', stiffness: 180, damping: 18 }}
    >
      <div className="motion-decor soft-glow absolute -inset-16 animate-glow" />
      <div className="motion-decor pointer-events-none absolute inset-0 m-auto h-[84px] w-[84px]">
        <span className="logo-wave" />
        <span className="logo-wave" style={{ animationDelay: '2.6s' }} />
        <span className="logo-wave" style={{ animationDelay: '3.8s' }} />
      </div>
      <Orbits />
      <m.div
        className="logo-float relative"
        animate={{ rotateX: tilt.y * -32, rotateY: tilt.x * 32 }}
        transition={{ type: 'spring', stiffness: 200, damping: 15 }}
        whileTap={{ scale: 0.9 }}
      >
        <LiveLogo />
      </m.div>
    </m.div>
  )
}

/** Two tilted orbits around the logo with signal dots travelling along them. */
function Orbits() {
  const a = 'M 20,100 a 80,34 0 1,0 160,0 a 80,34 0 1,0 -160,0'
  const b = 'M 34,100 a 66,28 0 1,1 132,0 a 66,28 0 1,1 -132,0'
  return (
    <m.svg
      viewBox="0 0 200 200"
      className="motion-decor pointer-events-none absolute left-1/2 top-1/2 h-[210px] w-[210px] -translate-x-1/2 -translate-y-1/2"
      aria-hidden="true"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ delay: 1.2, duration: 0.8 }}
    >
      <g transform="rotate(-24 100 100)">
        <path d={a} fill="none" stroke="#ff5b2e" strokeOpacity="0.28" strokeWidth="1" strokeDasharray="2 4" />
        <circle r="3.5" fill="#ff5b2e">
          <animateMotion dur="7s" repeatCount="indefinite" path={a} />
        </circle>
        <circle r="2" fill="#ff5b2e" opacity="0.5">
          <animateMotion dur="7s" begin="-0.25s" repeatCount="indefinite" path={a} />
        </circle>
      </g>
      <g transform="rotate(32 100 100)">
        <path d={b} fill="none" className="stroke-fog-100" strokeOpacity="0.2" strokeWidth="1" strokeDasharray="2 4" />
        <circle r="3" className="fill-fog-100">
          <animateMotion dur="9s" begin="-3s" repeatCount="indefinite" path={b} />
        </circle>
      </g>
    </m.svg>
  )
}

const SLASH = '44,192 60,156 212,82 196,122'

/** The Zero mark drawn live: the ring draws itself, the slash cuts in,
 *  and a light sweeps across every few seconds. */
function LiveLogo() {
  return (
    <svg viewBox="0 0 256 256" className="h-[84px] w-[84px] drop-shadow-xl" role="img" aria-label="Zero">
      <defs>
        <linearGradient id="zl-tile" x1="0" y1="0" x2="0.35" y2="1">
          <stop offset="0" className="zl-stop-a" />
          <stop offset="1" className="zl-stop-b" />
        </linearGradient>
        <linearGradient id="zl-sheen" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.18" />
          <stop offset="0.55" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="zl-shine" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.45" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <clipPath id="zl-clip">
          <rect x="6" y="6" width="244" height="244" rx="58" />
        </clipPath>
        <mask id="zl-gap" maskUnits="userSpaceOnUse" x="0" y="0" width="256" height="256">
          <rect width="256" height="256" fill="#fff" />
          <polygon points={SLASH} fill="#000" stroke="#000" strokeWidth="24" strokeLinejoin="round" />
        </mask>
      </defs>

      <g clipPath="url(#zl-clip)">
        <rect x="6" y="6" width="244" height="244" fill="url(#zl-tile)" />
        <rect x="6" y="6" width="244" height="244" fill="url(#zl-sheen)" />
        <rect className="zl-shine" x="-120" y="-40" width="90" height="340" fill="url(#zl-shine)" />
      </g>

      <g mask="url(#zl-gap)">
        <m.rect
          x="81"
          y="47"
          width="99"
          height="152"
          rx="49.5"
          fill="none"
          stroke="#fff"
          strokeWidth="36"
          strokeLinecap="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ delay: 0.15, duration: 1.1, ease: EASE }}
        />
      </g>
      <m.polygon
        points={SLASH}
        fill="#1b1f3b"
        stroke="#1b1f3b"
        strokeWidth="9"
        strokeLinejoin="round"
        style={{ transformBox: 'fill-box', transformOrigin: '0% 100%' }}
        initial={{ scaleX: 0, opacity: 0 }}
        animate={{ scaleX: 1, opacity: 1 }}
        transition={{ delay: 0.9, type: 'spring', stiffness: 260, damping: 18 }}
      />
    </svg>
  )
}

interface CardProps {
  index: number
  onClick: () => void
  children: ReactNode
}

/** Suggestion card: springs in, and a soft light follows the pointer across it. */
export function SpotlightCard({ index, onClick, children }: CardProps) {
  const onMove = (e: MouseEvent<HTMLButtonElement>): void => {
    const box = e.currentTarget.getBoundingClientRect()
    e.currentTarget.style.setProperty('--x', `${e.clientX - box.left}px`)
    e.currentTarget.style.setProperty('--y', `${e.clientY - box.top}px`)
  }
  return (
    <m.button
      type="button"
      onClick={onClick}
      onMouseMove={onMove}
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...SPRING, stiffness: 260, damping: 26, delay: 0.35 + index * 0.08 }}
      whileHover={{ y: -3, transition: SPRING }}
      whileTap={{ scale: 0.98, transition: SPRING }}
      className="spotlight group relative flex items-center justify-between gap-3 rounded-xl border border-ink-600 bg-ink-800/70 px-4 py-3.5 text-left text-[14px] text-fog-200 transition-colors duration-200 hover:border-accent/50 hover:text-head"
    >
      <span className="relative">{children}</span>
      <span
        aria-hidden="true"
        className="relative -translate-x-1 text-accent-soft opacity-0 transition duration-200 group-hover:translate-x-0 group-hover:opacity-100"
      >
        →
      </span>
    </m.button>
  )
}

/** Shown until the first word of a reply arrives. The counter makes longer waits easier to judge. */
export function Thinking() {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    const timer = window.setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => window.clearInterval(timer)
  }, [])
  return (
    <div className="flex h-7 items-center gap-2.5" aria-label="Thinking">
      <span className="shimmer-text animate-shimmer text-[15px] font-medium">Thinking</span>
      <span className="flex items-end gap-[3px]" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className="wave-bar h-3 w-[3px] rounded-full bg-accent-soft" style={{ animationDelay: `${i * 0.12}s` }} />
        ))}
      </span>
      {seconds >= 3 && <span className="animate-fade-in font-mono text-xs tabular-nums text-fog-400">{seconds}s</span>}
    </div>
  )
}

/** Dialog shell: the backdrop fades and the panel springs up; both play in reverse on close. */
export function ModalShell({ label, className = '', onClose, children }: { label: string; className?: string; onClose: () => void; children: ReactNode }) {
  return (
    <m.div
      className="fixed inset-0 z-50 flex items-center justify-center bg-shade/35 dark:bg-shade/60 backdrop-blur-[2px] p-6"
      onMouseDown={onClose}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
    >
      <m.div
        className={`w-full max-w-lg rounded-2xl border border-ink-600 bg-ink-850 shadow-2xl shadow-shade/20 ${className}`}
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={label}
        initial={{ opacity: 0, y: 28, scale: 0.95 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 12, scale: 0.97, transition: { duration: 0.15 } }}
        transition={SPRING}
      >
        {children}
      </m.div>
    </m.div>
  )
}
