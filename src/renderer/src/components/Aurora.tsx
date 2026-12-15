import { useEffect, useRef } from 'react'

interface Props {
  /** Show the interactive dot grid (start screen only, so it never distracts while reading). */
  grid: boolean
  /** Freeze the drift while the AI is writing, so the graphics chip and CPU are left to it. */
  paused: boolean
}

/** Background: slow violet/indigo light, plus a dot grid that lights up around the pointer. */
export default function Aurora({ grid, paused }: Props) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!grid) return
    let frame = 0
    const onMove = (e: PointerEvent): void => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const el = ref.current
        if (!el) return
        const box = el.getBoundingClientRect()
        el.style.setProperty('--mx', `${e.clientX - box.left}px`)
        el.style.setProperty('--my', `${e.clientY - box.top}px`)
      })
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', onMove)
    }
  }, [grid])

  return (
    <div
      ref={ref}
      className={`motion-decor pointer-events-none absolute inset-0 -z-10 overflow-hidden ${paused ? 'motion-paused' : ''}`}
      aria-hidden="true"
    >
      <div className="aurora-violet absolute -left-[15%] -top-[45%] h-[95%] w-[75%] animate-aurora" />
      <div className="aurora-indigo absolute -right-[15%] -top-[35%] h-[85%] w-[65%] animate-aurora-slow" />
      <div className={`transition-opacity duration-700 ${grid ? 'opacity-100' : 'opacity-0'}`}>
        <div className="dot-grid absolute inset-0" />
        <div className="dot-grid-lit absolute inset-0" />
      </div>
    </div>
  )
}
