'use client'

import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { useNet } from '../net/useNet'
import { Toast } from './YouCard'

export function MemberDialog({ label, children, onClose, onCancel = onClose, closeOnBackdrop = false }: {
  label: string
  children: ReactNode
  onClose: () => void
  onCancel?: () => void
  closeOnBackdrop?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const replaced = useNet((s) => s.status === 'replaced')
  useLayoutEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    dialog.showModal()
    const initial = dialog.querySelector<HTMLElement>('[data-dialog-initial-focus]') ?? dialog.querySelector<HTMLButtonElement>('.pp-close')
    initial?.focus()
    return () => dialog.close()
  }, [])
  useEffect(() => {
    if (replaced) onClose()
  }, [replaced, onClose])

  return (
    <dialog
      ref={ref}
      className={closeOnBackdrop ? 'pp-dialog cn-tray-wrap' : 'pp-dialog'}
      aria-label={label}
      onMouseDown={(e) => { if (closeOnBackdrop && e.target === e.currentTarget) onClose() }}
      onCancel={(e) => { e.preventDefault(); onCancel() }}
      onClose={(e) => { if (e.currentTarget.isConnected && !e.currentTarget.open) onClose() }}
    >
      {children}
      <Toast inDialog />
    </dialog>
  )
}
