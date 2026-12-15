import { useEffect, useRef } from 'react'
import { ModalShell } from './motion'
import { TrashIcon } from './icons'

export interface ConfirmRequest {
  title: string
  message: string
  confirmLabel: string
  onConfirm: () => void
}

/** Themed replacement for the browser's white confirm() box. */
export default function ConfirmModal({ request, onClose }: { request: ConfirmRequest; onClose: () => void }) {
  const cancelRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    // Focus "Cancel" so pressing Enter by accident never deletes anything.
    cancelRef.current?.focus()
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <ModalShell label={request.title} className="max-w-md" onClose={onClose}>
      <div className="flex gap-4 px-6 pb-5 pt-6">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-700">
          <TrashIcon width={19} height={19} />
        </div>
        <div className="min-w-0">
          <h2 className="font-display text-lg font-semibold text-head">{request.title}</h2>
          <p className="mt-1.5 break-words text-sm leading-relaxed text-fog-300">{request.message}</p>
        </div>
      </div>
      <div className="flex justify-end gap-2 border-t border-ink-700 px-6 py-4">
        <button
          ref={cancelRef}
          type="button"
          onClick={onClose}
          className="rounded-lg border border-ink-600 px-4 py-2 text-sm text-fog-100 transition hover:bg-ink-700"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => {
            request.onConfirm()
            onClose()
          }}
          className="rounded-lg bg-red-500/90 px-4 py-2 text-sm font-medium text-white transition hover:bg-red-500 active:scale-[0.98]"
        >
          {request.confirmLabel}
        </button>
      </div>
    </ModalShell>
  )
}
