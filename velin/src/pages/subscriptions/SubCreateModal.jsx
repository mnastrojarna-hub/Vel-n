import { useState, useEffect } from 'react'
import Modal from '../../components/ui/Modal'
import Button from '../../components/ui/Button'
import { Notice, CopyBtn, inputCls, inputStyle } from '../accounting/crypto/cryptoUi'
import { listPlans, searchCustomers, adminCreate } from './subscriptionApi'
import { errText, fmtKc, BUY_LINK } from './subscriptionFormat'
import SubCodeField, { parseCodes } from './SubCodeField'

// Ruční založení předplatného (admin_subscription_create): hotovost / převod mimo systém → „zaplaceno“ aktivuje hned;
// bez zaplacení vznikne předplatné „čeká na platbu“ (výzvu k převodu lze vystavit v detailu).
// Platbu KARTOU (a tedy i měsíční platbu) obsluha založit nemůže: kartové předplatné potřebuje předplatné ve Stripe,
// které vznikne jen tím, že zákazník zadá kartu sám (web / appka). Ručně založené „kartové“ předplatné by ho nemělo
// a pozdější akce karty by selhaly (no_card_subscription) — proto se nabízí odkaz pro zákazníka (R2 nález 13).
const L = ({ children }) => <label className="block text-xs font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>{children}</label>

export default function SubCreateModal({ onClose, onDone, presetUser = null }) {
  const [plans, setPlans] = useState([])
  const [q, setQ] = useState('')
  const [found, setFound] = useState([])
  const [user, setUser] = useState(presetUser)
  const [f, setF] = useState({ plan: '', billing: 'annual', payChannel: 'bank', paid: false, amount: '', method: 'bank', earlyStart: false, note: '', codes: '' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [created, setCreated] = useState(null)   // založeno, ale aktivace selhala → jen „Otevřít předplatné“ (žádné druhé založení)
  const [plansState, setPlansState] = useState('loading')
  const set = (k, v) => setF(x => ({ ...x, [k]: v }))

  useEffect(() => { listPlans().then(r => {
    if (!r.ok) { setPlansState('error'); return }
    const a = (r.data || []).filter(p => p.is_active); setPlans(a); setPlansState(a.length ? 'ready' : 'empty'); if (a[0]) set('plan', a[0].code)
  }) }, [])
  useEffect(() => {
    if (presetUser) return undefined
    const t = setTimeout(() => searchCustomers(q).then(r => setFound(r.ok ? r.data || [] : [])), 300)
    return () => clearTimeout(t)
  }, [q, presetUser])
  const byCard = f.billing === 'monthly' || f.payChannel === 'card'

  const plan = plans.find(p => p.code === f.plan)
  async function save() {
    if (saving || created) return
    if (!user) { setError('Vyberte zákazníka.'); return }
    if (byCard) { setError('Předplatné placené kartou si zákazník uzavírá sám — pošlete mu odkaz níže.'); return }
    if (f.paid && f.method === 'card') { setError('Kartou se platí jen přes web / appku (Stripe). Ručně zadejte hotovost nebo převod.'); return }
    setSaving(true); setError(null)
    const r = await adminCreate({ ...f, user: user.id, codes: parseCodes(f.codes) })
    setSaving(false)
    if (!r.ok) {
      // kód odmítnutý serverem: předplatné nevzniklo — důvod s názvem kódu (větu posílá server česky)
      const bad = r.data?.bad_code
      setError(bad ? `Kód ${bad}: ${r.data.message || errText(r)} Předplatné se nezaložilo — kód opravte nebo smažte.`
        : r.missing ? 'Slevové kódy u předplatného databáze zatím neumí — založte předplatné bez kódu.' : errText(r))
      return
    }
    const act = r.data?.activation
    if (act && act.success === false) {
      setCreated(r.data?.subscription_id || true)
      setError(`Předplatné ${r.data.number} je ZALOŽENÉ (čeká na platbu), ale aktivace selhala: ${errText({ code: act.error, data: act })} Otevřete ho a platbu zapište tlačítkem „Označit jako zaplacené“.`)
      return
    }
    onDone(r.data?.subscription_id)
  }

  return (
    <Modal open title="Založit předplatné ručně" onClose={saving ? () => {} : created ? () => onDone(created === true ? null : created) : onClose} wide>
      <div className="space-y-4">
        {error && <Notice tone="bad">{error}</Notice>}
        {plansState === 'empty' && <Notice>Žádný tarif není „v prodeji“ — zapněte ho v záložce Tarify a nastavení.</Notice>}
        {plansState === 'error' && <Notice tone="bad">Tarify se nepodařilo načíst — zavřete okno a zkuste to znovu.</Notice>}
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
            <select value={f.billing === 'monthly' ? 'card' : f.payChannel} onChange={e => set('payChannel', e.target.value)} className={inputCls} style={inputStyle} disabled={f.billing === 'monthly'}>
              <option value="bank">Převod / QR / hotově</option><option value="card">Karta — zadá zákazník sám</option><option value="crypto">Kryptoměna</option>
            </select></div>
        </div>
        {plan && <div className="text-xs" style={{ color: '#475569' }}>Max. {plan.max_rental_days} dní · pauza {plan.pause_days} dní · {plan.staffed_branches ? 'i obslužné pobočky' : 'jen samoobslužné pobočky'} · doprava {plan.delivery_km_rate} Kč/km</div>}
        {byCard && (
          <Notice>
            <strong>{f.billing === 'monthly' ? 'Měsíční platba jde jen kartou' : 'Platba kartou'} — kartu zadá zákazník sám.</strong> Předplatné placené kartou
            vzniká zadáním karty na zabezpečené platební stránce, proto ho nejde založit ručně. Pošlete zákazníkovi odkaz, kde si tarif
            vybere a kartu zadá (stejně to jde v aplikaci): <span className="font-mono">{BUY_LINK}</span> <CopyBtn value={BUY_LINK} label="Kopírovat odkaz" />
            <div className="mt-1">Ručně lze založit roční předplatné placené převodem, hotově nebo kryptoměnou. Stávajícímu předplatiteli nastavíte měsíční
            platbu v jeho detailu („Přejít na měsíční platbu“) — odkaz pro zadání karty mu přijde e-mailem.</div>
          </Notice>
        )}
        {!byCard && <SubCodeField plan={f.plan} billing={f.billing} channel={f.payChannel} value={f.codes} onChange={v => set('codes', v)} />}
        {!byCard && <label className="flex items-center gap-2 text-sm font-bold cursor-pointer">
          <input type="checkbox" checked={f.paid} onChange={e => set('paid', e.target.checked)} /> Zaplaceno mimo systém (hotově / převodem) — aktivovat hned
        </label>}
        {!byCard && f.paid && (
          <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))' }}>
            <div><L>Přijatá částka (prázdné = cena první platby{parseCodes(f.codes).length ? ' po slevě' : ''})</L><input type="number" value={f.amount} onChange={e => set('amount', e.target.value)} className={inputCls} style={inputStyle} /></div>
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
          {created ? <Button green onClick={() => onDone(created === true ? null : created)}>Otevřít předplatné</Button> : (
            <>
              <Button onClick={onClose} disabled={saving}>Zrušit</Button>
              <Button green onClick={save} disabled={saving || !user || !f.plan || byCard}>{saving ? 'Zakládám…' : 'Založit'}</Button>
            </>
          )}
        </div>
      </div>
    </Modal>
  )
}
