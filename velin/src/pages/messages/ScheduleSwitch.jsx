import { useState } from 'react'
import Button from '../../components/ui/Button'
import { ask, tell } from '../../lib/ask'
import { staffErr } from '../../lib/staffError'
import { setBroadcastSchedule } from './broadcastSchedule'

const LOCAL = { owner_only: 'Automatické odesílání smí zapnout jen majitel.', forbidden: 'Na tuto akci nemáte oprávnění.' }

// Proužek nad seznamem kampaní: posílají se naplánované kampaně samy? Zapíná jen majitel, vypnout smí kdokoli.
export default function ScheduleSwitch({ schedule }) {
  const [busy, setBusy] = useState(false)
  const { ready, on, owner, reload } = schedule

  async function flip() {
    const ok = on
      ? await ask('Vypnout automatické odesílání?\nNaplánované kampaně se samy neodešlou, dokud ho majitel znovu nezapne.', { title: 'Naplánované kampaně', confirmLabel: 'Vypnout' })
      : await ask('Zapnout automatické odesílání?\nKampaně, které od teď naplánujete, odejdou v daný čas samy — zákazníkům se souhlasem s marketingem.\nKampaně naplánované dřív se neodešlou; koho mají ještě oslovit, založte znovu.',
        { title: 'Naplánované kampaně', confirmLabel: 'Zapnout' })
    if (!ok) return
    setBusy(true)
    try { await setBroadcastSchedule(!on); await reload() } catch (e) { await tell(staffErr(e, 'Nastavení se nepodařilo uložit.', LOCAL), { danger: true }) }
    setBusy(false)
  }

  return (
    <div className="flex items-center gap-3 flex-wrap mb-4 rounded-card text-sm" style={{ padding: '10px 14px', background: on ? '#f0fdf0' : '#f8fafc', border: `1px solid ${on ? '#86efac' : '#d4e8e0'}`, color: '#1a2e22' }}>
      <span><strong>Naplánované kampaně: {on ? 'odesílají se samy' : 'vypnuto'}.</strong>{' '}
        {on ? 'Odejdou v zadaný čas zákazníkům se souhlasem.' : `Samy se neodešlou. ${owner ? '' : 'Zapnout je smí jen majitel. '}„Odeslat ihned“ funguje.`}</span>
      {ready && (on || owner) && <span className="ml-auto"><Button small onClick={flip} disabled={busy}>{busy ? 'Ukládám…' : on ? 'Vypnout' : 'Zapnout'}</Button></span>}
    </div>
  )
}
