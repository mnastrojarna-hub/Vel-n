import { useState } from 'react'
import Modal from '../../../components/ui/Modal'
import Button from '../../../components/ui/Button'
import { inputCls, inputStyle } from './cryptoUi'

/**
 * Potvrzení akce obsluhy s poznámkou (povinnou, když `required`). `onConfirm(note)` vrací
 * { ok, text? } — při chybě zůstane dialog otevřený s hláškou.
 */
export default function CryptoNoteDialog({ title, text, confirmLabel = 'Potvrdit', required = false, danger = false, onConfirm, onClose }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)

  async function go() {
    if (busy) return
    if (required && !note.trim()) { setErr('Doplňte poznámku (proč).'); return }
    setBusy(true); setErr(null)
    // výjimka v obsluze akce nesmí nechat dialog zamčený (busy) bez cesty ven
    let r = null
    try { r = await onConfirm(note.trim()) } catch (e) { r = { ok: false, text: `Akce se nezdařila (${e?.message || 'chyba'}). Zkuste to znovu.` } }
    setBusy(false)
    if (r && r.ok === false) setErr(r.text || 'Akce se nezdařila.')
  }

  return (
    <Modal open onClose={busy ? () => {} : onClose} title={title}>
      {text && <div className="mb-3" style={{ fontSize: 13, color: '#1a2e22', lineHeight: 1.55 }}>{text}</div>}
      <label className="block text-xs font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>Poznámka{required ? ' (povinná)' : ''}</label>
      <textarea value={note} onChange={e => setNote(e.target.value)} rows={3} maxLength={500} className={inputCls} style={inputStyle} />
      {err && <div className="mt-2" style={{ color: '#dc2626', fontSize: 13, fontWeight: 700 }}>{err}</div>}
      <div className="flex justify-end gap-2 mt-4">
        <Button onClick={onClose} disabled={busy}>Zpět</Button>
        <Button green={!danger} onClick={go} disabled={busy} style={danger ? { background: '#dc2626', color: '#fff' } : undefined}>{busy ? 'Ukládám…' : confirmLabel}</Button>
      </div>
    </Modal>
  )
}
