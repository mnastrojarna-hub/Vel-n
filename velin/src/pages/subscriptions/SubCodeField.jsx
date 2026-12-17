import { useState, useEffect } from 'react'
import Button from '../../components/ui/Button'
import { inputCls, inputStyle } from '../accounting/crypto/cryptoUi'
import { discountSupported, quoteCodes } from './subscriptionApi'
import { errText, fmtKc } from './subscriptionFormat'

// Slevový kód / dárkový poukaz při ručním založení předplatného (admin_subscription_create … p_codes).
// Pole se ukáže, až když databáze slevy u předplatného umí (sloupec subscriptions.discount_codes); platnost a výši
// slevy počítá server (RPC subscription_quote — stejný výpočet jako při koupi na webu). Kódy ze Slevomatu server odmítne.
export const parseCodes = (t) => [...new Set(String(t || '').toUpperCase().split(/[\s,;]+/).filter(Boolean))]
const L = ({ children }) => <label className="block text-xs font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>{children}</label>

export default function SubCodeField({ plan, billing, channel, value, onChange }) {
  const [on, setOn] = useState(false)
  const [q, setQ] = useState(null)   // { ok, text } | { ok, data }
  const [busy, setBusy] = useState(false)
  useEffect(() => { let live = true; discountSupported().then(v => { if (live) setOn(v) }); return () => { live = false } }, [])
  useEffect(() => { setQ(null) }, [plan, billing, channel, value])
  if (!on) return null
  const codes = parseCodes(value)

  async function check() {
    if (busy || !codes.length || !plan) return
    setBusy(true)
    const r = await quoteCodes(plan, billing, channel, codes)
    setBusy(false)
    if (r.ok) { setQ({ ok: true, data: r.data }); return }
    const d = r.data || {}
    setQ({ ok: false, text: d.bad_code ? `Kód ${d.bad_code}: ${d.message || errText(r)}` : errText(r) })
  }
  const d = q?.ok ? q.data : null
  return (
    <div>
      <L>Slevový kód / dárkový poukaz (nepovinné)</L>
      <div className="flex gap-2 flex-wrap">
        <input value={value} onChange={e => onChange(e.target.value)} placeholder="Kód, více kódů oddělte čárkou" className={inputCls}
          style={{ ...inputStyle, flex: '1 1 220px', textTransform: 'uppercase' }} />
        <Button small onClick={check} disabled={busy || !codes.length || !plan}>{busy ? 'Ověřuji…' : 'Ověřit kód'}</Button>
      </div>
      <div className="text-xs mt-1" style={{ color: '#475569' }}>Sleva platí jen na první období; obnovení je za běžnou cenu. Kódy ze Slevomatu na předplatné nejdou.</div>
      {q && !q.ok && <div className="text-sm font-bold mt-1" style={{ color: '#b91c1c' }}>{q.text}</div>}
      {d && (
        <div className="text-sm mt-1" style={{ color: '#14643a' }}>
          {(d.codes || []).map(c => <div key={c.code}><strong>{c.code}</strong> ({c.kind === 'voucher' ? 'dárkový poukaz' : 'slevový kód'}): −{fmtKc(c.amount)}</div>)}
          <div className="font-bold">Běžná cena {fmtKc(d.list_price)} → po slevě {fmtKc(d.total)} · první platba {fmtKc(d.first_amount)}</div>
        </div>
      )}
    </div>
  )
}
