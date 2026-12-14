import { useState, useEffect, useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useSubscriptionState } from './subscriptions/subscriptionProbe'
import { listSubscriptions } from './subscriptions/subscriptionApi'
import { Notice, Spinner } from './accounting/crypto/cryptoUi'
import { errText } from './subscriptions/subscriptionFormat'
import SubOverview from './subscriptions/SubOverview'
import SubList from './subscriptions/SubList'
import SubDetail from './subscriptions/SubDetail'
import SubDebts from './subscriptions/SubDebts'
import SubRefunds from './subscriptions/SubRefunds'
import SubPlans from './subscriptions/SubPlans'
import SubSettings from './subscriptions/SubSettings'
import SubTesters from './subscriptions/SubTesters'

// Sekce Předplatné (P3 §3, kontrakt P12/P12b). Bez nasazeného SQL se v menu neukáže a na přímý odkaz
// zobrazí jen klidné upozornění. Data se obnovují realtime (subscriptions / subscription_events / subscription_refunds).
const TABS = ['Přehled', 'Předplatitelé', 'Pohledávky', 'Vratky', 'Tarify a nastavení', 'Testeři']

export default function Subscriptions() {
  const sub = useSubscriptionState()
  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useState(() => (TABS.includes(params.get('tab')) ? params.get('tab') : 'Přehled'))
  // odkaz zvenku (zvonek, Dashboard) na jinou záložku, když už je stránka otevřená
  const tabParam = params.get('tab')
  useEffect(() => { if (TABS.includes(tabParam)) setTab(tabParam) }, [tabParam])
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [tick, setTick] = useState(0)
  const openId = params.get('id')

  const load = useCallback(async () => {
    const r = await listSubscriptions()
    if (r.ok) { setRows(r.data || []); setError(null) } else setError(r.missing ? 'missing' : r.code)
    setLoading(false)
  }, [])

  useEffect(() => { if (sub.available) load() }, [sub.available, load, tick])
  useEffect(() => {
    if (!sub.available) return undefined
    let t = null
    const bump = () => { clearTimeout(t); t = setTimeout(() => setTick(x => x + 1), 800) }
    const ch = supabase.channel('velin-subscriptions')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'subscriptions' }, bump)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'subscription_events' }, bump)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'subscription_refunds' }, bump)
      .subscribe()
    // pojistka: realtime kanál může tiše vypadnout (uspání karty, síť) — při návratu na kartu a po 2 minutách obnovit
    const onVis = () => { if (!document.hidden) bump() }
    document.addEventListener('visibilitychange', onVis)
    const poll = setInterval(() => { if (!document.hidden) bump() }, 120000)
    return () => { clearTimeout(t); clearInterval(poll); document.removeEventListener('visibilitychange', onVis); supabase.removeChannel(ch) }
  }, [sub.available])

  const open = (id) => { const p = new URLSearchParams(params); if (id) p.set('id', id); else p.delete('id'); setParams(p, { replace: true }) }
  const go = (t) => { setTab(t); const p = new URLSearchParams(params); p.set('tab', t); setParams(p, { replace: true }) }
  const refresh = () => setTick(x => x + 1)

  if (!sub.known) return <Spinner />
  if (!sub.available) {
    return <Notice>Předplatné zatím není v databázi nasazené (čeká na schválení SQL). Sekce se zapne sama po nasazení.</Notice>
  }

  return (
    <div>
      <div className="flex gap-2 mb-5 flex-wrap">
        {TABS.map(t => (
          <button key={t} onClick={() => go(t)} className="rounded-btn text-sm font-extrabold uppercase tracking-wide cursor-pointer max-lg:min-h-[40px]"
            style={{ padding: '8px 18px', background: tab === t ? '#74FB71' : '#f1faf7', color: '#1a2e22', border: 'none', boxShadow: tab === t ? '0 4px 16px rgba(116,251,113,.35)' : 'none' }}>{t}</button>
        ))}
      </div>
      {error && error !== 'missing' && <div className="mb-3"><Notice tone="bad">Načtení seznamu se nezdařilo — {errText({ code: error })} <button onClick={refresh} className="underline font-bold cursor-pointer" style={{ background: 'none', border: 'none', color: 'inherit' }}>Zkusit znovu</button></Notice></div>}
      {loading ? <Spinner /> : (
        <>
          {tab === 'Přehled' && <SubOverview rows={rows} onOpen={open} onTab={go} tick={tick} />}
          {tab === 'Předplatitelé' && <SubList rows={rows} onOpen={open} onChanged={refresh} />}
          {tab === 'Pohledávky' && <SubDebts onOpen={open} tick={tick} />}
          {tab === 'Vratky' && <SubRefunds onOpen={open} tick={tick} />}
          {tab === 'Tarify a nastavení' && <><SubPlans annualPct={sub.settings?.annual_discount_pct ?? 8} /><div className="mt-5"><SubSettings /></div></>}
          {tab === 'Testeři' && <SubTesters />}
        </>
      )}
      {openId && <SubDetail id={openId} onClose={() => open(null)} onChanged={refresh} tick={tick} />}
    </div>
  )
}
