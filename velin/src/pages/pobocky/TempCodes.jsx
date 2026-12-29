import { useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { ask, tell } from '../../lib/ask'
import { staffErr } from '../../lib/staffError'
import Button from '../../components/ui/Button'
import { LoadError } from '../../components/ui/States'
import { Btn, Chip, doorLabel } from '../BranchRpiUi'
import { fmtPragueWhen } from '../booking/kioskReturnHelpers'
import TempCodeModal from '../booking/TempCodeModal'
import { tempCodeState } from './useTempCodes'

// ─── Provoz → Kódy: krátkodobé kódy pobočky. Vydání i zrušení jde stejnými funkcemi serveru jako v detailu rezervace. ───
const REVOKE_ERR = { forbidden: 'Nemáte oprávnění rušit kódy.', not_found: 'Kód nenalezen.' }

export default function TempCodes({ temp, doors }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [old, setOld] = useState(false)
  if (!temp.available) return null
  const active = doors.filter(d => d.is_active !== false)
  const nameOf = c => { const d = c.branch_doors || doors.find(x => x.id === c.door_id); return d ? doorLabel(d) : 'Dveře' }
  const live = temp.codes.filter(c => tempCodeState(c, temp.now).live)
  const done = temp.codes.filter(c => !tempCodeState(c, temp.now).live)

  async function revoke(c) {
    if (!(await ask(`Zrušit krátkodobý kód ${c.code} (${nameOf(c)})?\nPřestane platit hned. Když je pobočka právě bez internetu, může ho jednotka přijímat až do obnovení spojení, nejdéle do konce platnosti.`,
      { title: 'Zrušit krátkodobý kód', danger: true, confirmLabel: 'Zrušit kód' }))) return
    setBusy(true)
    const { data, error } = await supabase.rpc('admin_revoke_temp_door_code', { p_id: c.id })
    if (error || !data?.ok) tell(staffErr(error || data, 'Kód se nepodařilo zrušit, zkuste to znovu.', REVOKE_ERR), { danger: true })
    setBusy(false)
    temp.load()
  }

  const row = c => {
    const st = tempCodeState(c, temp.now)
    return (
      <div key={c.id} className="flex items-center gap-x-3 gap-y-1 flex-wrap rounded-lg text-sm" style={{ padding: '6px 10px', background: st.live ? '#fffbeb' : '#f3f4f6', border: `1px solid ${st.live ? '#fde68a' : '#e5e7eb'}` }}>
        <span className="font-mono font-extrabold text-base" style={{ letterSpacing: 3, color: st.live ? '#0f1a14' : '#9ca3af', textDecoration: st.live ? 'none' : 'line-through' }}>{c.code}</span>
        <b style={{ color: '#1a2e22' }}>{nameOf(c)}</b>
        <Chip tone={st.tone}>{st.label}</Chip>
        <span className="text-[12px]" style={{ color: '#4a6357' }}>použit {Number(c.use_count) || 0}×{c.last_used_at ? ` (naposledy ${fmtPragueWhen(c.last_used_at)})` : ''} · vydán {fmtPragueWhen(c.created_at)}</span>
        {c.note && <span className="text-[12px]" style={{ color: '#4a6357' }}>„{c.note}“</span>}
        {c.booking_id && <Link to={`/rezervace/${c.booking_id}`} className="text-[12px] underline" style={{ color: '#2563eb' }}>rezervace #{String(c.booking_id).slice(-8).toUpperCase()}</Link>}
        {st.live && <span className="ml-auto"><Btn small tone="red" disabled={busy} onClick={() => revoke(c)}>Zrušit kód</Btn></span>}
      </div>
    )
  }
  return (
    <section className="mt-5">
      <div className="flex items-start gap-3 flex-wrap mb-2">
        <div className="flex-1" style={{ minWidth: 220 }}>
          <h4 className="text-[13px] font-extrabold m-0" style={{ color: '#1a2e22' }}>Krátkodobé kódy (platí: {live.length})</h4>
          <p className="text-[13px] m-0" style={{ color: '#4a6357' }}>Jednorázová pomoc, například zapomenutá věc: otevře jen vybrané dveře na 15 až 120 minut, bez zadávání km a bez protokolu.</p>
        </div>
        {active.length > 0 && <Button small green onClick={() => setOpen(true)}>Vydat krátkodobý kód</Button>}
      </div>
      <LoadError error={temp.error} what="krátkodobé kódy" onRetry={temp.load} />
      <div className="space-y-1">{live.map(row)}{old && done.map(row)}</div>
      {done.length > 0 && <div className="mt-2"><Button small onClick={() => setOld(o => !o)}>{old ? 'Skrýt neplatné' : `Ukázat neplatné (${done.length})`}</Button></div>}
      <TempCodeModal open={open} onClose={() => setOpen(false)} booking={null} doors={active} onIssued={temp.load} />
    </section>
  )
}
