import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import Button from '../components/ui/Button'
import ConfirmDialog from '../components/ui/ConfirmDialog'
import { Empty, LoadError, Loading } from '../components/ui/States'
import { dateText } from '../lib/format'
import { isGearBooking } from '../lib/bookingKind'
import { GearOnlyPill } from './booking/GearBookingParts'
import { Btn, Chip } from './BranchRpiUi'
import DoorCodeRow from './pobocky/DoorCodeRow'
import { OWN_GEAR_REASON, useDoorCodeActions } from './pobocky/useDoorCodeActions'

// ─── Kódy rezervací (branch_door_codes): motorka a šatna. Vydává je databáze sama, tady je vidět stav a nouzové zásahy. ───
const Note = ({ bg, color, children }) => <div className="mb-3 p-2 rounded-card text-sm" style={{ background: bg, color }}>{children}</div>
const H = ({ color = '#1a2e22', children }) => <h4 className="text-[13px] font-extrabold mb-2" style={{ color }}>{children}</h4>

/** `without` = zaplacené rezervace pobočky, které nemají žádný kód; `selfService` = protokol a výdej od 12:00 hlídá jednotka. */
function TabDoorCodes({ doorCodes, loading, loadError, branchId, branchName, without, onRefresh, selfService = false }) {
  const act = useDoorCodeActions({ branchId, branchName, onRefresh })
  const [history, setHistory] = useState(false)
  // Zadržené kódy šatny („Vlastní výbava“): smí se znovu aktivovat? (nárok podle RPC; bez odpovědi se tlačítko neukáže)
  const [lockerAllowed, setLockerAllowed] = useState({})
  const ownGearIds = [...new Set(doorCodes.filter(c => !c.is_active && c.code_type === 'accessories' && c.withheld_reason === OWN_GEAR_REASON).map(c => c.booking_id).filter(Boolean))]
  const ownGearKey = history ? ownGearIds.join(',') : ''
  useEffect(() => {
    if (!ownGearKey) { setLockerAllowed({}); return undefined }
    let alive = true
    Promise.all(ownGearKey.split(',').map(async id => {
      const { data, error } = await supabase.rpc('booking_needs_locker', { p_booking_id: id })
      return [id, !error && data === true]
    })).then(pairs => { if (alive) setLockerAllowed(Object.fromEntries(pairs)) })
    return () => { alive = false }
  }, [ownGearKey])

  if (loading) return <Loading compact />
  if (loadError && doorCodes.length === 0) return <LoadError error={loadError} what="kódy rezervací" onRetry={onRefresh} />
  const active = doorCodes.filter(c => c.is_active)
  const past = doorCodes.filter(c => !c.is_active).slice(0, 20)
  const rc = act.releaseConfirm

  return (
    <div>
      <LoadError error={loadError} what="nové kódy — vidíte dříve načtené" onRetry={onRefresh} />
      {act.error && <Note bg="#fee2e2" color="#dc2626">{act.error}</Note>}
      {act.notice && <Note bg="#fef3c7" color="#92400e">{act.notice}</Note>}
      <ConfirmDialog open={!!rc} danger title="Doklady neúplné — odeslat kódy?"
        message={rc && (
          <>
            <span className="block mb-2">Zákazník podle kontroly dokladů nemá vše potřebné:</span>
            {rc.missing.map(m => <span key={m} className="block" style={{ color: '#b45309' }}>• {m}</span>)}
            <span className="block mt-2 font-bold">Potvrzením prohlašuji, že jsem doklady zákazníka osobně ověřil(a).</span>
            <span className="block mt-1">Kódy (brána / šatna / motorka) se hned odešlou SMS / WhatsApp, e-mailem i v aplikaci; uvolnění i to, co chybělo, se zapíše do záznamu změn.</span>
          </>
        )}
        onConfirm={() => act.release(rc.code)} onCancel={() => act.setReleaseConfirm(null)} />

      {without.length > 0 && (
        <div className="mb-4">
          <H color="#dc2626">Zaplacené rezervace bez kódů ({without.length}) — kódy měly vzniknout samy</H>
          <div className="space-y-1">
            {without.map(b => (
              <div key={b.id} className="flex items-center gap-2 rounded-lg flex-wrap text-sm" style={{ padding: '6px 10px', background: '#fee2e2', border: '1px solid #fca5a5', color: '#1a2e22' }}>
                <b>{b.profiles?.full_name || 'Neznámý'}</b>
                {isGearBooking(b) && <GearOnlyPill fs="text-[11px]" />}
                <span>{dateText(b.start_date)} – {dateText(b.end_date)}</span>
                <Chip tone={b.status === 'active' ? 'green' : 'blue'}>{b.status === 'active' ? 'Aktivní' : 'Nadcházející'}</Chip>
                <span className="ml-auto"><Btn tone="red" disabled={act.busy} onClick={() => act.emergencyGenerate(b)} style={{ background: '#dc2626', color: '#fff' }}>{act.busy ? 'Vytvářím…' : 'Nouzově generovat'}</Btn></span>
              </div>
            ))}
          </div>
        </div>
      )}

      <H>Kódy rezervací ({active.length})</H>
      {active.length === 0 ? <Empty compact>Žádná rezervace tu teď nemá platný kód.</Empty> : (
        <div className="space-y-1">
          {active.map(c => <DoorCodeRow key={c.id} code={c} onDeactivate={act.deactivate} onResend={act.resend} selfService={selfService} />)}
        </div>
      )}
      {past.length > 0 && (
        <div className="mt-2">
          <Button small onClick={() => setHistory(h => !h)}>{history ? 'Skrýt neplatné' : `Ukázat neplatné (posledních ${past.length})`}</Button>
          {history && (
            <div className="space-y-1 mt-2">
              {past.map(c => (
                <DoorCodeRow key={c.id} code={c} inactive onActivate={act.activate}
                  canActivate={!(c.code_type === 'accessories' && c.withheld_reason === OWN_GEAR_REASON) || lockerAllowed[c.booking_id] === true} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export { TabDoorCodes }
