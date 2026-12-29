import { useState, useEffect, useCallback, useRef } from 'react'
import { Link } from 'react-router-dom'
import Modal from '../../components/ui/Modal'
import { Notice, Spinner, Pill, CopyBtn } from '../accounting/crypto/cryptoUi'
import { getSubscription, loadSubscriptionDetail } from './subscriptionApi'
import { statusOf, BILLING, CHANNEL, SOURCE, lbl, langLabel, endReasonLabel, needsCard, switchNeedsCard, NEEDS_CARD_TEXT, MANAGE_LINK, errText, loadErrText, fmtDate, fmtDT, fmtKc } from './subscriptionFormat'
import { PaymentsTable, BookingsTable, DebtsTable, RefundsTable, EventsList, Section } from './SubDetailParts'
import { LoadError } from '../../components/ui/States'
import { plural } from '../../lib/format'
import SubActions from './SubActions'
import SubDiscount from './SubDiscount'

// Detail předplatitele: parametry (kopie tarifu), období, čerpání, splátky, výpůjčky, pohledávky, vratky,
// časová osa událostí a zásahy obsluhy (admin_subscription_*).
const Row = ({ k, v }) => (
  <div className="flex gap-2 text-sm" style={{ color: '#1a2e22' }}><span style={{ color: '#6b8c7a', minWidth: 150 }}>{k}</span><span className="font-bold">{v ?? '—'}</span></div>
)

