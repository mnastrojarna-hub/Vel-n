import { useState, useEffect, useRef, useCallback } from 'react'
import Button from '../../../components/ui/Button'
import { ignoreTransaction, loadReview, processRequest, resolveRequest, mailRefundAddressRequest } from './cryptoApi'
import { hardeningAvailable, resolveNew, reviewActionKnown } from './cryptoHardening'
import { KIND, errorText, fmtCrypto, fmtCzk, fmtDateTime, reasonText, reqStatusOf, shortTx, txUrl } from './cryptoFormat'
import { ExtLink, Notice, Pill, Spinner, TargetLink } from './cryptoUi'
import CryptoNoteDialog from './CryptoNoteDialog'
import CryptoPairDialog from './CryptoPairDialog'
import CryptoFetchTx from './CryptoFetchTx'
import CryptoRequestDetail from './CryptoRequestDetail'

const card = { background: '#fff', border: '1px solid #d4e8e0', fontSize: 13 }

// K vyřešení: požadavky review / failed (bez založené vratky) / přeplatky + nespárované převody + dohledání převodu
// podle ID transakce (když ho běžná synchronizace minula).
export default function CryptoReview({ tick, notify, onChanged }) {
  const [data, setData] = useState(null)
  const [state, setState] = useState('loading')
  const [dlg, setDlg] = useState(null)
  const [pairTx, setPairTx] = useState(null)
  const [openId, setOpenId] = useState(null) // detail jiné platby téhož cíle (odkaz z chybové hlášky)
  const seq = useRef(0)
  // nová rozhodnutí (přijmout z jiného důvodu, zpracovat znovu) jen když je server umí
  const [hard, setHard] = useState(false)
  useEffect(() => { let on = true; hardeningAvailable().then(v => { if (on) setHard(v) }); return () => { on = false } }, [])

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
      accept_any: { title: 'Přijmout platbu', text: `Platba se uzná tak, jak přišla (přijato ${fmtCrypto(q.received_crypto, q.asset)} z ${fmtCrypto(q.amount_crypto, q.asset)}), a cíl se potvrdí. Použijte jen když jste důvod zkontrolovali — jinak platbu vraťte.`, label: 'Přijmout', required: true },
      retry: { title: 'Zpracovat znovu', text: 'Platba se vrátí do zpracování a potvrzení cíle se zkusí znovu stejnými pravidly jako poprvé (nic se nepřijímá navíc).', label: 'Zpracovat znovu' },
      followup_done: { title: 'Přeplatek vyřízen', text: 'Potvrďte, že jste o přeplatku rozhodli (vrátili ho ručně, nebo ho zákazník nechce vrátit).', label: 'Vyřízeno', required: true },
    }[action]
    setDlg({ ...cfg, run: async (note) => {
      const isNew = action === 'accept_any' || action === 'retry'
      const r = isNew ? await resolveNew(q.id, action === 'retry' ? 'retry' : 'accept', note, ['review', 'failed'], action) : await resolveRequest(q.id, action, note)
      if (!r.ok && r.missing && isNew) { setDlg(null); notify('warn', 'Tuto akci server zatím neumí — bude dostupná po nasazení úprav krypto plateb. Zatím můžete platbu vrátit („Založit vratku“).'); load(); return { ok: true } }
      // k témuž cíli čeká jiná platba s penězi → odkaz přímo na ni (nejdřív se musí rozhodnout o ní)
      if (!r.ok && r.code === 'other_request_has_money' && r.data?.other_request_id) {
        const other = r.data.other_request_id
        return { ok: false, text: <>{errorText(r.code)} <button type="button" onClick={() => { setDlg(null); setOpenId(other) }} className="underline cursor-pointer" style={{ background: 'none', border: 'none', padding: 0, color: '#2563eb', fontWeight: 800 }}>Otevřít tu platbu ↗</button></> }
      }
      if (!r.ok) return { ok: false, text: errorText(r.code) }
      if (isNew) {
        const p = await processRequest(q.id)
        done(p.ok ? (action === 'retry' ? 'Platba znovu zpracována — výsledek vidíte v seznamu.' : 'Platba přijata a potvrzena.')
          : 'Uloženo — potvrzení cíle provede automatická synchronizace.')
      } else if (action === 'accept') {
        const p = await processRequest(q.id)
        done(p.ok ? 'Nižší částka přijata a platba potvrzena.' : 'Nižší částka přijata — potvrzení cíle provede automatická synchronizace.')
      } else if (action === 'refund') {
        // zákazník musí dostat e-mail s odkazem pro zadání adresy — bez něj by vratka čekala donekonečna
        // novější server posílá e-mail sám (mail_queued) — Velín ho pak neposílá podruhé
        const queued = r.data?.mail_queued === true
        const m = !queued && r.data?.refund_id ? await mailRefundAddressRequest(r.data.refund_id) : null
        done(queued ? 'Vratka založena — zákazníkovi odchází e-mail s odkazem pro zadání adresy. Najdete ji v záložce Vratky.'
          : m && m.ok && m.data?.mailed ? 'Vratka založena — zákazník dostal e-mail s odkazem pro zadání adresy. Najdete ji v záložce Vratky.'
          : 'Vratka založena — najdete ji v záložce Vratky. E-mail s žádostí o adresu se zákazníkovi NEODESLAL: adresu si od něj vyžádejte a zadejte ji u vratky („Zadat adresu“).')
      } else done('Uloženo.')
      return { ok: true }
    } })
  }

  if (state === 'loading') return <Spinner />
  if (state === 'missing') return <Notice>Seznam bude dostupný po nasazení databázové části.</Notice>
  if (state === 'error') return <Notice tone="bad">Nepodařilo se načíst. <button onClick={load} className="underline font-bold cursor-pointer" style={{ background: 'none', border: 'none', color: 'inherit' }}>Zkusit znovu</button></Notice>

  const reqs = data.requests
  return (
    <div>
      <CryptoFetchTx onDone={() => { load(); onChanged() }} />
      <div className="mb-2 text-xs font-extrabold uppercase tracking-wide" style={{ color: '#1a2e22' }}>Platby k rozhodnutí ({reqs.length})</div>
      {reqs.length === 0 && <Notice>Žádná platba nečeká na rozhodnutí.</Notice>}
      {reqs.map(q => {
        const recv = Number(q.received_crypto) || 0
        const pend = Number(q.pending_crypto) || 0 // viděno v síti, zatím nepotvrzeno (novější server)
        const over = q.followup === 'overpaid' && !q.followup_done_at
        return (
          <div key={q.id} className="p-3 mb-2 rounded-card" style={card}>
            <div className="flex flex-wrap items-center gap-2 mb-1"><Pill s={over && q.status === 'paid' ? { label: 'Přeplatek', color: '#b45309', bg: '#fef3c7' } : reqStatusOf(q.status)} /><b>{KIND[q.kind] || q.kind}</b> <TargetLink bookingId={q.booking_id} orderId={q.order_id} /></div>
            <div>Očekáváno {fmtCrypto(q.amount_crypto, q.asset)} ({fmtCzk(q.amount_czk)}) · přijato <b>{fmtCrypto(recv, q.asset)}</b>{pend > 0 ? <> · na cestě (zatím nepotvrzeno sítí) <b>{fmtCrypto(pend, q.asset)}</b></> : null} · {fmtDateTime(q.created_at)}</div>
            {(q.reason || over) && <div style={{ color: '#b45309', fontWeight: 700 }}>{over && q.status === 'paid' ? `Přeplatek ${fmtCrypto(recv - Number(q.amount_crypto), q.asset)} — rozhodněte o vrácení.` : reasonText(q.reason)}</div>}
            {(q.txids || []).map(t => <div key={t}><ExtLink href={txUrl(q.asset, t)}><span className="font-mono">{shortTx(t)}</span> ↗</ExtLink></div>)}
            <div className="flex flex-wrap gap-2 mt-2">
              {q.status === 'review' && q.reason === 'underpaid' && <Button small green onClick={() => act(q, 'accept')}>Přijmout nižší částku</Button>}
              {['review', 'failed'].includes(q.status) && recv > 0 && !(q.status === 'review' && q.reason === 'underpaid') && hard && reviewActionKnown('accept_any') && <Button small green onClick={() => act(q, 'accept_any')}>Přijmout platbu</Button>}
              {['review', 'failed'].includes(q.status) && recv + pend > 0 && hard && reviewActionKnown('retry') && <Button small onClick={() => act(q, 'retry')}>Zpracovat znovu</Button>}
              {['review', 'failed'].includes(q.status) && recv > 0 && <Button small onClick={() => act(q, 'refund')}>Založit vratku</Button>}
              {q.status === 'review' && recv === 0 && pend === 0 && <Button small onClick={() => act(q, 'dismiss')}>Zavřít bez peněz</Button>}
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
      {pairTx && <CryptoPairDialog tx={pairTx} onClose={() => setPairTx(null)} onDone={done} onOpenRequest={(id) => { setPairTx(null); setOpenId(id) }} />}
      {openId && <CryptoRequestDetail id={openId} onClose={() => { setOpenId(null); load() }} />}
    </div>
  )
}
