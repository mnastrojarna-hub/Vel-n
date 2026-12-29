import { useState, useEffect, useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useSubscriptionState } from './subscriptions/subscriptionProbe'
import { listSubscriptions } from './subscriptions/subscriptionApi'
import Tabs, { useTabParam } from '../components/ui/Tabs'
import { Loading, LoadError } from '../components/ui/States'
import { Notice } from './accounting/crypto/cryptoUi'
import { loadErrText } from './subscriptions/subscriptionFormat'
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
  const [tab, setTab] = useTabParam(TABS, { page: 'Subscriptions' })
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
  const refresh = () => setTick(x => x + 1)
  const blind = !!error && !rows.length   // seznam se nenačetl → netvářit se, že žádné předplatné není

  if (!sub.known) return <Loading />
  if (!sub.available) {
    return <Notice>Předplatné zatím není v databázi nasazené (čeká na schválení SQL). Sekce se zapne sama po nasazení.</Notice>
  }

  return (
    <div>
      <Tabs tabs={TABS.map(t => ({ key: t, label: t }))} active={tab} onChange={setTab} />
      <LoadError error={error && error !== 'missing' ? loadErrText({ code: error }) : null} onRetry={refresh} what="seznam předplatných" />
      {loading ? <Loading /> : (
        <>
          {tab === 'Přehled' && !blind && <SubOverview rows={rows} onOpen={open} onTab={setTab} tick={tick} />}
          {tab === 'Předplatitelé' && !blind && <SubList rows={rows} onOpen={open} onChanged={refresh} />}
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
