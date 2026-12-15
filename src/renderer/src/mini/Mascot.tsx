import { m, useReducedMotion } from 'motion/react'
import { useEffect, useState } from 'react'

export type Mood = 'idle' | 'happy' | 'thinking' | 'talking' | 'sleepy'

interface Props {
  size: number
  mood?: Mood
  /** Where the mouse is, from -1 to 1 on each axis (the eyes follow it). */
  look?: { x: number; y: number }
  /** Show a soft shadow under the mascot. */
  shadow?: boolean
}

// Two outlines of the same blob; the body slowly melts between them.
const BODY_A =
  'M60 22 C83 22 99 39 101 62 C103 80 106 93 97 101 C88 109 74 107 60 107 C46 107 32 109 23 101 C14 93 17 80 19 62 C21 39 37 22 60 22 Z'
const BODY_B =
  'M60 25 C85 25 101 41 104 63 C106 80 108 94 98 102 C88 110 74 108 60 108 C46 108 32 110 22 102 C12 94 14 80 16 63 C19 41 35 25 60 25 Z'

const NAVY = '#1b1f3b'

// Shape changes use SVG's own <animate>: it never writes an invalid value into the drawing.
const MELT = `${BODY_A};${BODY_B};${BODY_A}`

/** Blinks every few seconds, at slightly random times so it feels alive. */
function useBlink(enabled: boolean): boolean {
  const [closed, setClosed] = useState(false)
  useEffect(() => {
    if (!enabled) return
    let timer: number
    const loop = (): void => {
      timer = window.setTimeout(() => {
        setClosed(true)
        timer = window.setTimeout(() => {
          setClosed(false)
          loop()
        }, 130)
      }, 2200 + Math.random() * 3200)
    }
    loop()
    return () => window.clearTimeout(timer)
  }, [enabled])
  return closed
}

