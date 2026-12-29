import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import Modal from '../../components/ui/Modal'
import { Loading, Empty, LoadError } from '../../components/ui/States'
import { staffErr } from '../../lib/staffError'
import { ActBtn, Notice } from './ui'
import { addDaysIso, fmtDay, tlabel } from './gear'

// Chybějící kus → přesun z pobočky, která má v termínu volný kus
export default function TransferModal({ it, branchName, onClose, onDone }) {
  const [sources, setSources] = useState(null)
  const [error, setError] = useState(null)
  const [qty, setQty] = useState(it.deficit_qty)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)

  const load = useCallback(async () => {
    setError(null); setSources(null)
    const { data, error: e } = await supabase.rpc('find_gear_surplus_branches', {
      p_type: it.accessory_type, p_size: it.size, p_from: it.shortage_date, p_to: addDaysIso(120), p_exclude_branch: it.branch_id,
    })
    if (e) setError(e); else setSources(data || [])
  }, [it])
  useEffect(() => { load() }, [load])

  async function transfer(src) {
    const n = Math.min(qty, src.free_qty, it.deficit_qty)
    if (n <= 0 || busy) return
    setBusy(true); setMsg(null)
    const { data, error: e } = await supabase.rpc('transfer_branch_gear', {
      p_from_branch: src.branch_id, p_to_branch: it.branch_id,
      p_type: it.accessory_type, p_size: it.size, p_qty: n, p_shortage_id: it.id,
    })
    setBusy(false)
    if (e || !data?.success) { setMsg({ err: true, t: 'Přesun selhal: ' + staffErr(e?.message || data) }); return }
    onDone()
  }

  return (
    <Modal open title={`Přesun: ${tlabel(it.accessory_type)} ${it.size}`} onClose={onClose} noBackdropClose={false}>
      <div className="text-sm mb-3" style={{ color: '#1a2e22' }}>Kam: <b>{branchName || '—'}</b> · {fmtDay(it.shortage_date)} · chybí <b>{it.deficit_qty} ks</b></div>
      <label className="flex items-center gap-2 mb-3 text-sm font-bold" style={{ color: '#1a2e22' }}>
        Počet
        <input type="number" min={1} max={it.deficit_qty} value={qty} onChange={e => setQty(Math.max(1, Number(e.target.value) || 1))}
          className="rounded-btn text-sm outline-none w-20" style={{ padding: '5px 8px', background: '#f1faf7', border: '1px solid #d4e8e0' }} />
      </label>
      <Notice msg={msg} />
      <LoadError error={error} onRetry={load} what="volné kusy na pobočkách" />
      {error ? null : sources === null ? <Loading compact label="Hledám volné kusy…" />
        : sources.length === 0 ? <Empty compact hint="Doplňte ho ze skladu nebo vytvořte objednávku.">Žádná pobočka nemá v termínu volný kus.</Empty>
        : (
          <div className="flex flex-col gap-1.5">
            {sources.map(s => (
              <div key={s.branch_id} className="flex items-center gap-3 rounded-[14px]" style={{ padding: '8px 12px', background: '#f9fdfb', border: '1px solid #e2eee8' }}>
                <div className="flex-1">
                  <div className="text-sm font-bold" style={{ color: '#0f1a14' }}>{s.branch_name}</div>
                  <div className="text-xs" style={{ color: '#16a34a' }}>volných {s.free_qty} ks</div>
                </div>
                <ActBtn disabled={busy} color="#6d28d9" onClick={() => transfer(s)}>Přesunout {Math.min(qty, s.free_qty, it.deficit_qty)} ks</ActBtn>
              </div>
            ))}
          </div>
        )}
    </Modal>
  )
}
