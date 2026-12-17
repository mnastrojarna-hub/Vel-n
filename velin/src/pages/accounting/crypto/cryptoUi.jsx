import { useState } from 'react'
import { Link } from 'react-router-dom'

// Drobné sdílené kousky UI záložky Krypto (a karty krypto vratky v detailu rezervace).

export function Notice({ children, tone }) {
  const bad = tone === 'bad'
  return (
    <div className="p-4 rounded-card" style={{ background: bad ? '#fee2e2' : '#fff', border: `1px solid ${bad ? '#fca5a5' : '#d4e8e0'}`, color: bad ? '#b91c1c' : '#1a2e22', fontSize: 13 }}>
      {children}
    </div>
  )
}

export function Spinner() {
  return <div className="flex justify-center py-12"><div className="animate-spin rounded-full h-8 w-8 border-t-2 border-brand-gd" /></div>
}

export function Pill({ s }) {
  return (
    <span className="inline-block rounded-btn text-xs font-extrabold uppercase tracking-wide" style={{ padding: '2px 8px', background: s.bg, color: s.color }}>
      {s.label}
    </span>
  )
}

/** Tlačítko „Kopírovat“ — hodnota (adresa / částka) se kopíruje přesně, bez formátování. */
export function CopyBtn({ value, label = 'Kopírovat' }) {
  const [done, setDone] = useState(false)
  if (!value) return null
  async function copy(e) {
    e.stopPropagation()
    try { await navigator.clipboard.writeText(String(value)); setDone(true); setTimeout(() => setDone(false), 1500) } catch { /* bez schránky */ }
  }
  return (
    <button type="button" onClick={copy} className="rounded-btn text-xs font-extrabold uppercase cursor-pointer max-lg:min-h-[32px]"
      style={{ padding: '2px 8px', border: '1px solid #d4e8e0', background: done ? '#dcfce7' : '#f1faf7', color: '#1a2e22' }}>
      {done ? '✓ Zkopírováno' : label}
    </button>
  )
}

export function ExtLink({ href, children }) {
  if (!href) return <span>{children}</span>
  return <a href={href} target="_blank" rel="noopener noreferrer" style={{ color: '#2563eb', fontWeight: 700, overflowWrap: 'anywhere' }}>{children}</a>
}

/** Odkaz na cíl platby (rezervace / objednávka). */
export function TargetLink({ bookingId, orderId }) {
  if (bookingId) return <Link to={`/rezervace/${bookingId}`} style={{ color: '#2563eb', fontWeight: 800 }}>Rezervace #{String(bookingId).slice(-8).toUpperCase()} ↗</Link>
  if (orderId) return <Link to="/e-shop" style={{ color: '#2563eb', fontWeight: 800 }}>Objednávka #{String(orderId).slice(-8).toUpperCase()} ↗</Link>
  return <span>—</span>
}

export const inputCls = 'w-full rounded-btn text-sm outline-none'
export const inputStyle = { padding: '8px 12px', background: '#f1faf7', border: '1px solid #d4e8e0', color: '#0f1a14' }
