import { useState, useEffect, useCallback, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../../../lib/supabase'
import { CRYPTO_VIEWS } from '../../../lib/financeLinks'
import { useAdminIdentity } from '../../../hooks/useAdminIdentity'
import { useNow } from '../bank/bankLive'
import { loadOverview } from './cryptoApi'
import { reportCryptoOverview } from './cryptoBadgeStore'
import CryptoStatus from './CryptoStatus'
import CryptoRequests from './CryptoRequests'
import CryptoReview from './CryptoReview'
import CryptoRefunds from './CryptoRefunds'
import CryptoWallets from './CryptoWallets'
import CryptoSettings from './CryptoSettings'
import { Loading, LoadError } from '../../../components/ui/States'

const TOAST = { ok: ['#dcfce7', '#166534', '#86efac'], warn: ['#fef3c7', '#92400e', '#fcd34d'], bad: ['#fee2e2', '#b91c1c', '#fca5a5'] }

/** Realtime na krypto tabulky + pojistka 60 s; zapíná se až po ověření, že databázová část existuje. */
function useCryptoTick(enabled) {
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (!enabled) return undefined
    let timer = null
    const bump = () => { clearTimeout(timer); timer = setTimeout(() => setTick(t => t + 1), 800) }
    const channel = supabase.channel('velin-crypto-' + Math.random().toString(36).slice(2, 8))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'crypto_payment_requests' }, bump)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'crypto_transactions' }, bump)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'crypto_refunds' }, bump)
      .subscribe()
    const poll = setInterval(() => { if (!document.hidden) setTick(t => t + 1) }, 60000)
    return () => { clearTimeout(timer); clearInterval(poll); supabase.removeChannel(channel) }
  }, [enabled])
  return tick
}

// Finance → Krypto: platby kryptoměnou (požadavky, k vyřešení, vratky, peněženky a nastavení).
// Bez nasazené databázové části jen klidné upozornění — jeden dotaz, žádný kanál ani interval.
export default function CryptoTab() {
  const me = useAdminIdentity()
  const isSuper = me?.role === 'superadmin'
  const [gate, setGate] = useState('loading') // loading | ready | missing | forbidden | error
  const [overview, setOverview] = useState(null)
  // pohled jde otevřít odkazem /finance?tab=Krypto&view=refunds (lib/financeLinks.js)
  const [searchParams, setSearchParams] = useSearchParams()
  const viewParam = searchParams.get('view')
  const [view, setViewState] = useState(() => (CRYPTO_VIEWS.includes(viewParam) ? viewParam : 'requests'))
  useEffect(() => { if (CRYPTO_VIEWS.includes(viewParam)) setViewState(viewParam) }, [viewParam])
  const setView = (v) => {
    setViewState(v)
    setSearchParams(prev => { const n = new URLSearchParams(prev); if (v === 'requests') n.delete('view'); else n.set('view', v); return n }, { replace: true })
  }
  const [toast, setToast] = useState(null)
  const toastTimer = useRef(null)
  const alive = useRef(true)
  const tick = useCryptoTick(gate === 'ready')
  const now = useNow()

  const refresh = useCallback(async (first = false) => {
    const r = await loadOverview()
    if (!alive.current) return
    if (r.ok) { setOverview(r.overview); setGate('ready'); reportCryptoOverview(r.overview) }
    else if (first) setGate(r.code === 'forbidden' ? 'forbidden' : r.missing ? 'missing' : 'error')
  }, [])

  useEffect(() => {
    alive.current = true
    refresh(true)
    return () => { alive.current = false; clearTimeout(toastTimer.current) }
  }, [refresh])
  useEffect(() => { if (tick) refresh() }, [tick, refresh])

  const notify = useCallback((tone, text) => {
    clearTimeout(toastTimer.current)
    setToast({ tone, text })
    toastTimer.current = setTimeout(() => setToast(null), 7000)
  }, [])

  if (gate === 'loading') return <Loading />
  if (gate === 'error') return <LoadError error="Server neodpověděl — zkuste to za chvíli znovu." what="přehled krypto plateb" onRetry={() => { setGate('loading'); refresh(true) }} />
  if (gate !== 'ready') {
    return (
      <div className="p-5 rounded-card" style={{ background: '#fff', border: '1px solid #d4e8e0', color: '#1a2e22', fontSize: 14 }} data-crypto="unavailable">
        {gate === 'forbidden' ? 'K přehledu krypto plateb nemáte oprávnění.' : 'Platby kryptoměnou budou dostupné po nasazení databázové části.'}
      </div>
    )
  }

  const o = overview
  const todo = (Number(o.review) || 0) + (Number(o.failed_open) || 0) + (Number(o.overpaid) || 0) + (Number(o.unmatched) || 0)
  const refunds = (Number(o.refunds_awaiting_address) || 0) + (Number(o.refunds_ready) || 0)
  const views = [['requests', 'Čekající a přijaté platby'], ['review', `K vyřešení${todo ? ` (${todo})` : ''}`], ['refunds', `Vratky${refunds ? ` (${refunds})` : ''}`]]
  if (isSuper) views.push(['wallets', 'Peněženky a nastavení'])
  const tc = toast ? TOAST[toast.tone] || TOAST.ok : null
  const onChanged = () => refresh()

  return (
    <div data-crypto="tab">
      <CryptoStatus overview={o} now={now} onChanged={onChanged} notify={notify} />
      <div className="flex gap-1 mb-4 flex-wrap">
        {views.map(([k, l]) => (
          <button key={k} onClick={() => setView(k)} className="rounded-btn text-sm font-extrabold uppercase tracking-wide cursor-pointer max-lg:min-h-[36px]"
            style={{ padding: '6px 14px', border: 'none', background: view === k ? '#1a2e22' : '#f1faf7', color: view === k ? '#74FB71' : '#1a2e22', boxShadow: view === k ? '0 2px 8px rgba(26,46,34,.25)' : 'none' }}>
            {l}
          </button>
        ))}
      </div>
      {view === 'requests' && <CryptoRequests tick={tick} now={now} />}
      {view === 'review' && <CryptoReview tick={tick} notify={notify} onChanged={onChanged} />}
      {view === 'refunds' && <CryptoRefunds tick={tick} notify={notify} onChanged={onChanged} />}
      {view === 'wallets' && !isSuper && me && (
        <div className="p-4 rounded-card" data-crypto="wallets-superadmin-only" style={{ background: '#fff', border: '1px solid #d4e8e0', color: '#1a2e22', fontSize: 13 }}>
          Peněženky a nastavení krypto plateb spravuje jen hlavní správce. Platby, věci k vyřešení a vratky najdete v ostatních záložkách.
        </div>
      )}
      {view === 'wallets' && isSuper && (
        <>
          <CryptoWallets overview={o} notify={notify} onChanged={onChanged} />
          <CryptoSettings notify={notify} />
        </>
      )}
      {toast && (
        <div role="status" className="fixed z-[60] rounded-card shadow-card" onClick={() => setToast(null)}
          style={{ right: 16, bottom: 16, left: 16, maxWidth: 460, marginLeft: 'auto', padding: '12px 16px', fontSize: 13, fontWeight: 700, lineHeight: 1.5, cursor: 'pointer', background: tc[0], color: tc[1], border: `1px solid ${tc[2]}` }}>
          {toast.text}
        </div>
      )}
    </div>
  )
}
