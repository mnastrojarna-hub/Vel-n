// Detail rezervace MOTORKY → „Doplňková výbava (zdarma)“: co si zákazník půjčuje navíc k motorce
// (bookings.gear_extras) a změna obsluhou přes RPC set_booking_gear_extras (celý nový seznam, [] = zrušit).
// Karta se ukáže jen když sloupec existuje a rezervace doplňky má, nebo je pobočka v termínu má volné.
import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { debugAction } from '../../lib/debugLog'
import Card from '../../components/ui/Card'
import Modal from '../../components/ui/Modal'
import Button from '../../components/ui/Button'
import { tell } from '../../lib/ask'
import { InfoRow } from './BookingUIHelpers'
import { gearErrorText, gearWarningText } from '../../lib/bookingKind'
import { bookingExtras, extraText, extrasPayload } from '../../lib/gearPricing'
import GearExtrasPicker, { useGearExtraOptions } from './GearExtrasPicker'
import { pragueDay } from './protocolGearOnly'

export default function MotoGearExtras({ booking, onSaved }) {
  const known = !!booking && 'gear_extras' in booking && !!booking.moto_id
  const editable = known && ['pending', 'reserved', 'active'].includes(booking.status)
  const options = useGearExtraOptions({ motoId: booking?.moto_id, start: pragueDay(booking?.start_date), end: pragueDay(booking?.end_date), excludeId: booking?.id, enabled: editable })
  const [draft, setDraft] = useState(null)   // null = zavřeno
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const label = e => options?.find(o => o.key === e.key)?.label || e.label
  const current = known ? bookingExtras(booking).map(e => ({ ...e, label: label(e) })) : []
  if (!known || (!current.length && !(editable && options?.length))) return null

  async function save() {
    setSaving(true); setError(null)
    try {
      const params = { p_booking_id: booking.id, p_extras: extrasPayload(draft) }
      const res = await debugAction('booking.gear_extras', 'MotoGearExtras', () => supabase.rpc('set_booking_gear_extras', params), params)
      const d = res?.data
      if (res?.error || !d?.success) { setError(gearErrorText(res?.error?.message || d || 'failed')); return }
      if (d.changed) {
        try {
          const { data: { user } } = await supabase.auth.getUser()
          await supabase.from('admin_audit_log').insert({ admin_id: user?.id, action: 'booking_gear_extras_updated', new_data: { booking_id: booking.id, extras: d.extras } })
        } catch { /* audit nesmí shodit akci */ }
      }
      setDraft(null)
      if (d.stock_short?.length) await tell(gearWarningText('out_of_stock', d.stock_short), { title: 'Uloženo s upozorněním' })
      onSaved?.()
    } catch (e) { setError(gearErrorText(e?.message || 'failed')) } finally { setSaving(false) }
  }

  return (
    <Card>
      <div className="flex items-center justify-between mb-3 gap-2">
        <h3 className="text-sm font-extrabold uppercase tracking-wide" style={{ color: '#1a2e22' }}>Doplňková výbava (zdarma)</h3>
        {editable && (
          <button type="button" onClick={() => { setError(null); setDraft(current) }} className="text-sm font-bold cursor-pointer max-lg:min-h-[36px]" style={{ color: '#2563eb', background: 'none', border: 'none' }}>Upravit</button>
        )}
      </div>
      <InfoRow label="Připravit" value={current.length ? current.map(e => extraText(e)).join(', ') : 'Nic — zákazník si nic nevybral'} />
      {draft && (
        <Modal open stickyHeader title="Doplňková výbava k motorce (zdarma)" onClose={() => setDraft(null)}>
          <GearExtrasPicker options={options} value={draft} onChange={setDraft} free disabled={saving} />
          {!draft.length && !options?.length && <p className="text-sm" style={{ color: '#4a5a52' }}>Nic nevybráno.</p>}
          <p className="text-xs mt-2" style={{ color: '#4a5a52' }}>Cena rezervace se nemění. Nabízí se jen to, co je na pobočce v termínu rezervace volné.</p>
          {error && <div role="alert" className="p-3 rounded-lg mt-3 text-sm" style={{ background: '#fee2e2', color: '#dc2626' }}>{error}</div>}
          <div className="flex justify-end gap-3 mt-4 max-sm:flex-col-reverse">
            <Button onClick={() => setDraft(null)} disabled={saving}>Zrušit</Button>
            <Button green onClick={save} disabled={saving}>{saving ? 'Ukládám…' : 'Uložit'}</Button>
          </div>
        </Modal>
      )}
    </Card>
  )
}
