import { useState, useEffect } from 'react'
import Modal from '../../components/ui/Modal'
import Button from '../../components/ui/Button'
import { supabase } from '../../lib/supabase'
import { Notice, inputCls, inputStyle } from '../accounting/crypto/cryptoUi'
import { changeBooking } from './subscriptionApi'
import { errText, extraDaysText, fmtKc, fmtDate } from './subscriptionFormat'
import { useCancelTerms, cancelTermsLabel } from './CancelTerms'
import { subTotalNote, stornoWhy, useSubPlanName } from './SubPriceExplain'

// Úprava výpůjčky z předplatného obsluhou (P11a 3.8, admin_subscription_change_booking): termín, motorka, čas vyzvednutí.
// Nejdřív náhled (suchý běh) se stejnými kontrolami jako u zákazníka; pravidla tarifu (ne dostupnost motorky) lze vědomě
// přebít s povinnou poznámkou. Místo / doprava / výbava = běžná úprava (server ji pustí jen jako změnu dopravy).
const day = (d) => (d ? new Date(d).toLocaleDateString('sv-SE') : '')
const L = ({ children }) => <label className="block text-xs font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>{children}</label>

export default function SubBookingChangeModal({ booking, onClose, onSaved, onPlain }) {
  const [motos, setMotos] = useState([])
  const [f, setF] = useState({ start: day(booking.start_date), end: day(booking.end_date), motoId: booking.moto_id || '', pickupTime: (booking.pickup_time || '').slice(0, 5) })
  const [override, setOverride] = useState(false)
  const [note, setNote] = useState('')
  const [quote, setQuote] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const set = (k, v) => { setF(x => ({ ...x, [k]: v })); setQuote(null) }
  // procento vratky u zkrácení: ze serveru (předplatitel — storno 100 %); bez RPC to, co vrátí náhled
  const terms = useCancelTerms(booking.id)
  const bookingPlan = useSubPlanName(booking)
  const plan = quote?.plan_name || bookingPlan

  useEffect(() => { supabase.from('motorcycles').select('id, model, spz').eq('status', 'active').order('model').then(({ data }) => setMotos(data || [])) }, [])

  const args = (dryRun) => ({
    bookingId: booking.id, dryRun, override, note: note.trim(),
    start: f.start !== day(booking.start_date) ? f.start : null, end: f.end !== day(booking.end_date) ? f.end : null,
    motoId: f.motoId && f.motoId !== booking.moto_id ? f.motoId : null,
    pickupTime: f.pickupTime && f.pickupTime !== (booking.pickup_time || '').slice(0, 5) ? f.pickupTime : null,
  })

  async function run(dryRun) {
    if (busy) return
    if (override && !note.trim()) { setError('Při přebití pravidel tarifu je poznámka povinná.'); return }
    setBusy(true); setError(null)
    const r = await changeBooking(args(dryRun))
    setBusy(false)
    if (!r.ok) { setQuote(null); setError(errText(r)); return }
    const d = r.data || {}
    if (dryRun) { setQuote(d); return }
    // Server odpoví „úspěch“ i tehdy, když změnu NEULOŽIL, protože vyžaduje platbu (dny navíc, dražší motorka) —
    // to není uložená změna: ukázat částku a nechat okno otevřené (R2 nález 13).
    if (d.payment_required === true || d.applied === false || d.saved === false) {
      const due = [d.pay_amount, d.amount_due, d.net_diff, d.net, d.extra_price].map(Number).find(n => Number.isFinite(n) && n > 0)
      setQuote(d)
      setError(`Změna NENÍ uložená — vyžaduje doplatek${due ? ` ${fmtKc(due)}` : ''}. Zákazník ho zaplatí v úpravě rezervace (web / appka), teprve platbou se změna provede; obsluha ji bez platby uložit nemůže.`)
      return
    }
    onSaved()
  }

  return (
    <Modal open title="Upravit výpůjčku z předplatného" onClose={busy ? () => {} : onClose} wide>
      <div className="space-y-4">
        <Notice>Termín, motorka a čas vyzvednutí se mění přes kontrolu pravidel tarifu (pauza, délka, pobočky, platnost). Dny navíc nad limit tarifu zákazník doplácí běžnou cenou; zkrácení placených dnů se vrací {terms?.free ? 'celé (předplatitel — storno 100 %, dokud výpůjčka není aktivní)' : 'podle storno podmínek'}.</Notice>
        {error && <Notice tone="bad">{error}</Notice>}
        <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))' }}>
          <div><L>Od</L><input type="date" value={f.start} onChange={e => set('start', e.target.value)} className={inputCls} style={inputStyle} /></div>
          <div><L>Do</L><input type="date" value={f.end} onChange={e => set('end', e.target.value)} className={inputCls} style={inputStyle} /></div>
          <div><L>Čas vyzvednutí</L><input type="time" value={f.pickupTime} onChange={e => set('pickupTime', e.target.value)} className={inputCls} style={inputStyle} /></div>
          <div><L>Motorka</L>
            <select value={f.motoId} onChange={e => set('motoId', e.target.value)} className={inputCls} style={inputStyle}>
              {motos.map(m => <option key={m.id} value={m.id}>{m.model} {m.spz || ''}</option>)}
            </select></div>
        </div>
        <label className="flex items-center gap-2 text-sm font-bold cursor-pointer" style={{ color: '#b45309' }}>
          <input type="checkbox" checked={override} onChange={e => { setOverride(e.target.checked); setQuote(null) }} /> Vědomě přebít pravidla tarifu (pauza, délka, počet, pobočka) — dostupnost motorky se kontroluje vždy
        </label>
        {override && <div><L>Poznámka (povinná)</L><input value={note} onChange={e => setNote(e.target.value)} className={inputCls} style={inputStyle} /></div>}
        {quote && (
          <div className="p-3 rounded-card text-sm space-y-0.5" style={{ background: '#f1faf7', color: '#1a2e22' }}>
            <div><strong>Náhled:</strong> nová cena rezervace {fmtKc(quote.new_total)} — {subTotalNote(quote.new_total, plan)}{quote.list_price != null ? ` (běžná cena ${fmtKc(quote.list_price)} jen pro informaci)` : ''}</div>
            {Number(quote.extra_days) > 0 && <div data-sub-extra-days>Nad limit tarifu{plan ? ` ${plan}` : ''}{quote.limit_days ? ` (kryje nejvýš ${quote.limit_days} dní na výpůjčku)` : ''}: {extraDaysText(quote.extra_days, quote.extra_waived)}{quote.extra_payable_days != null ? ` · k úhradě ${quote.extra_payable_days}` : ''} · {fmtKc(quote.extra_price)}</div>}
            {Number(quote.net_diff) !== 0 && quote.net_diff != null && <div>Rozdíl: {fmtKc(quote.net_diff)}</div>}
            {Number(quote.refund_amount) > 0 && <div>Vratka zákazníkovi: {fmtKc(quote.refund_amount)}{stornoWhy(quote, plan) ? ` — ${stornoWhy(quote, plan)}` : terms ? ` (${cancelTermsLabel(terms)})` : quote.free_cancel ? ' (předplatitel — storno 100 %)' : quote.storno_pct != null ? ` (storno ${quote.storno_pct} %)` : ''}</div>}
            {!(Number(quote.refund_amount) > 0) && quote.storno_reason === 'no_refund' && Number(quote.net_diff) < 0 && <div data-storno-why>Vratka: {stornoWhy(quote, plan)}.</div>}
            {quote.payment_required && <div className="font-bold" style={{ color: '#b45309' }}>Změna vyžaduje doplatek{Number(quote.net_diff ?? quote.net) > 0 ? ` ${fmtKc(quote.net_diff ?? quote.net)}` : ''} — zákazník ho zaplatí v úpravě rezervace (web / appka); obsluha změnu s doplatkem neuloží bez platby.</div>}
            {quote.conditional && <div style={{ color: '#b45309' }}>Podmíněná výpůjčka — platí jen při zaplaceném obnovení předplatného.</div>}
          </div>
        )}
        <div className="flex flex-wrap justify-between gap-2">
          {onPlain ? <Button small onClick={onPlain}>Místo / doprava / výbava → běžná úprava</Button> : <span />}
          <div className="flex gap-2">
            <Button onClick={onClose} disabled={busy}>Zrušit</Button>
            <Button onClick={() => run(true)} disabled={busy}>Náhled</Button>
            <Button green onClick={() => run(false)} disabled={busy || !quote || quote.payment_required}>{busy ? 'Ukládám…' : 'Uložit změnu'}</Button>
          </div>
        </div>
        <div className="text-xs" style={{ color: '#6b8c7a' }}>Původně: {fmtDate(booking.start_date)} – {fmtDate(booking.end_date)}</div>
      </div>
    </Modal>
  )
}
