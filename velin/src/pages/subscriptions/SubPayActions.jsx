import { useState } from 'react'
import Modal from '../../components/ui/Modal'
import Button from '../../components/ui/Button'
import { Notice, inputCls, inputStyle } from '../accounting/crypto/cryptoUi'
import { markPaid, newPayKey, resend } from './subscriptionApi'
import { DEBT_KIND, lbl, errText, notSaved, fmtKc, isLive } from './subscriptionFormat'

// Zásahy obsluhy z druhé vlny (P13 C3): „Označit jako zaplacené“ (admin_subscription_mark_paid — stejná cesta jako
// skutečná platba, vystaví doklad) a „Poslat znovu“ (admin_subscription_resend — jen zapíše událost, e-mail odešle
// subscription-cron). Chybí-li RPC (nasazená jen první vlna SQL), dialog ukáže klidnou větu a tlačítko pak zmizí.
const L = ({ children }) => <label className="block text-xs font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>{children}</label>
const METHODS = [['bank', 'Převodem / QR'], ['cash', 'Hotově'], ['card', 'Kartou (mimo Stripe, např. terminál)'], ['crypto', 'Kryptoměnou']]
const num = (v) => Number(String(v).replace(/\s/g, '').replace(',', '.'))

/** Co lze u předplatného označit jako zaplacené (druh `p_what` + navržená částka — obsluha ji může opravit). */
export function payOptions(s, debts = []) {
  const o = []
  if (s.status === 'pending') o.push({ what: 'purchase', label: 'První platba (koupě předplatného)', amount: s.billing === 'annual' ? s.price_period : s.monthly_price })
  for (const d of debts) {
    if (d.status === 'open') o.push({ what: `debt:${d.id}`, label: `Pohledávka — ${lbl(DEBT_KIND, d.kind, 'jiná')} (${fmtKc(d.amount)})`, amount: d.amount })
  }
  if (s.status !== 'pending') {
    if (s.billing === 'monthly' && isLive(s)) o.push({ what: 'installment', label: 'Měsíční splátka', amount: s.monthly_price })
    const annual = (s.next_billing || s.billing) === 'annual'
    o.push({
      what: 'renewal', amount: annual ? s.price_period : s.monthly_price,
      label: isLive(s) ? 'Obnovení na další období' : 'Pozdní platba ukončeného předplatného (předplatné se obnoví)',
    })
  }
  return o
}

/** `only` = nabídnout jen předvolenou položku (tlačítko „Zaplaceno“ u jedné pohledávky). */
export function MarkPaidModal({ s, debts, preset = null, only = false, onClose, onDone }) {
  const [opts] = useState(() => payOptions(s, debts).filter(o => !only || o.what === preset))
  const first = opts.find(o => o.what === preset) || opts[0] || null
  const [what, setWhat] = useState(first?.what || '')
  const [amount, setAmount] = useState(first ? String(Math.round(Number(first.amount) * 100) / 100) : '')
  const [method, setMethod] = useState('bank')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [done, setDone] = useState(null)
  // Jeden náhodný klíč na OTEVŘENÝ dialog: opakování (dvojklik, ztracená odpověď) zápis nezdvojí, nový dialog = nová platba.
  const [payKey] = useState(newPayKey)

  const pick = (w) => { setWhat(w); const o = opts.find(x => x.what === w); if (o) setAmount(String(Math.round(Number(o.amount) * 100) / 100)) }
  async function go() {
    if (busy) return
    const n = num(amount)
    if (!what) { setError('Vyberte, co bylo zaplaceno.'); return }
    if (!(n > 0)) { setError('Zadejte přijatou částku v Kč.'); return }
    if (!note.trim()) { setError('Doplňte poznámku (kdo, kdy a jak zaplatil).'); return }
    setBusy(true); setError(null)
    const r = await markPaid(s.id, what, n, method, note.trim(), payKey)
    setBusy(false)
    if (!r.ok) {
      // Platbu nejde použít (`saved:false`): server vše vrátil zpět — nevznikl zápis, doklad ani vratka.
      setError(notSaved(r) ? `Nic se nezapsalo — peníze vraťte zákazníkovi ručně. Důvod: ${errText(r)}` : errText(r)); return
    }
    onDone?.()
    setDone(r.data?.already ? `Tato platba už byla zapsaná dříve${r.data?.order_number ? ` (objednávka ${r.data.order_number})` : ''} — nic se nezměnilo.`
      : `Zapsáno: ${fmtKc(n)}${r.data?.revived ? ' — předplatné se platbou OBNOVILO' : ''}. Doklad se vystaví stejně jako u běžné platby.`)
  }

  return (
    <Modal open title={`Označit jako zaplacené — ${s.number}`} onClose={busy ? () => {} : onClose}>
      {done ? (
        <div className="space-y-4">
          <Notice>{done}</Notice>
          <div className="flex justify-end"><Button green onClick={onClose}>Hotovo</Button></div>
        </div>
      ) : opts.length === 0 ? (
        <div className="space-y-4">
          <Notice>U tohoto předplatného teď není co označit jako zaplacené.</Notice>
          <div className="flex justify-end"><Button onClick={onClose}>Zavřít</Button></div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="text-sm" style={{ color: '#1a2e22', lineHeight: 1.5 }}>
            Použijte, když peníze přišly mimo systém (hotově, převodem bez správného variabilního symbolu, terminálem…). Zápis vede stejnou cestou jako
            skutečná platba: prodlouží „zaplaceno do“, uhradí pohledávku nebo předplatné aktivuje / obnoví a vystaví doklad.
          </div>
          {error && <div data-sub-pay-error><Notice tone="bad">{error}</Notice></div>}
          <div><L>Co bylo zaplaceno</L>
            <select value={what} onChange={e => pick(e.target.value)} className={inputCls} style={inputStyle} disabled={busy}>
              {opts.map(o => <option key={o.what} value={o.what}>{o.label}</option>)}
            </select></div>
          <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))' }}>
            <div><L>Přijatá částka (Kč)</L><input type="number" min="0" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} className={inputCls} style={inputStyle} disabled={busy} /></div>
            <div><L>Způsob úhrady</L>
              <select value={method} onChange={e => setMethod(e.target.value)} className={inputCls} style={inputStyle} disabled={busy}>
                {METHODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select></div>
          </div>
          <div><L>Poznámka (povinná)</L>
            <textarea value={note} onChange={e => setNote(e.target.value)} rows={2} maxLength={500} className={inputCls} style={inputStyle} disabled={busy}
              placeholder="Např. hotově na pobočce 14. 12., převzal …" /></div>
          <div className="flex justify-end gap-2">
            <Button onClick={onClose} disabled={busy}>Zpět</Button>
            <Button green onClick={go} disabled={busy}>{busy ? 'Zapisuji…' : 'Označit jako zaplacené'}</Button>
          </div>
        </div>
      )}
    </Modal>
  )
}