/** Zero's mascot: a small jelly blob with a signal antenna. */
export default function Mascot({ size, mood = 'idle', look = { x: 0, y: 0 }, shadow = true }: Props) {
  const reduce = useReducedMotion() ?? false
  const blink = useBlink(!reduce && mood !== 'happy' && mood !== 'sleepy')
  const thinking = mood === 'thinking'
  // Thinking: eyes drift up and to the side, as if working something out.
  const eye = thinking ? { x: 3.5, y: -4 } : { x: look.x * 5, y: look.y * 3.5 }
  const loop = { repeat: Infinity, ease: 'easeInOut' } as const

  return (
    <svg width={size} height={size} viewBox="0 0 120 120" aria-hidden="true" style={{ overflow: 'visible' }}>
      <defs>
        <linearGradient id="mz-body" x1="0.2" y1="0" x2="0.6" y2="1">
          <stop offset="0" stopColor="#ffc6a6" />
          <stop offset="0.55" stopColor="#ff8a5c" />
          <stop offset="1" stopColor="#ff6232" />
        </linearGradient>
        <clipPath id="mz-clip">
          <path d={BODY_A} />
        </clipPath>
      </defs>

      {shadow && (
        <ellipse cx="60" cy="113" rx="30" ry="4.5" fill={NAVY} opacity="0.14">
          {!reduce && <animate attributeName="rx" values="30;33;30" dur="2.8s" repeatCount="indefinite" calcMode="spline" keyTimes="0;0.5;1" keySplines="0.45 0 0.55 1;0.45 0 0.55 1" />}
        </ellipse>
      )}

      {/* Breathing: a gentle squash and stretch from the feet up. */}
      <m.g
        style={{ transformBox: 'view-box', transformOrigin: '60px 108px' }}
        animate={
          reduce
            ? undefined
            : mood === 'happy'
              ? { scaleY: [1, 1.08, 0.94, 1.03, 1], scaleX: [1, 0.95, 1.05, 0.99, 1], y: [0, -7, 0, -2, 0] }
              : { scaleY: [1, 0.965, 1], scaleX: [1, 1.03, 1] }
        }
        transition={mood === 'happy' ? { duration: 0.9, ...loop, repeatDelay: 0.6 } : { duration: 2.8, ...loop }}
      >
        {/* Antenna: sways, and its tip pulses while Zero is working. */}
        <m.g
          style={{ transformBox: 'view-box', transformOrigin: '60px 26px' }}
          animate={reduce ? undefined : { rotate: thinking ? [-14, 14, -14] : [-6, 6, -6] }}
          transition={{ duration: thinking ? 1.1 : 3.4, ...loop }}
        >
          <path d="M60 26 C59 18 61 12 66 7" fill="none" stroke={NAVY} strokeWidth="3.5" strokeLinecap="round" />
          {thinking && !reduce && (
            <circle cx="66" cy="7" r="5" fill="none" stroke="#ff5b2e" strokeWidth="2">
              <animate attributeName="r" values="5;13" dur="1s" repeatCount="indefinite" />
              <animate attributeName="opacity" values="0.8;0" dur="1s" repeatCount="indefinite" />
            </circle>
          )}
          <circle cx="66" cy="7" r="5" fill="#ff5b2e" stroke={NAVY} strokeWidth="3" />
        </m.g>

        {/* Body: melts slowly between two shapes. */}
        <path d={BODY_A} fill="url(#mz-body)">
          {!reduce && <animate attributeName="d" values={MELT} dur="3.6s" repeatCount="indefinite" calcMode="spline" keyTimes="0;0.5;1" keySplines="0.45 0 0.55 1;0.45 0 0.55 1" />}
        </path>
        <g clipPath="url(#mz-clip)">
          <ellipse cx="60" cy="122" rx="62" ry="26" fill="#e8461a" opacity="0.28" />
        </g>
        <ellipse cx="38" cy="42" rx="9" ry="5" fill="#fff" opacity="0.75" transform="rotate(-35 38 42)" />
        <circle cx="31" cy="53" r="2.2" fill="#fff" opacity="0.7" />
        <path d={BODY_A} fill="none" stroke={NAVY} strokeWidth="4" strokeLinejoin="round">
          {!reduce && <animate attributeName="d" values={MELT} dur="3.6s" repeatCount="indefinite" calcMode="spline" keyTimes="0;0.5;1" keySplines="0.45 0 0.55 1;0.45 0 0.55 1" />}
        </path>

        {/* Face: follows the mouse. */}
        <m.g animate={{ x: eye.x, y: eye.y }} transition={{ type: 'spring', stiffness: 140, damping: 14 }}>
          <ellipse cx="38" cy="74" rx="6.5" ry="3.6" fill="#ff4a1f" opacity="0.32" />
          <ellipse cx="82" cy="74" rx="6.5" ry="3.6" fill="#ff4a1f" opacity="0.32" />

          {mood === 'happy' ? (
            <>
              <path d="M41 63 Q46 56 51 63" fill="none" stroke={NAVY} strokeWidth="3.6" strokeLinecap="round" />
              <path d="M69 63 Q74 56 79 63" fill="none" stroke={NAVY} strokeWidth="3.6" strokeLinecap="round" />
            </>
          ) : mood === 'sleepy' ? (
            <>
              <path d="M41 61 Q46 65 51 61" fill="none" stroke={NAVY} strokeWidth="3.4" strokeLinecap="round" />
              <path d="M69 61 Q74 65 79 61" fill="none" stroke={NAVY} strokeWidth="3.4" strokeLinecap="round" />
            </>
          ) : (
            <m.g
              style={{ transformBox: 'view-box', transformOrigin: '60px 60px' }}
              animate={{ scaleY: blink ? 0.1 : 1 }}
              transition={{ duration: 0.07 }}
            >
              <ellipse cx="46" cy="60" rx="4.6" ry="6.4" fill={NAVY} />
              <ellipse cx="74" cy="60" rx="4.6" ry="6.4" fill={NAVY} />
              <circle cx="47.6" cy="57.4" r="1.7" fill="#fff" />
              <circle cx="75.6" cy="57.4" r="1.7" fill="#fff" />
            </m.g>
          )}

          {mood === 'happy' ? (
            <path d="M51 70 Q60 82 69 70 Z" fill={NAVY} stroke={NAVY} strokeWidth="2.5" strokeLinejoin="round" />
          ) : mood === 'talking' && !reduce ? (
            <ellipse cx="60" cy="73" rx="4.5" ry="1.6" fill={NAVY}>
              <animate attributeName="ry" values="1.6;3.8;2.2;4;1.6" dur="0.9s" repeatCount="indefinite" />
            </ellipse>
          ) : thinking ? (
            <circle cx="62" cy="73" r="2.6" fill={NAVY} />
          ) : (
            <path d="M53 71 Q60 77 67 71" fill="none" stroke={NAVY} strokeWidth="3.4" strokeLinecap="round" />
          )}
        </m.g>
      </m.g>
    </svg>
  )
}
