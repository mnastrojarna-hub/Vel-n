import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import Modal from '../../components/ui/Modal'
import Button from '../../components/ui/Button'
import { isGearBooking, bookingItemLabel } from '../../lib/bookingKind'
import { ask } from '../../lib/ask'
import { staffErr } from '../../lib/staffError'
import { localIso } from '../../lib/localDate'
import { displayBookingStatus } from './bookingDisplayStatus'
import { STATUS_LABELS, paymentStatusInfo } from './bookingConstants'

export default function BookingsBulkActionsModal({ open, onClose, selectedBookings, onUpdated }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [success, setSuccess] = useState(null)
  const [mode, setMode] = useState(null)
  const [reason, setReason] = useState('')
  const [shiftDays, setShiftDays] = useState('')
  const [exportFormat, setExportFormat] = useState('csv')

  useEffect(() => {
    if (open) {
      setMode(null); setError(null); setSuccess(null); setReason(''); setShiftDays(''); setExportFormat('csv')
    }
  }, [open])

  if (!open) return null

  const ids = selectedBookings.map(b => b.id)
  const count = ids.length

  async function logAudit(action, details) {
    try {
      const { data: { user } } = await supabase.auth.getUser()
      // admin_audit_log nemá sloupec `details` (STATE_1) — údaje do new_data, jinak INSERT tiše selže
      await supabase.from('admin_audit_log').insert({ admin_id: user?.id, action, entity_type: 'bookings', new_data: details })
    } catch {}
  }

  async function run(label, fn) {
    if (busy) return
    setBusy(true); setError(null); setSuccess(null)
    try {
      await fn()
      setSuccess(`${label} (${count} rezervací)`)
      onUpdated?.()
    } catch (e) { setError(staffErr(e)) } finally { setBusy(false) }
  }

  async function handleStatusChange(newStatus) {
    const labels = { reserved: 'Potvrzeno (rezervováno)', active: 'Aktivováno', completed: 'Dokončeno', cancelled: 'Zrušeno' }
    await run(`Stav: ${labels[newStatus] || newStatus}`, async () => {
      const upd = { status: newStatus }
      if (newStatus === 'cancelled') {
        upd.cancellation_reason = reason || 'Hromadné storno'
        upd.cancelled_at = new Date().toISOString()
        upd.cancelled_by_source = 'admin'
      }
      if (newStatus === 'completed') {
        upd.actual_return_date = new Date().toISOString().slice(0, 10)
        upd.returned_at = new Date().toISOString()
      }
      const { error: err } = await supabase.from('bookings').update(upd).in('id', ids)
      if (err) throw err
      await logAudit('booking_bulk_status_changed', { count, to_status: newStatus, reason: upd.cancellation_reason || null, ids })
    })
  }

  async function handlePaymentChange(newPayment) {
    await run(`Platba: ${newPayment === 'paid' ? 'Zaplaceno' : 'Nezaplaceno'}`, async () => {
      const { error: err } = await supabase.from('bookings').update({ payment_status: newPayment }).in('id', ids)
      if (err) throw err
      await logAudit('booking_bulk_payment_changed', { count, to_payment: newPayment, ids })
    })
  }

  async function handleShiftDates() {
    const n = parseInt(shiftDays)
    if (isNaN(n) || n === 0) { setError('Zadejte počet dní (kladný = posun vpřed, záporný = vzad)'); return }
    await run(`Termíny posunuty o ${n} dní`, async () => {
      const failed = []   // selhání jednoho řádku se dřív tiše přešlo a hlásilo se „posunuto“
      for (const b of selectedBookings) {
        if (!b.start_date || !b.end_date) continue
        // Posun počítat v UTC (stejně jako následné toISOString) — místní setDate přes změnu
        // zimního / letního času posune okamžik o hodinu a datum pak vyjde o den jinak.
        const newStart = new Date(b.start_date); newStart.setUTCDate(newStart.getUTCDate() + n)
        const newEnd = new Date(b.end_date); newEnd.setUTCDate(newEnd.getUTCDate() + n)
        const upd = {
          start_date: newStart.toISOString().slice(0, 10),
          end_date: newEnd.toISOString().slice(0, 10),
        }
        // Late-pickup sleva (50 % 1. dne od 12:00) závisí na dni v týdnu startu —
        // po posunu se sloupec přepočítá serverovým helperem, aby řádek slevy na
        // dokladech odpovídal novému termínu. Cena se (jako u posunu zdarma)
        // nemění; rozdíl srovná korekční řádek v invoiceUtils. Best-effort.
        // výpůjčka jen výbavy slevu za pozdní vyzvednutí nemá (late_pickup 0) → bez přepočtu
        if (!isGearBooking(b) && (Number(b.late_pickup_discount_amount) > 0 || b.pickup_time)) {
          try {
            const { data: late, error: lateErr } = await supabase.rpc('_late_pickup_discount', {
              p_moto_id: b.moto_id,
              p_start: upd.start_date,
              p_end: upd.end_date,
              p_pickup_time: b.pickup_time || null,
            })
            if (!lateErr && late != null && Number.isFinite(Number(late))) {
              upd.late_pickup_discount_amount = Number(late)
            }
          } catch { /* posun proběhne i bez přepočtu */ }
        }
        const { error: err } = await supabase.from('bookings').update(upd).eq('id', b.id)
        if (err) failed.push(`#${String(b.id).slice(-8).toUpperCase()}: ${staffErr(err)}`)
      }
      await logAudit('booking_bulk_dates_shifted', { count, days: n, ids })
      if (failed.length) { onUpdated?.(); throw new Error(`NEPOSUNUTO ${failed.length} z ${count}: ${failed.join(', ')}`) }
    })
  }

  async function handleDelete() {
    if (busy || !(await ask(`TRVALE smazat ${count} rezervací? Tato akce je nevratná.`, { danger: true, title: 'Smazat rezervace', confirmLabel: 'Trvale smazat' }))) return
    // Živou rezervaci DB nesmaže (trg_guard_booking_delete, 2026-10-05 — zákazník má kódy; nejdřív Storno) a jeden
    // DELETE by spadl celý → živé vyřadit předem a vypsat, zbytek smazat. Testovací rezervace (is_test) / testovací
    // účet guard pouští → zůstávají smazatelné i ve stavu reserved/active.
    const isLive = b => ['reserved', 'active'].includes(b.status) && b.is_test !== true && b.profiles?.is_test_account !== true
    const live = selectedBookings.filter(isLive)
    const delIds = selectedBookings.filter(b => !isLive(b)).map(b => b.id)
    const liveText = live.map(b => `#${String(b.id).slice(-8).toUpperCase()}${b.profiles?.full_name ? ` (${b.profiles.full_name})` : ''}`).join(', ')
    await run(`Rezervace smazány: ${delIds.length}`, async () => {
      if (delIds.length) {
        const { error: err } = await supabase.from('bookings').delete().in('id', delIds)
        if (err) throw new Error(`Nesmazána žádná rezervace: ${err.message}`)
        await logAudit('booking_bulk_deleted', { count: delIds.length, ids: delIds })
      }
      if (live.length) throw new Error(`${delIds.length ? `Smazáno ${delIds.length}. ` : ''}NESMAZÁNO ${live.length} potvrzených / probíhajících rezervací — zákazník má přístupové kódy, nejdřív je stornujte: ${liveText}`)
    })
  }

  function handleExport() {
    const headers = ['ID', 'Zákazník', 'Email', 'Telefon', 'Motorka', 'SPZ', 'Od', 'Do', 'Cena', 'Stav', 'Platba', 'Vytvořeno']
    const rows = selectedBookings.map(b => [
      b.id?.slice(-8).toUpperCase() || '',
      b.profiles?.full_name || b.customer_name || '',
      b.profiles?.email || '',
      b.profiles?.phone || '',
      isGearBooking(b) ? bookingItemLabel(b) : (b.motorcycles?.model || ''),
      b.motorcycles?.spz || '',
      b.start_date ? localIso(new Date(b.start_date)) : '',
      b.end_date ? localIso(new Date(b.end_date)) : '',
      b.total_price || 0,
      STATUS_LABELS[displayBookingStatus(b)] || b.status || '',   // stejná slova jako štítky v seznamu
      paymentStatusInfo(b).label,
      b.created_at?.slice(0, 19).replace('T', ' ') || '',
    ])
    const csv = [headers, ...rows].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = `rezervace-${localIso()}.csv`
    a.click(); URL.revokeObjectURL(url)
    setSuccess(`Exportováno ${count} rezervací do CSV`)
    logAudit('booking_bulk_exported', { count, format: 'csv' })
  }

  return (
    <Modal open={open} onClose={onClose} title={`Hromadná správa rezervací (${count})`} wide>
      {success && <Banner color="#16a34a" bg="#dcfce7">{success}</Banner>}
      {error && <Banner color="#dc2626" bg="#fee2e2">{error}</Banner>}

      <div className="mb-4">
        <div className="text-sm font-bold mb-2" style={{ color: '#1a2e22' }}>Vybrané rezervace:</div>
        <div className="flex flex-wrap gap-1.5 max-h-24 overflow-auto p-2 rounded-btn" style={{ background: '#f1faf7', border: '1px solid #d4e8e0' }}>
          {selectedBookings.map(b => (
            <span key={b.id} className="text-xs font-bold px-2 py-1 rounded-btn" style={{ background: '#fff', border: '1px solid #d4e8e0', color: '#1a2e22' }}>
              #{b.id?.slice(-8).toUpperCase()} {b.profiles?.full_name || '—'}
            </span>
          ))}
        </div>
      </div>

      {!mode && (
        <div className="grid grid-cols-2 gap-3">
          <ModeBtn label="Změnit stav" desc="Potvrdit / aktivovat / dokončit / zrušit" onClick={() => setMode('status')} />
          <ModeBtn label="Změnit platbu" desc="Označit jako zaplaceno / nezaplaceno" onClick={() => setMode('payment')} />
          <ModeBtn label="Posunout termíny" desc="O X dní vpřed nebo vzad" onClick={() => setMode('shift')} />
          <ModeBtn label="Export do CSV" desc="Stáhnout vybrané rezervace" onClick={() => setMode('export')} />
          <ModeBtn label="Smazat rezervace" desc="Trvale odstranit (nevratné)" onClick={() => setMode('delete')} danger />
        </div>
      )}

      {mode === 'status' && (
        <Section title="Změnit stav" onBack={() => setMode(null)} back>
          <div className="grid grid-cols-2 gap-2 mb-3">
            <StatusBtn label="✓ Potvrdit" color="#2563eb" onClick={() => handleStatusChange('reserved')} disabled={busy} />
            <StatusBtn label="▶ Aktivovat" color="#16a34a" onClick={() => handleStatusChange('active')} disabled={busy} />
            <StatusBtn label="✓ Dokončit" color="#1a8a18" onClick={() => handleStatusChange('completed')} disabled={busy} />
            <StatusBtn label="✗ Zrušit" color="#dc2626" onClick={() => handleStatusChange('cancelled')} disabled={busy} />
          </div>
          <Label>Důvod (pro storno):</Label>
          <input value={reason} onChange={e => setReason(e.target.value)} placeholder="Např. nedostavil se, COVID…"
            className="w-full rounded-btn text-sm outline-none"
            style={{ padding: '8px 12px', background: '#f1faf7', border: '1px solid #d4e8e0' }} />
        </Section>
      )}

      {mode === 'payment' && (
        <Section title="Označit platbu" onBack={() => setMode(null)} back>
          <div className="grid grid-cols-2 gap-2">
            <StatusBtn label="✓ Zaplaceno" color="#16a34a" onClick={() => handlePaymentChange('paid')} disabled={busy} />
            <StatusBtn label="✗ Nezaplaceno" color="#dc2626" onClick={() => handlePaymentChange('unpaid')} disabled={busy} />
          </div>
        </Section>
      )}

      {mode === 'shift' && (
        <Section title="Posunout termíny" onBack={() => setMode(null)}>
          <Label>Počet dní (+/-)</Label>
          <input type="number" value={shiftDays} onChange={e => setShiftDays(e.target.value)}
            placeholder="Např. 7 (vpřed) nebo -3 (vzad)"
            className="w-full rounded-btn text-sm outline-none"
            style={{ padding: '8px 12px', background: '#f1faf7', border: '1px solid #d4e8e0' }} />
          <div className="text-xs mt-2" style={{ color: '#6b7280' }}>Posune začátek i konec o zadaný počet dní u všech vybraných rezervací.</div>
          <div className="flex justify-end gap-2 mt-4">
            <Button onClick={() => setMode(null)}>Zpět</Button>
            <Button green onClick={handleShiftDates} disabled={busy || !shiftDays}>{busy ? 'Pracuji…' : `Posunout (${count})`}</Button>
          </div>
        </Section>
      )}

      {mode === 'export' && (
        <Section title="Export do CSV" onBack={() => setMode(null)}>
          <div className="text-sm" style={{ color: '#1a2e22' }}>Stáhne CSV soubor s {count} rezervacemi (ID, zákazník, motorka, termíny, cena, stav).</div>
          <div className="flex justify-end gap-2 mt-4">
            <Button onClick={() => setMode(null)}>Zpět</Button>
            <Button green onClick={handleExport} disabled={busy}>Stáhnout CSV</Button>
          </div>
        </Section>
      )}

      {mode === 'delete' && (
        <Section title="Trvale smazat rezervace" onBack={() => setMode(null)}>
          <div className="p-3 rounded-card mb-3" style={{ background: '#fee2e2', color: '#dc2626' }}>
            <strong>Pozor!</strong> Tato akce je <strong>nevratná</strong>. {count} rezervací bude trvale odstraněno.
          </div>
          <div className="flex justify-end gap-2 mt-4">
            <Button onClick={() => setMode(null)}>Zpět</Button>
            <Button onClick={handleDelete} disabled={busy} style={{ background: '#dc2626', color: '#fff' }}>
              {busy ? 'Pracuji…' : `Trvale smazat (${count})`}
            </Button>
          </div>
        </Section>
      )}

      {!mode && (
        <div className="flex justify-end mt-5">
          <Button onClick={onClose}>Zavřít</Button>
        </div>
      )}
    </Modal>
  )
}

