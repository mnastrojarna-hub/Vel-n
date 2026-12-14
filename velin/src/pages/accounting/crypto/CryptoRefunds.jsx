import { useState, useEffect, useRef, useCallback } from 'react'
import { loadRefunds } from './cryptoApi'
import { Notice, Spinner } from './cryptoUi'
import CryptoRefundCard from '../../booking/CryptoRefundCard'

// Fronta krypto vratek přes všechny rezervace a objednávky (řazeno podle lhůty); přepínač na odeslané.
export default function CryptoRefunds({ tick, notify, onChanged }) {
  const [open, setOpen] = useState(true)
  const [rows, setRows] = useState([])
  const [state, setState] = useState('loading')
  const seq = useRef(0)

  const load = useCallback(async () => {
    const my = ++seq.current
    const r = await loadRefunds({ open })
    if (my !== seq.current) return
    if (r.ok) { setRows(r.rows); setState('ready') } else setState(s => (s === 'ready' ? s : r.missing ? 'missing' : 'error'))
  }, [open])
  useEffect(() => { load() }, [load])
  useEffect(() => { if (tick) load() }, [tick]) // eslint-disable-line react-hooks/exhaustive-deps

  if (state === 'missing') return <Notice>Vratky budou dostupné po nasazení databázové části.</Notice>
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        {[[true, 'K vyřízení'], [false, 'Všechny (i odeslané)']].map(([k, l]) => (
          <button key={l} onClick={() => setOpen(k)} className="rounded-btn text-xs font-extrabold uppercase tracking-wide cursor-pointer max-lg:min-h-[36px]"
            style={{ padding: '5px 12px', border: '1px solid #d4e8e0', background: open === k ? '#74FB71' : '#f1faf7', color: '#1a2e22' }}>{l}</button>
        ))}
        <span style={{ fontSize: 12, color: '#4a6357' }}>Vratky posíláte ručně ze své peněženky — ve stejné minci a síti, jakou zákazník platil; poplatek sítě platí MotoGo.</span>
      </div>
      {state === 'loading' ? <Spinner /> : state === 'error' ? <Notice tone="bad">Vratky se nepodařilo načíst. <button onClick={() => { setState('loading'); load() }} className="underline font-bold cursor-pointer" style={{ background: 'none', border: 'none', color: 'inherit' }}>Zkusit znovu</button></Notice>
        : rows.length === 0 ? <Notice>{open ? 'Žádná krypto vratka nečeká na vyřízení.' : 'Zatím žádné krypto vratky.'}</Notice>
          : rows.map(f => <CryptoRefundCard key={f.id} refund={f} showTarget notify={notify} onChanged={() => { load(); onChanged() }} />)}
    </div>
  )
}
