import { useRef } from 'react'
import Button from './Button'

export default function ConfirmDialog({ open, title, message, onConfirm, onCancel, danger = false, confirmLabel = 'Potvrdit', cancelLabel = 'Zrušit', hideCancel = false }) {
  const openedAt = useRef(0)   // druhý klik dvojkliku dopadne na pozadí — první chvíli okno nezavírá
  if (open && !openedAt.current) openedAt.current = Date.now()
  if (!open) openedAt.current = 0
  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: 'rgba(15,26,20,.45)' }}
      onClick={() => { if (Date.now() - openedAt.current > 400) onCancel?.() }}
    >
      <div
        role="dialog" aria-modal="true"
        className="bg-white rounded-card shadow-card"
        style={{ padding: 28, width: 420, maxWidth: '95vw', maxHeight: '90vh', overflow: 'auto' }}
        onClick={e => e.stopPropagation()}
      >
        <h3
          className="font-extrabold uppercase tracking-wide mb-2"
          style={{ fontSize: 14, color: danger ? '#dc2626' : '#0f1a14' }}
        >
          {title}
        </h3>
        <p className="mb-6" style={{ fontSize: 13, color: '#1a2e22', lineHeight: 1.6 }}>
          {message}
        </p>
        <div className="flex gap-3 justify-end">
          {!hideCancel && <Button onClick={onCancel}>{cancelLabel}</Button>}
          <Button
            onClick={onConfirm}
            style={danger ? {
              background: '#dc2626',
              color: '#fff',
              boxShadow: '0 4px 16px rgba(220,38,38,.25)',
            } : undefined}
            green={!danger}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}