export default function SubDetail({ id, onClose, onChanged, tick }) {
  const [s, setS] = useState(null)
  const [d, setD] = useState(null)
  const [error, setError] = useState(null)

  // Obnova (po akci i realtime) nikdy nezahodí to, co je na obrazovce: selže-li načtení a detail už máme, zůstane
  // zobrazený (i s otevřenými dialogy a rozepsanou poznámkou) a nahoře se ukáže jen upozornění s „Zkusit znovu“.
  const seq = useRef(0)
  const load = useCallback(async () => {
    const my = ++seq.current
    const r = await getSubscription(id)
    if (my !== seq.current) return
    if (!r.ok || !r.data) { setError(r.ok ? 'Předplatné nenalezeno.' : `Načtení se nezdařilo — ${errText(r)}`); return }
    setS(r.data); setError(null)
    const det = await loadSubscriptionDetail(id)
    if (my === seq.current) setD(det)
  }, [id])
  useEffect(() => { load() }, [load, tick])

  const changed = () => { load(); onChanged() }
  const usedRides = d ? d.bookings.filter(b => b.status !== 'cancelled' && b.start_date >= (s?.starts_at || '')).length : 0
  const listValue = d ? d.bookings.filter(b => b.status !== 'cancelled' && b.start_date >= (s?.starts_at || '')).reduce((a, b) => a + Number(b.subscription_list_price || 0), 0) : 0

  return (
    <Modal open title={s ? `Předplatné ${s.number}` : 'Předplatné'} onClose={onClose} wide stickyHeader>
      {error && (
        <div className="mb-3"><Notice tone="bad">{error} <button onClick={load} className="underline font-bold cursor-pointer" style={{ background: 'none', border: 'none', color: 'inherit' }}>Zkusit znovu</button></Notice></div>
      )}
      {!s ? (error ? null : <Spinner />) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Pill s={statusOf(s.status)} />
            <strong style={{ fontSize: 16 }}>{s.plan_name}</strong>
            <span className="font-mono text-sm">{s.number}</span><CopyBtn value={s.number} />
            {s.profiles?.id && <Link to={`/zakaznici/${s.profiles.id}`} className="text-sm font-extrabold" style={{ color: '#2563eb' }}>{s.profiles.full_name || 'Zákazník'} ↗</Link>}
            <span className="text-sm" style={{ color: '#6b8c7a' }}>{s.profiles?.email} {s.profiles?.phone}</span>
          </div>
          {s.overdue_since && <Notice tone="bad">Po splatnosti od {fmtDate(s.overdue_since)}{s.suspended_at ? ` · pozastaveno ${fmtDT(s.suspended_at)}` : ''}.</Notice>}
          {needsCard(s) && (
            <div data-sub-needs-card><Notice tone="bad"><strong>{NEEDS_CARD_TEXT}.</strong> Měsíční splátky se bez karty nestrhávají (týká se i ručně aktivovaného
              měsíčního předplatného). Pošlete zákazníkovi odkaz na „Moje předplatné“, kde kartu zadá (stejně to jde v aplikaci):{' '}
              <span className="font-mono">{MANAGE_LINK}</span> <CopyBtn value={MANAGE_LINK} label="Kopírovat odkaz" /></Notice></div>
          )}
          {switchNeedsCard(s) && (
            <div data-sub-switch-card><Notice>Od dalšího období má být platba měsíčně kartou, ale zákazník kartu zatím nezadal — dokud ji nezadá, měsíční platba se
              nespustí. Odkaz pro zadání karty: <span className="font-mono">{MANAGE_LINK}</span> <CopyBtn value={MANAGE_LINK} label="Kopírovat odkaz" /></Notice></div>
          )}
          <div className="grid gap-x-6 gap-y-1" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))' }}>
            <Row k="Platba" v={`${lbl(BILLING, s.billing)} · ${lbl(CHANNEL, s.pay_channel)}`} />
            <Row k="Cena" v={`${fmtKc(s.monthly_price)}/měs. · období ${fmtKc(s.price_period)}`} />
            <Row k="Období" v={s.starts_at ? `${fmtDate(s.starts_at)} – ${fmtDate(s.ends_at)}${s.period_no ? ` (${s.period_no}. rok)` : ''}` : '—'} />
            <Row k="Zaplaceno do" v={fmtDate(s.paid_until)} />
            <Row k="Splátek zaplaceno" v={s.billing === 'monthly' ? `${s.installments_paid} / 12` : '—'} />
            <Row k="Čerpat lze od" v={fmtDate(s.usable_from)} />
            <Row k="Smlouva od" v={fmtDT(s.contract_at)} />
            <Row k="Souhlas čerpat hned" v={s.early_start_at ? fmtDT(s.early_start_at) : 'ne'} />
            <Row k="Max. délka / pauza" v={`${s.max_rental_days} dní / ${s.pause_days} dní`} />
            <Row k="Pobočky" v={s.staffed_branches ? 'samoobslužné i s obsluhou' : 'jen samoobslužné'} />
            <Row k="Nadcházejících rezervací najednou" v={`max. ${s.max_future_bookings}`} />
            <Row k="Doprava" v={`${s.delivery_km_rate} Kč/km${s.delivery_base_fee != null ? ` · základ ${fmtKc(s.delivery_base_fee)}` : ''}`} />
            <Row k="Automatické obnovení" v={s.auto_renew ? 'zapnuto' : 'vypnuto'} />
            <Row k="Další období" v={`${s.next_plan_code ? String(s.next_plan_code).toUpperCase() : 'stejný tarif'}${s.next_billing ? ` · ${lbl(BILLING, s.next_billing)}` : ''}${s.next_pay_channel ? ` · ${lbl(CHANNEL, s.next_pay_channel)}` : ''}${s.next_price_monthly ? ` · ${fmtKc(s.next_price_monthly)}/měs.` : ''}`} />
            <Row k="Obnovení" v={s.renewal_paid_at ? `zaplaceno ${fmtDT(s.renewal_paid_at)}` : s.renewal_failed_at ? `neprošlo ${fmtDT(s.renewal_failed_at)}` : '—'} />
            <Row k="Čerpání v období" v={d && !d.failed.includes('výpůjčky') ? `${plural(usedRides, 'výpůjčka', 'výpůjčky', 'výpůjček')} · běžná cena ${fmtKc(listValue)}` : '—'} />
            <Row k="Zdroj / jazyk" v={`${lbl(SOURCE, s.source)} · ${langLabel(s.language)}`} />
            {s.stripe_subscription_id && <Row k="Stripe" v={<span className="font-mono text-xs">{s.stripe_subscription_id}</span>} />}
            {s.withdrawn_at && <Row k="Odstoupení" v={fmtDT(s.withdrawn_at)} />}
            {s.ended_at && <Row k="Konec" v={`${fmtDT(s.ended_at)}${s.cancel_reason ? ` · ${endReasonLabel(s.cancel_reason)}` : ''}`} />}
            {s.note && <Row k="Poznámka" v={s.note} />}
          </div>
          <SubDiscount s={s} />
          <SubActions s={s} debts={d?.debts || []} onChanged={changed} />
          {!d ? <Spinner /> : (
            <>
              <LoadError error={d.failure && loadErrText(d.failure)} onRetry={load} what={d.failed.join(', ')} />
              {!d.failed.includes('výpůjčky') && <Section title={`Výpůjčky (${d.bookings.length})`}><BookingsTable rows={d.bookings} /></Section>}
              {!d.failed.includes('platby') && <Section title={`Platby (${d.payments.length})`}><PaymentsTable rows={d.payments} /></Section>}
              {d.debts.length > 0 && <Section title="Pohledávky"><DebtsTable rows={d.debts} sub={s} onChanged={changed} /></Section>}
              {d.refunds.length > 0 && <Section title="Vratky"><RefundsTable rows={d.refunds} onChanged={changed} /></Section>}
              {!d.failed.includes('časovou osu') && <Section title="Časová osa"><EventsList rows={d.events} /></Section>}
            </>
          )}
        </div>
      )}
    </Modal>
  )
}
