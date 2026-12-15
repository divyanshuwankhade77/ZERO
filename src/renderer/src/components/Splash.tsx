import { useEffect, useState } from 'react'
import { AnimatePresence, m, useReducedMotion } from 'motion/react'

const EASE = [0.16, 1, 0.3, 1] as const

/** The slash flies in along its own angle and snaps into place. */
const STRIKE = {
  initial: { opacity: 0, x: -190, y: 93 },
  animate: { opacity: 1, x: 0, y: 0 },
  transition: { delay: 0.7, type: 'spring', stiffness: 420, damping: 26, opacity: { delay: 0.7, duration: 0.1 } }
} as const

/**
 * Startup animation. The logo is redrawn as vector shapes so it can build itself:
 * the "0" draws in, the violet slash strikes through it, and a ring of light expands from the hit.
 * Click anywhere to skip.
 */
export default function Splash({ onDone }: { onDone: () => void }) {
  const reduced = useReducedMotion()
  const [visible, setVisible] = useState(true)

  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(false), reduced ? 0 : 2000)
    return () => window.clearTimeout(timer)
  }, [reduced])

  // Let the app start its own entrance while the splash is fading.
  useEffect(() => {
    if (!visible) onDone()
  }, [visible, onDone])

  return (
    <AnimatePresence>
      {visible && (
        <m.div
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden bg-ink-900"
          aria-hidden="true"
          onClick={() => setVisible(false)}
          exit={{ opacity: 0, scale: 1.06 }}
          transition={{ duration: 0.5, ease: EASE }}
        >
          <div className="relative h-32 w-32">
            <m.div
              className="motion-decor soft-glow absolute -inset-40"
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.75, duration: 1, ease: EASE }}
            />
            {[0, 0.14].map((extra) => (
              <m.div
                key={extra}
                className="motion-decor absolute inset-0 rounded-full border border-accent/60"
                initial={{ opacity: 0, scale: 0.5 }}
                animate={{ opacity: [0, 0.7, 0], scale: 3 }}
                transition={{ delay: 0.85 + extra, duration: 1.1, ease: 'easeOut' }}
              />
            ))}
            <svg viewBox="0 0 256 256" className="relative h-full w-full overflow-visible">
              <defs>
                <linearGradient id="zero-ring" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" style={{ stopColor: 'rgb(var(--fog-200))' }} />
                  <stop offset="1" style={{ stopColor: 'rgb(var(--fog-100))' }} />
                </linearGradient>
                <linearGradient id="zero-slash" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0" stopColor="#ff5b2e" />
                  <stop offset="1" stopColor="#ff7a45" />
                </linearGradient>
                {/* Cuts a thin gap in the "0" around the slash, as in the logo. */}
                <mask id="zero-gap" maskUnits="userSpaceOnUse" x="0" y="0" width="256" height="256">
                  <rect width="256" height="256" fill="#fff" />
                  <m.polygon points="44,192 60,156 212,82 196,122" fill="#000" stroke="#000" strokeWidth="24" strokeLinejoin="round" {...STRIKE} />
                </mask>
              </defs>
              <g mask="url(#zero-gap)">
              <m.rect
                x="81"
                y="47"
                width="99"
                height="152"
                rx="49.5"
                fill="none"
                stroke="url(#zero-ring)"
                strokeWidth="38"
                initial={{ pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{ pathLength: { duration: 0.85, ease: [0.65, 0, 0.35, 1] }, opacity: { duration: 0.1 } }}
              />
              </g>
              <m.polygon points="44,192 60,156 212,82 196,122" fill="url(#zero-slash)" stroke="url(#zero-slash)" strokeWidth="9" strokeLinejoin="round" {...STRIKE} />
            </svg>
          </div>

          <div className="mt-7 flex font-display text-3xl font-semibold text-head">
            {[...'ZERO'].map((letter, i) => (
              <m.span
                key={i}
                className="px-[0.17em]"
                initial={{ opacity: 0, y: 16, filter: 'blur(10px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                transition={{ delay: 0.95 + i * 0.07, duration: 0.55, ease: EASE }}
              >
                {letter}
              </m.span>
            ))}
          </div>
          <m.div
            className="mt-2 text-[13px] text-fog-300"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 1.3, duration: 0.5, ease: EASE }}
          >
            Step-by-step help, explained simply
          </m.div>
        </m.div>
      )}
    </AnimatePresence>
  )
}
