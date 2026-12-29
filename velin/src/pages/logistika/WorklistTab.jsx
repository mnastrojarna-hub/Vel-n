import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import Card from '../../components/ui/Card'
import { Loading, Empty, LoadError } from '../../components/ui/States'
import { ask, tell } from '../../lib/ask'
import { fetchAllRows } from '../../lib/branchFleet'
import { staffErr } from '../../lib/staffError'
import { plural } from '../../lib/format'
import TransferModal from './TransferModal'
import { ActBtn, Sel } from './ui'
import { ACTIVE_STATUSES, DONE_STATUSES, OPEN_STATUS, STATUS_COLORS, STATUS_LABELS, WORKING_STATUSES, fmtDay, tlabel } from './gear'
import { fillFromWarehouse, orderAllShortages, orderShortage, setShortageStatus } from './shortageActions'

const DONE_LIMIT = 200

// Chybí kus: „K vyřízení“ = přesně to, co počítá odznak v menu (stav open). Otevření jen čte.
export default function WorklistTab({ branches, onChanged }) {
  const [items, setItems] = useState([])
  const [done, setDone] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [showDone, setShowDone] = useState(false)
  const [branch, setBranch] = useState('')
  const [busy, setBusy] = useState(null)
  const [transferFor, setTransferFor] = useState(null)
  const bmap = Object.fromEntries((branches || []).map(b => [b.id, b.name]))

  const load = useCallback(async () => {
    setLoading(true); setError(null)
    try {
      // bez vazby na branches: tabulka má na pobočky dva cizí klíče (dvojznačné)
      setItems(await fetchAllRows(() => supabase.from('gear_shortages').select('*').in('status', ACTIVE_STATUSES)
        .order('shortage_date', { ascending: true }).order('id')))
      if (showDone) {
        const { data, error: e } = await supabase.from('gear_shortages').select('*').in('status', DONE_STATUSES)
          .order('shortage_date', { ascending: false }).limit(DONE_LIMIT)
        if (e) throw e
        setDone(data || [])
      } else setDone([])
    } catch (e) { setError(e) } finally { setLoading(false) }
  }, [showDone])
  useEffect(() => { load() }, [load])

  // Akce → hláška při chybě → znovu načíst seznam i odznak
  async function run(key, action, after) {
    if (busy) return
    setBusy(key)
    try {
      const r = await action()
      if (r?.error) await tell(r.error, { danger: true })
      else if (after) await after(r)
    } catch (e) { await tell(staffErr(e, 'Akce se nepodařila — zkuste to znovu.'), { danger: true }) } finally { setBusy(null); load(); onChanged?.() }
  }

  const fill = (it) => run(it.id, () => fillFromWarehouse(it, bmap[it.branch_id] || ''))
  const order = (it) => run(it.id, () => orderShortage(it),
    r => tell(`Vytvořena objednávka ${r.orderNumber} (koncept). Dodavateli ji odešlete v záložce Objednávky dodavatelům.`))
  const mark = (it, status) => run(it.id, () => setShortageStatus(it, status))
  const recompute = () => run('recompute', async () => {
    const { error: e } = await supabase.rpc('detect_gear_shortages', { p_horizon_days: 120 })
    return e ? { error: 'Přepočet se nepodařil: ' + staffErr(e) } : { ok: true }
  })
  async function orderAll() {
    if (!(await ask('Založit koncepty objednávek pro všechny chybějící kusy k vyřízení, které mají skladovou položku a dodavatele?', { confirmLabel: 'Založit objednávky' }))) return
    run('auto', orderAllShortages, r => tell(r.text))
  }

  const pick = (list) => branch ? list.filter(i => i.branch_id === branch) : list
  const open = items.filter(i => i.status === OPEN_STATUS), working = items.filter(i => WORKING_STATUSES.includes(i.status))
  const card = (it) => (
    <ShortageRow key={it.id} it={it} branchName={bmap[it.branch_id] || '—'} disabled={!!busy}
      onFill={() => fill(it)} onTransfer={() => setTransferFor(it)} onOrder={() => order(it)} onStatus={s => mark(it, s)} />
  )

  return (
    <Card>
      <div className="flex items-center mb-4 flex-wrap gap-3">
        <Sel value={branch} onChange={setBranch} aria-label="Pobočka">
          <option value="">Všechny pobočky</option>
          {(branches || []).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
        </Sel>
        <label className="text-sm flex items-center gap-1.5 cursor-pointer max-lg:min-h-[36px]" style={{ color: '#1a2e22' }}>
          <input type="checkbox" checked={showDone} onChange={e => setShowDone(e.target.checked)} /> Zobrazit i vyřízené
        </label>
        <div className="flex items-center gap-2 flex-wrap lg:ml-auto">
          <ActBtn disabled={loading || !!busy} color="#1a2e22" onClick={recompute}>🔄 Přepočítat</ActBtn>
          <ActBtn disabled={!!busy} color="#b45309" onClick={orderAll}>🔁 Objednat automaticky vše</ActBtn>
        </div>
      </div>

      <LoadError error={error} onRetry={load} what="chybějící kusy" />
      {loading && !items.length ? <Loading /> : error ? null : (
        <>
          <Group title="K vyřízení" count={open.length} shown={pick(open)} filtered={!!branch} card={card}
            empty={<Empty compact>✓ {branch && open.length ? 'Na této pobočce není nic k vyřízení.' : 'Nic k vyřízení — výbava je pokrytá.'}</Empty>} />
          {working.length > 0 && <Group title="Rozpracováno" hint="Doplněno, objednáno nebo na cestě — do čísla v menu se nepočítá." count={working.length} shown={pick(working)} filtered={!!branch} card={card} />}
          {showDone && <Group title="Vyřízené" hint={done.length >= DONE_LIMIT ? `Posledních ${DONE_LIMIT} záznamů.` : null} count={done.length} shown={pick(done)} filtered={!!branch} card={card} empty={<Empty compact>Zatím nic vyřízeného.</Empty>} />}
        </>
      )}
      {transferFor && <TransferModal it={transferFor} branchName={bmap[transferFor.branch_id] || ''} onClose={() => setTransferFor(null)} onDone={() => { setTransferFor(null); load(); onChanged?.() }} />}
    </Card>
  )
}

function Group({ title, hint, count, shown, filtered, card, empty = null }) {
  return (
    <section className="mb-5">
      <div className="text-sm font-extrabold uppercase tracking-wide mb-2" style={{ color: '#1a2e22' }}>
        {title} ({count}){filtered && shown.length !== count ? <span className="font-semibold normal-case tracking-normal"> · na vybrané pobočce {shown.length}</span> : null}
        {hint && <span className="font-medium normal-case tracking-normal text-xs block" style={{ color: '#4a6357' }}>{hint}</span>}
      </div>
      {shown.length ? <div className="flex flex-col gap-2">{shown.map(card)}</div> : empty}
    </section>
  )
}

function ShortageRow({ it, branchName, disabled, onFill, onTransfer, onOrder, onStatus }) {
  const color = STATUS_COLORS[it.status] || '#64748b'
  return (
    <div className="flex items-center gap-3 flex-wrap rounded-[14px]" style={{ padding: '10px 12px', background: '#f9fdfb', border: '1px solid #e2eee8' }}>
      <div style={{ minWidth: 150 }}>
        <div className="text-sm font-extrabold" style={{ color: '#0f1a14' }}>
          {tlabel(it.accessory_type)} {it.size}
          {it.audience === 'child' && <span className="ml-1 text-xs" style={{ color: '#1a2e22' }}>👶 dětská velikost</span>}
        </div>
        <div className="text-xs" style={{ color: '#1a2e22', opacity: 0.75 }}>{branchName} · {fmtDay(it.shortage_date)}</div>
      </div>
      <div className="text-sm" style={{ color: '#1a2e22' }}>
        potřeba <b>{it.needed_qty}</b> · na pobočce <b>{it.stock_qty}</b> · chybí <b style={{ color: '#dc2626' }} title={plural(it.deficit_qty, 'kus', 'kusy', 'kusů')}>{it.deficit_qty}</b>
      </div>
      <span className="text-xs font-bold rounded-full ml-auto" style={{ padding: '3px 10px', background: color + '22', color }}>
        {STATUS_LABELS[it.status] || it.status}
      </span>
      {ACTIVE_STATUSES.includes(it.status) && (
        <div className="flex gap-1.5 flex-wrap">
          <ActBtn disabled={disabled} color="#0369a1" onClick={onFill}>Doplnit ze skladu</ActBtn>
          <ActBtn disabled={disabled} color="#6d28d9" onClick={onTransfer}>Přesunout z pobočky</ActBtn>
          <ActBtn disabled={disabled} color="#b45309" onClick={onOrder}>Vytvořit objednávku</ActBtn>
          <ActBtn disabled={disabled} color="#15803d" onClick={() => onStatus('resolved')}>Vyřešeno</ActBtn>
          <ActBtn disabled={disabled} color="#64748b" onClick={() => onStatus('dismissed')}>Zamítnout</ActBtn>
        </div>
      )}
    </div>
  )
}