function Banner({ children, color, bg }) {
  return <div className="mb-3 p-3 rounded-card text-sm font-bold" style={{ background: bg, color }}>{children}</div>
}

// back: sekce bez vlastní patičky (stav, platba) dostane „Zpět“ na výběr akce stejně jako posun/export/smazání
// (jinak zbýval jen křížek, který zavře modal a zruší i výběr rezervací) — na všech šířkách
function Section({ title, onBack, children, back = false }) {
  return (
    <div className="p-4 rounded-card" style={{ background: '#f1faf7', border: '1px solid #d4e8e0' }}>
      <div className="text-sm font-extrabold uppercase tracking-wide mb-3" style={{ color: '#1a2e22' }}>{title}</div>
      {children}
      {back && <div className="flex justify-end gap-2 mt-4"><Button onClick={onBack}>Zpět</Button></div>}
    </div>
  )
}

function ModeBtn({ label, desc, onClick, danger = false }) {
  return (
    <button onClick={onClick} className="text-left rounded-card cursor-pointer transition-all hover:shadow"
      style={{ padding: 16, background: '#fff', border: `1px solid ${danger ? '#fca5a5' : '#d4e8e0'}` }}>
      <div className="font-extrabold uppercase tracking-wide text-sm" style={{ color: danger ? '#dc2626' : '#1a2e22' }}>{label}</div>
      <div className="text-xs mt-1" style={{ color: '#6b7280' }}>{desc}</div>
    </button>
  )
}

function StatusBtn({ label, color, onClick, disabled }) {
  return (
    <button onClick={onClick} disabled={disabled}
      className="rounded-btn font-extrabold uppercase tracking-wide cursor-pointer text-sm disabled:opacity-50"
      style={{ padding: '10px 14px', background: '#fff', border: `2px solid ${color}`, color }}>
      {label}
    </button>
  )
}

function Label({ children }) {
  return <label className="block text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>{children}</label>
}
