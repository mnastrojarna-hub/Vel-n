import { useState, useEffect } from 'react'
import Card from '../../components/ui/Card'
import { Link } from 'react-router-dom'
import Button from '../../components/ui/Button'
import { Loading, LoadError } from '../../components/ui/States'
import { ask } from '../../lib/ask'
import { Notice, inputCls, inputStyle } from '../accounting/crypto/cryptoUi'
import { loadSettings, saveSettings } from './subscriptionApi'
import { probeSubscriptions } from './subscriptionProbe'
import { errText, loadErrText } from './subscriptionFormat'
import { purgeWebAndAgentCache } from '../../lib/webCache'

// Nastavení předplatného = app_settings.subscription (veřejně čitelné, NETAJNÉ hodnoty) přes admin_subscription_save_settings
// (slučuje se). Prodej se zapíná ve Web a přepínače → Přepínače funkcí (subscription_web / _app / _app_ios).
const NUMS = [
  ['annual_discount_pct', 'Sleva za roční platbu (%)'], ['period_months', 'Délka období (měsíce)'],
  ['pending_days', 'Nezaplacená objednávka propadne po (dny)'], ['withdrawal_days', 'Lhůta pro odstoupení (dny)'],
  ['late_cancel_hours', 'Pozdní změna / storno — pauza běží (hodiny před začátkem)'],
  ['renewal_charge_days_before', 'Stržení obnovení (dny před koncem)'], ['renewal_booking_days', 'Rezervace za konec období (dny)'],
  ['next_possible_horizon_days', 'Hledání nejbližšího termínu (dny)'], ['payment_in_progress_minutes', 'Rozjetá platba blokuje (minuty)'],
  ['overdue_grace_days', 'Nezaplacená splátka — tolerance před upomínáním (dny)'],
  ['switch_grace_days', 'Obnovení kartou — čekání na první platbu po konci období (dny)'],
]
const DUN = [
  ['suspend_day', 'Pozastavení (den po splatnosti)'], ['final_notice_day', 'Poslední výzva (den)'], ['accelerate_day', 'Zesplatnění (den)'],
  ['accelerated_due_days', 'Splatnost zesplatnění (dny)'], ['cancel_booking_hours_before', 'Zrušení výpůjčky při dluhu (hodiny před)'],
]
const listStr = (a) => (Array.isArray(a) ? a.join(', ') : '')
const parseList = (s) => String(s || '').split(/[,\s]+/).filter(Boolean).map(Number)
const L = ({ children }) => <label className="block text-xs font-extrabold mb-1" style={{ color: '#1a2e22' }}>{children}</label>

