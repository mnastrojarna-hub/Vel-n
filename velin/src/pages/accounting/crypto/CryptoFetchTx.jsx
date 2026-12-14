import { useState, useEffect } from 'react'
import Button from '../../../components/ui/Button'
import { TXID_RE, fetchTx, fetchTxAvailable } from './cryptoHardening'
import { ASSETS, errorText, fmtCrypto, reqStatusOf, txStatusText } from './cryptoFormat'
import { inputCls, inputStyle } from './cryptoUi'

// K vyřešení → „Dohledat platbu podle ID transakce“: zákazník tvrdí, že zaplatil, ale převod v seznamu není
// (běžná synchronizace ho minula). Server transakci najde u zdroje dat sítě, zapíše převody na NAŠE adresy
// a spáruje je stejnými pravidly jako automatika. Formulář se ukáže jen když to server umí (fetchTxAvailable).
export default function CryptoFetchTx({ onDone }) {
  const [known, setKnown] = useState(false)
  const [asset, setAsset] = useState('btc')
  const [txid, setTxid] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  useEffect(() => { let on = true; fetchTxAvailable().then(v => { if (on) setKnown(v) }); return () => { on = false } }, [])
  if (!known) return null

  async function go(e) {
    e.preventDefault()
    if (busy) return
    const t = txid.trim()
    if (!TXID_RE.test(t)) { setMsg({ tone: 'bad', text: errorText('bad_txid') }); return }
    setBusy(true); setMsg(null)
    const r = await fetchTx(asset, t)
    setBusy(false)
    if (r.lost) { setMsg({ tone: 'warn', text: 'Odpověď nedorazila — hledání možná proběhlo. Seznam níže se obnovil; když v něm převod není, zkuste to znovu.' }); onDone(); return }
    if (r.missing) { setMsg({ tone: 'warn', text: 'Dohledání podle ID transakce bude dostupné po nasazení serverové části.' }); return }
    if (!r.ok) { setMsg({ tone: 'bad', text: errorText(r.code) }); return }
    const list = Array.isArray(r.data.transfers) ? r.data.transfers : []
    const paired = list.filter(x => x.matched)
    const lines = list.map(x => `${fmtCrypto(x.amount, asset)} — ${x.matched ? `spárováno s platbou (${reqStatusOf(x.status).label.toLowerCase()})` : `bez platby (${txStatusText(x.status)})`}`)
    const tail = paired.length === list.length ? 'Platbu najdete v záložce Čekající a přijaté platby.'
      : 'Nespárovaný převod najdete níže v Nespárovaných převodech — spárujte ho s platbou ručně.'
    setMsg({ tone: 'ok', text: `Nalezeno převodů na naše adresy: ${Number(r.data.found) || list.length}. ${lines.join('; ')}. ${tail}` })
    setTxid('')
    onDone()
  }

  const color = { ok: '#15803d', warn: '#b45309', bad: '#dc2626' }
  return (
    <form onSubmit={go} className="p-3 mb-4 rounded-card" data-crypto-fetch-tx style={{ background: '#fff', border: '1px solid #d4e8e0', fontSize: 13 }}>
      <div className="text-xs font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>Dohledat platbu podle ID transakce</div>
      <div className="mb-2" style={{ color: '#4a6357' }}>Zákazník poslal peníze, ale platbu tu nevidíte? Vyberte minci a vložte ID transakce (z jeho peněženky nebo z prohlížeče sítě).</div>
      <div className="flex flex-wrap items-center gap-2">
        <select value={asset} onChange={e => setAsset(e.target.value)} disabled={busy} aria-label="Mince" className="rounded-btn text-sm outline-none" style={{ ...inputStyle, width: 190 }}>
          {Object.entries(ASSETS).map(([k, a]) => <option key={k} value={k}>{a.name}</option>)}
        </select>
        <input value={txid} onChange={e => setTxid(e.target.value)} disabled={busy} placeholder="ID transakce (64 znaků)" aria-label="ID transakce" autoComplete="off" spellCheck={false}
          className={`${inputCls} font-mono`} style={{ ...inputStyle, flex: '1 1 260px', width: 'auto' }} />
        <Button small green type="submit" disabled={busy || !txid.trim()}>{busy ? 'Hledám…' : 'Dohledat'}</Button>
      </div>
      {msg && <div className="mt-2 font-bold" role="status" data-fetch-tx-result={msg.tone} style={{ color: color[msg.tone], lineHeight: 1.5 }}>{msg.text}</div>}
    </form>
  )
}
