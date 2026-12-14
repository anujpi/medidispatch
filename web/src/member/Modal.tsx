import { useEffect, useRef, type ReactNode } from 'react'

/** A native modal dialog, open while mounted: it traps focus and closes on Escape or a press outside its content. */
export function Modal({ label, className, onClose, children }: {
  label: string; className?: string; onClose: () => void; children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current!
    if (dialog.open) return
    // jsdom has no showModal
    if (dialog.showModal) dialog.showModal()
    else dialog.setAttribute('open', '')
  }, [])

  return (
    <dialog ref={ref} className={className} aria-label={label}
            onCancel={(e) => { e.preventDefault(); onClose() }}
            onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      {children}
    </dialog>
  )
}
