import { useState, useEffect } from 'react'
import Modal from '../../components/ui/Modal'
import Button from '../../components/ui/Button'
import { Notice, inputCls, inputStyle } from '../accounting/crypto/cryptoUi'
import { listPlans, searchCustomers, adminCreate } from './subscriptionApi'
import { errText, fmtKc } from './subscriptionFormat'

// Ruční založení předplatného (admin_subscription_create): hotovost / převod mimo systém → „zaplaceno“ aktivuje hned;
// bez zaplacení vznikne předplatné „čeká na platbu“ (výzvu k převodu lze vystavit v detailu).
const L = ({ children }) => <label className="block text-xs font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>{children}</label>

export default function SubCreateModal({ onClose, onDone, presetUser = null }) {
  const [plans, setPlans] = useState([])
  const [q, setQ] = useState('')
  const [found, setFound] = useState([])
  const [user, setUser] = useState(presetUser)
  const [f, setF] = useState({ plan: '', billing: 'annual', payChannel: 'bank', paid: false, amount: '', method: 'bank', earlyStart: false, note: '' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const set = (k, v) => setF(x => ({ ...x, [k]: v }))

  useEffect(() => { listPlans().then(r => { if (r.ok) { const a = (r.data || []).filter(p => p.is_active); setPlans(a); if (a[0]) set('plan', a[0].code) } }) }, [])
  useEffect(() => {
    if (presetUser) return undefined
    const t = setTimeout(() => searchCustomers(q).then(r => setFound(r.ok ? r.data || [] : [])), 300)
    return () => clearTimeout(t)
  }, [q, presetUser])
  useEffect(() => { if (f.billing === 'monthly') set('payChannel', 'card') }, [f.billing])

  const plan = plans.find(p => p.code === f.plan)
  async function save() {
    if (!user) { setError('Vyberte zákazníka.'); return }
    if (f.paid && f.method === 'card') { setError('Kartou se platí jen přes web / appku (Stripe). Ručně zadejte hotovost nebo převod.'); return }
    setSaving(true); setError(null)
    const r = await adminCreate({ ...f, user: user.id })
    setSaving(false)
    if (!r.ok) { setError(errText(r)); return }
    const act = r.data?.activation
    if (act && act.success === false) { setError(`Předplatné ${r.data.number} založeno, ale aktivace selhala: ${errText({ code: act.error, data: act })}`); return }
    onDone(r.data?.subscription_id)
  }

  return (
    <Modal open title="Založit předplatné ručně" onClose={onClose} wide>
      <div className="space-y-4">
        {error && <Notice tone="bad">{error}</Notice>}
        <div>
          <L>Zákazník</L>
          {user ? (
            <div className="flex items-center gap-2 text-sm"><strong>{user.full_name || '—'}</strong><span style={{ color: '#6b8c7a' }}>{user.email}</span>
              {!presetUser && <Button small onClick={() => setUser(null)}>Změnit</Button>}</div>
          ) : (
            <>
              <input value={q} onChange={e => setQ(e.target.value)} placeholder="Jméno, e-mail nebo telefon" className={inputCls} style={inputStyle} autoFocus />
              <div className="mt-1 space-y-1">
                {found.map(c => (
                  <button key={c.id} onClick={() => setUser(c)} className="w-full text-left rounded-btn cursor-pointer text-sm" style={{ padding: '6px 10px', background: '#f1faf7', border: 'none' }}>
                    <strong>{c.full_name || '—'}</strong> <span style={{ color: '#6b8c7a' }}>{c.email} {c.phone}</span>
                    {!c.date_of_birth && <span className="font-bold" style={{ color: '#b45309' }}> · chybí datum narození</span>}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
        <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))' }}>
          <div><L>Tarif</L>
            <select value={f.plan} onChange={e => set('plan', e.target.value)} className={inputCls} style={inputStyle}>
              {plans.map(p => <option key={p.code} value={p.code}>{p.name} · {fmtKc(p.monthly_price)}/měs.</option>)}
            </select></div>
          <div><L>Platba</L>
            <select value={f.billing} onChange={e => set('billing', e.target.value)} className={inputCls} style={inputStyle}>
              <option value="annual">Ročně</option><option value="monthly">Měsíčně (jen karta)</option>
            </select></div>
          <div><L>Způsob</L>
            <select value={f.payChannel} onChange={e => set('payChannel', e.target.value)} className={inputCls} style={inputStyle} disabled={f.billing === 'monthly'}>
              <option value="bank">Převod / QR / hotově</option><option value="card">Karta</option><option value="crypto">Kryptoměna</option>
            </select></div>
        </div>
        {plan && <div className="text-xs" style={{ color: '#475569' }}>Max. {plan.max_rental_days} dní · pauza {plan.pause_days} dní · {plan.staffed_branches ? 'i obslužné pobočky' : 'jen samoobslužné pobočky'} · doprava {plan.delivery_km_rate} Kč/km</div>}
        <label className="flex items-center gap-2 text-sm font-bold cursor-pointer">
          <input type="checkbox" checked={f.paid} onChange={e => set('paid', e.target.checked)} /> Zaplaceno mimo systém (hotově / převodem) — aktivovat hned
        </label>
        {f.paid && (
          <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))' }}>
            <div><L>Přijatá částka (prázdné = cena první platby)</L><input type="number" value={f.amount} onChange={e => set('amount', e.target.value)} className={inputCls} style={inputStyle} /></div>
            <div><L>Přijato</L>
              <select value={f.method} onChange={e => set('method', e.target.value)} className={inputCls} style={inputStyle}>
                <option value="bank">Převodem</option><option value="cash">Hotově</option>
              </select></div>
          </div>
        )}
        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <input type="checkbox" checked={f.earlyStart} onChange={e => set('earlyStart', e.target.checked)} /> Zákazník souhlasí s čerpáním hned (jinak první jízda nejdříve 15. den od zaplacení)
        </label>
        <div><L>Poznámka</L><input value={f.note} onChange={e => set('note', e.target.value)} className={inputCls} style={inputStyle} /></div>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} disabled={saving}>Zrušit</Button>
          <Button green onClick={save} disabled={saving || !user || !f.plan}>{saving ? 'Zakládám…' : 'Založit'}</Button>
        </div>
      </div>
    </Modal>
  )
}
