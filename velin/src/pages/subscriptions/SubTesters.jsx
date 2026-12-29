import { useState, useEffect, useCallback } from 'react'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import { Loading, LoadError } from '../../components/ui/States'
import { Notice, inputCls, inputStyle } from '../accounting/crypto/cryptoUi'
import { listTesters, setTester, searchCustomers } from './subscriptionApi'
import { errText, loadErrText, fmtDT } from './subscriptionFormat'

// Tichý režim zkoušek (subscription_testers): tyto účty vidí prodej předplatného i při vypnutých přepínačích
// (web, appka). Seznam je jen v databázi (ne v app_settings — ta je veřejná).
export default function SubTesters() {
  const [rows, setRows] = useState(null)
  const [q, setQ] = useState('')
  const [found, setFound] = useState([])
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(null)
  const [loadErr, setLoadErr] = useState(null)
  const load = useCallback(async () => { const r = await listTesters(); if (r.ok) setRows(r.data || []); setLoadErr(r.ok ? null : loadErrText(r)) }, [])
  useEffect(() => { load() }, [load])
  useEffect(() => { const t = setTimeout(() => searchCustomers(q).then(r => setFound(r.ok ? r.data || [] : [])), 300); return () => clearTimeout(t) }, [q])

  async function toggle(userId, add) {
    if (busy) return
    setErr(null); setBusy(userId)
    const r = await setTester(userId, add, add ? 'Velín' : null)
    setBusy(null)
    if (!r.ok) { setErr(errText(r)); return }
    setQ(''); load()
  }
  if (!rows) return loadErr ? <LoadError error={loadErr} onRetry={load} what="testovací účty" /> : <Loading />
  const ids = new Set(rows.map(r => r.user_id))
  return (
    <Card>
      <h3 className="text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>Testovací účty</h3>
      <div className="text-xs mb-3" style={{ color: '#6b8c7a' }}>Vidí nabídku a mohou koupit předplatné i při vypnutých přepínačích prodeje — pro zkoušku před spuštěním.</div>
      <LoadError error={loadErr} onRetry={load} what="testovací účty" />
      {err && <div className="mb-2"><Notice tone="bad">{err}</Notice></div>}
      <div className="space-y-1.5 mb-4">
        {rows.map(t => (
          <div key={t.user_id} className="flex flex-wrap items-center gap-2 text-sm rounded-btn" style={{ padding: '6px 10px', background: '#f1faf7' }}>
            <strong>{t.profiles?.full_name || '—'}</strong><span style={{ color: '#6b8c7a' }}>{t.profiles?.email}</span>
            <span className="text-xs" style={{ color: '#6b8c7a' }}>od {fmtDT(t.created_at)}</span>
            <div className="ml-auto"><Button small onClick={() => toggle(t.user_id, false)} disabled={!!busy} style={{ color: '#b91c1c' }}>{busy === t.user_id ? 'Odebírám…' : 'Odebrat'}</Button></div>
          </div>
        ))}
        {rows.length === 0 && <div className="text-sm" style={{ color: '#6b8c7a' }}>Žádné testovací účty.</div>}
      </div>
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="Přidat: jméno, e-mail nebo telefon" className={inputCls} style={{ ...inputStyle, maxWidth: 360 }} />
      <div className="mt-1 space-y-1">
        {found.filter(c => !ids.has(c.id)).map(c => (
          <button key={c.id} onClick={() => toggle(c.id, true)} disabled={!!busy} className="block w-full text-left rounded-btn cursor-pointer text-sm" style={{ padding: '6px 10px', background: '#fff', border: '1px solid #d4e8e0' }}>
            + <strong>{c.full_name || '—'}</strong> <span style={{ color: '#6b8c7a' }}>{c.email}</span>
          </button>
        ))}
      </div>
    </Card>
  )
}