const RESEND = [
  ['contract', 'Smlouvu o předplatném', 'E-mail se smlouvou (PDF) v jazyce zákazníka.'],
  ['confirmation', 'Potvrzení předplatného', 'Potvrzení koupě / obnovení se smlouvou a dokladem.'],
  ['payment_request', 'Výzvu k platbě', 'Platební údaje k otevřené platbě (první platba, dlužná splátka, zesplatnění, obnovení).'],
]

export function ResendModal({ s, onClose, onDone }) {
  const [busy, setBusy] = useState(null)
  const [msg, setMsg] = useState({})
  async function go(what) {
    if (busy) return
    setBusy(what); setMsg(m => ({ ...m, [what]: null }))
    const r = await resend(s.id, what)
    setBusy(null)
    setMsg(m => ({ ...m, [what]: r.ok ? { t: 'Zařazeno k odeslání — e-mail odejde do několika minut.' } : { bad: true, t: errText(r) } }))
    if (r.ok) onDone?.()
  }
  return (
    <Modal open title={`Poslat znovu — ${s.number}`} onClose={busy ? () => {} : onClose}>
      <div className="text-sm mb-3" style={{ color: '#1a2e22' }}>E-mail jde na adresu zákazníka <strong>{s.profiles?.email || '—'}</strong>. Odeslání uvidíte v časové ose (✉ čeká → ✉ odesláno).</div>
      <div className="space-y-2">
        {RESEND.map(([k, label, hint]) => (
          <div key={k} className="rounded-btn" style={{ padding: '8px 10px', background: '#f1faf7' }}>
            <div className="flex flex-wrap items-center gap-2">
              <div style={{ flex: 1, minWidth: 180 }}>
                <div className="text-sm font-extrabold" style={{ color: '#0f1a14' }}>{label}</div>
                <div className="text-xs" style={{ color: '#475569' }}>{hint}</div>
              </div>
              <Button small onClick={() => go(k)} disabled={!!busy}>{busy === k ? 'Odesílám…' : 'Poslat'}</Button>
            </div>
            {msg[k] && <div className="text-xs font-bold mt-1" style={{ color: msg[k].bad ? '#b91c1c' : '#15803d' }}>{msg[k].t}</div>}
          </div>
        ))}
      </div>
      <div className="flex justify-end mt-4"><Button onClick={onClose} disabled={!!busy}>Zavřít</Button></div>
    </Modal>
  )
}
