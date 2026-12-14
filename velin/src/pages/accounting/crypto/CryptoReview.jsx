import { useState, useEffect, useRef, useCallback } from 'react'
import Button from '../../../components/ui/Button'
import { ignoreTransaction, loadReview, processRequest, resolveRequest } from './cryptoApi'
import { KIND, errorText, fmtCrypto, fmtCzk, fmtDateTime, reasonText, reqStatusOf, shortTx, txUrl } from './cryptoFormat'
import { ExtLink, Notice, Pill, Spinner, TargetLink } from './cryptoUi'
import CryptoNoteDialog from './CryptoNoteDialog'
import CryptoPairDialog from './CryptoPairDialog'

const card = { background: '#fff', border: '1px solid #d4e8e0', fontSize: 13 }

// K vyřešení: požadavky review / failed (bez založené vratky) / přeplatky + nespárované převody.
export default function CryptoReview({ tick, notify, onChanged }) {
  const [data, setData] = useState(null)
  const [state, setState] = useState('loading')
  const [dlg, setDlg] = useState(null)
  const [pairTx, setPairTx] = useState(null)
  const seq = useRef(0)

  const load = useCallback(async () => {
    const my = ++seq.current
    const r = await loadReview()
    if (my !== seq.current) return
    if (r.ok) { setData(r); setState('ready') } else setState(s => (s === 'ready' ? s : r.missing ? 'missing' : 'error'))
  }, [])
  useEffect(() => { load() }, [load])
  useEffect(() => { if (tick) load() }, [tick]) // eslint-disable-line react-hooks/exhaustive-deps

  const done = (text) => { setDlg(null); setPairTx(null); notify('ok', text); load(); onChanged() }
  function act(q, action) {
    const cfg = {
      accept: { title: 'Přijmout nižší částku', text: `Platba se uzná jako plná (přijato ${fmtCrypto(q.received_crypto, q.asset)} z ${fmtCrypto(q.amount_crypto, q.asset)}) a cíl se potvrdí.`, label: 'Přijmout' },
      refund: { title: 'Založit vratku celé platby', text: `Vrátí se vše přijaté (${fmtCrypto(q.received_crypto, q.asset)}) ve stejné minci. Zákazník zadá adresu; vratka se objeví v záložce Vratky.`, label: 'Založit vratku', required: true, danger: true },
      dismiss: { title: 'Zavřít bez peněz', text: 'Na požadavek nepřišly žádné peníze — zavře se.', label: 'Zavřít', required: true },
      followup_done: { title: 'Přeplatek vyřízen', text: 'Potvrďte, že jste o přeplatku rozhodli (vrátili ho ručně, nebo ho zákazník nechce vrátit).', label: 'Vyřízeno', required: true },
    }[action]
    setDlg({ ...cfg, run: async (note) => {
      const r = await resolveRequest(q.id, action, note)
      if (!r.ok) return { ok: false, text: errorText(r.code) }
      if (action === 'accept') {
        const p = await processRequest(q.id)
        done(p.ok ? 'Nižší částka přijata a platba potvrzena.' : 'Nižší částka přijata — potvrzení cíle provede automatická synchronizace.')
      } else done(action === 'refund' ? 'Vratka založena — najdete ji v záložce Vratky.' : 'Uloženo.')
      return { ok: true }
    } })
  }

  if (state === 'loading') return <Spinner />
  if (state === 'missing') return <Notice>Seznam bude dostupný po nasazení databázové části.</Notice>
  if (state === 'error') return <Notice tone="bad">Nepodařilo se načíst. <button onClick={load} className="underline font-bold cursor-pointer" style={{ background: 'none', border: 'none', color: 'inherit' }}>Zkusit znovu</button></Notice>

  const reqs = data.requests
  return (
    <div>
      <div className="mb-2 text-xs font-extrabold uppercase tracking-wide" style={{ color: '#1a2e22' }}>Platby k rozhodnutí ({reqs.length})</div>
      {reqs.length === 0 && <Notice>Žádná platba nečeká na rozhodnutí.</Notice>}
      {reqs.map(q => {
        const recv = Number(q.received_crypto) || 0
        const over = q.followup === 'overpaid' && !q.followup_done_at
        return (
          <div key={q.id} className="p-3 mb-2 rounded-card" style={card}>
            <div className="flex flex-wrap items-center gap-2 mb-1"><Pill s={over && q.status === 'paid' ? { label: 'Přeplatek', color: '#b45309', bg: '#fef3c7' } : reqStatusOf(q.status)} /><b>{KIND[q.kind] || q.kind}</b> <TargetLink bookingId={q.booking_id} orderId={q.order_id} /></div>
            <div>Očekáváno {fmtCrypto(q.amount_crypto, q.asset)} ({fmtCzk(q.amount_czk)}) · přijato <b>{fmtCrypto(recv, q.asset)}</b> · {fmtDateTime(q.created_at)}</div>
            {(q.reason || over) && <div style={{ color: '#b45309', fontWeight: 700 }}>{over && q.status === 'paid' ? `Přeplatek ${fmtCrypto(recv - Number(q.amount_crypto), q.asset)} — rozhodněte o vrácení.` : reasonText(q.reason)}</div>}
            {(q.txids || []).map(t => <div key={t}><ExtLink href={txUrl(q.asset, t)}><span className="font-mono">{shortTx(t)}</span> ↗</ExtLink></div>)}
            <div className="flex flex-wrap gap-2 mt-2">
              {q.status === 'review' && q.reason === 'underpaid' && <Button small green onClick={() => act(q, 'accept')}>Přijmout nižší částku</Button>}
              {['review', 'failed'].includes(q.status) && recv > 0 && <Button small onClick={() => act(q, 'refund')}>Založit vratku</Button>}
              {q.status === 'review' && recv === 0 && <Button small onClick={() => act(q, 'dismiss')}>Zavřít bez peněz</Button>}
              {over && <Button small onClick={() => act(q, 'followup_done')}>Přeplatek vyřízen</Button>}
            </div>
          </div>
        )
      })}

      <div className="mt-5 mb-2 text-xs font-extrabold uppercase tracking-wide" style={{ color: '#1a2e22' }}>Nespárované převody ({data.transfers.length})</div>
      {data.transfers.length === 0 && <Notice>Všechny přijaté převody jsou spárované.</Notice>}
      {data.transfers.map(t => (
        <div key={t.id} className="p-3 mb-2 rounded-card" style={card}>
          <div><b>{fmtCrypto(t.amount, t.asset)}</b> · {fmtDateTime(t.block_time || t.first_seen_at)} · potvrzení {t.confirmations} · <ExtLink href={txUrl(t.asset, t.txid)}><span className="font-mono">{shortTx(t.txid)}</span> ↗</ExtLink></div>
          <div style={{ color: '#4a6357', overflowWrap: 'anywhere' }}>na adresu <span className="font-mono">{t.address}</span></div>
          <div className="flex flex-wrap gap-2 mt-2">
            <Button small green onClick={() => setPairTx(t)}>Spárovat s…</Button>
            <Button small onClick={() => setDlg({ title: 'Ignorovat převod', text: 'Převod se nebude párovat (např. vlastní převod mezi peněženkami).', label: 'Ignorovat', required: true,
              run: async (note) => { const r = await ignoreTransaction(t.id, note); if (!r.ok) return { ok: false, text: errorText(r.code) }; done('Převod ignorován.'); return { ok: true } } })}>Ignorovat</Button>
          </div>
        </div>
      ))}

      {dlg && <CryptoNoteDialog title={dlg.title} text={dlg.text} confirmLabel={dlg.label} required={dlg.required} danger={dlg.danger} onConfirm={dlg.run} onClose={() => setDlg(null)} />}
      {pairTx && <CryptoPairDialog tx={pairTx} onClose={() => setPairTx(null)} onDone={done} />}
    </div>
  )
}