export default function SubSettings() {
  const [v, setV] = useState(null)
  const [f, setF] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const [loadErr, setLoadErr] = useState(null)
  const [again, setAgain] = useState(0)
  useEffect(() => {
    loadSettings().then(r => {
      // nepodařené načtení NESMÍ skončit prázdným formulářem — uložení by přepsalo seznamy upomínek prázdnými
      if (!r.ok) { setLoadErr(loadErrText(r)); return }
      setLoadErr(null)
      const s = r.data
      const d = s.dunning || {}
      setV(s)
      setF({
        ...Object.fromEntries(NUMS.map(([k]) => [k, s[k] == null ? '' : String(s[k])])),
        ...Object.fromEntries(DUN.map(([k]) => ['d_' + k, d[k] == null ? '' : String(d[k])])),
        renewal_notice_days: listStr(s.renewal_notice_days), reminder_days: listStr(d.reminder_days),
        cz_only: s.cz_only !== false, self_service_delivery: s.self_service_delivery === true,
      })
    })
  }, [again])
  if (loadErr && !f) return <LoadError error={loadErr} onRetry={() => setAgain(x => x + 1)} what="nastavení předplatného" />
  if (!f) return <Loading />
  const set = (k, val) => setF(x => ({ ...x, [k]: val }))

  async function save() {
    if (busy) return
    const out = { cz_only: f.cz_only, self_service_delivery: f.self_service_delivery }
    const dunning = { ...(v.dunning || {}) }
    for (const [k] of NUMS) if (f[k] !== '') out[k] = Number(f[k])
    for (const [k] of DUN) if (f['d_' + k] !== '') dunning[k] = Number(f['d_' + k])
    out.renewal_notice_days = parseList(f.renewal_notice_days)
    dunning.reminder_days = parseList(f.reminder_days)
    out.dunning = dunning
    if ([...Object.values(out), ...Object.values(dunning)].some(x => typeof x === 'number' && isNaN(x)) || [...out.renewal_notice_days, ...dunning.reminder_days].some(isNaN)) {
      setMsg({ bad: true, t: 'Neplatné číslo.' }); return
    }
    if (out.self_service_delivery && !v.self_service_delivery && !(await ask('Přistavení ze samoobslužných poboček zapínejte až po zkoušce na pobočce: předvyplnění protokolu z kiosku a podpis zákazníka ve Velínu. Zapnout?', { confirmLabel: 'Zapnout' }))) return
    setBusy(true); setMsg(null)
    const r = await saveSettings(out)
    setBusy(false)
    if (!r.ok) { setMsg({ bad: true, t: errText(r) }); return }
    // web (nabídka v mezipaměti ~10 min), náhled smlouvy a AI agenti ukážou změnu hned
    purgeWebAndAgentCache()
    setV({ ...v, ...out }); probeSubscriptions(true); setMsg({ t: 'Uloženo — web, aplikace i nově vystavené smlouvy berou nové hodnoty.' })
  }

  const num = (k, l) => <div key={k}><L>{l}</L><input type="number" value={f[k]} onChange={e => set(k, e.target.value)} className={inputCls} style={inputStyle} /></div>
  return (
    <Card>
      <h3 className="text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>Nastavení předplatného</h3>
      <div className="text-xs mb-3" style={{ color: '#6b8c7a' }}>Prodej se zapíná ve <Link to="/cms?tab=prepinace" className="font-bold" style={{ color: '#2563eb' }}>Web a přepínače → Přepínače funkcí</Link>. Hodnoty jsou veřejné (web / appka je čtou) — nic tajného sem nepatří.</div>
      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))' }}>
        {NUMS.map(([k, l]) => num(k, l))}
        <div><L>Upozornění na obnovení (dny před koncem, čárkou)</L><input value={f.renewal_notice_days} onChange={e => set('renewal_notice_days', e.target.value)} className={inputCls} style={inputStyle} /></div>
      </div>
      <h4 className="text-xs font-extrabold uppercase tracking-wide mt-4 mb-2" style={{ color: '#1a2e22' }}>Neplacení měsíční splátky</h4>
      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))' }}>
        <div><L>Upomínky (dny po splatnosti, čárkou)</L><input value={f.reminder_days} onChange={e => set('reminder_days', e.target.value)} className={inputCls} style={inputStyle} /></div>
        {DUN.map(([k, l]) => num('d_' + k, l))}
      </div>
      <div className="flex flex-col gap-2 mt-4 text-sm font-bold">
        <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={f.cz_only} onChange={e => set('cz_only', e.target.checked)} /> Sleva na dopravu jen po České republice</label>
        <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={f.self_service_delivery} onChange={e => set('self_service_delivery', e.target.checked)} /> Přistavení ze samoobslužných poboček (předání s obsluhou, podpis protokolu ve Velínu)</label>
      </div>
      {f.self_service_delivery && <div className="mt-2"><Notice>Zapnuto: rezervace „samoobslužná pobočka + přistavení“ se odbavují jako předání s obsluhou — protokol předvyplněný z kiosku podepíše zákazník ve Velínu (Odjezdy a návraty → Odbavit).</Notice></div>}
      <div className="flex items-center gap-3 mt-4">
        <Button green small onClick={save} disabled={busy}>{busy ? 'Ukládám…' : 'Uložit nastavení'}</Button>
        {msg && <span className="text-sm font-bold" style={{ color: msg.bad ? '#b91c1c' : '#15803d' }}>{msg.t}</span>}
      </div>
    </Card>
  )
}
