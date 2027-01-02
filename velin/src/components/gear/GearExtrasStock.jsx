import { useState, useEffect, useCallback } from 'react'
import { purgeWebCache } from '../../lib/webCache'
import { staffErr } from '../../lib/staffError'
import { NO_SIZE } from '../../lib/gearPricing'
import Button from '../ui/Button'
import { Loading, LoadError, Empty } from '../ui/States'
import { loadStock, saveStock, stockKey, extraSizes } from './gearExtrasApi'
import { INPUT, audit } from './gearShared'
import { readAppSetting, STOCK_KEY } from './gearSettingsApi'

// Počty kusů doplňků na obslužných pobočkách (gear_extras_stock). Počítají se jen při zapnutém „Kontrolovat sklad“.

export default function GearExtrasStock({ extras }) {
  const [data, setData] = useState(null)
  const [edit, setEdit] = useState({})   // jen rozepsané hodnoty
  const [loadErr, setLoadErr] = useState(null)
  const [msg, setMsg] = useState(null)   // { text, bad }
  const [saving, setSaving] = useState(false)
  const [check, setCheck] = useState(null)   // „Kontrolovat sklad“; null = nevíme → bez poznámky

  const load = useCallback(async () => {
    setLoadErr(null)
    try { setData(await loadStock()); setEdit({}) } catch (e) { setLoadErr(e) }
  }, [])
  useEffect(() => { load() }, [load])
  useEffect(() => { readAppSetting(STOCK_KEY).then(v => setCheck(v?.gear_rental === true)).catch(() => {}) }, [])

  if (loadErr) return <LoadError error={loadErr} what="počty kusů doplňků" onRetry={load} />
  if (!data) return <Loading compact />
  if (!data.branches.length) return <Empty compact>Žádná aktivní pobočka s obsluhou.</Empty>

  const saved = k => data.counts[k] ?? 0
  const rows = data.branches.flatMap(b => extras.flatMap(x => extraSizes(x).map(size => ({ branch_id: b.id, key: x.key, size }))))
    .map(r => ({ ...r, id: stockKey(r.branch_id, r.key, r.size) }))
    .filter(r => r.id in edit && String(edit[r.id]).trim() !== String(saved(r.id)))

  async function save() {
    const out = rows.map(({ id, ...r }) => ({ ...r, quantity: String(edit[id]).trim() === '' ? 0 : Number(edit[id]) }))
    if (out.some(r => !Number.isInteger(r.quantity) || r.quantity < 0 || r.quantity > 1000)) { setMsg({ text: 'Počet kusů musí být celé číslo 0–1000.', bad: true }); return }
    setSaving(true); setMsg(null)
    try {
      await saveStock(out)
      await audit('gear_extras_stock_updated', 'gear_extras_stock', null,
        { rows: rows.map(r => ({ branch_id: r.branch_id, key: r.key, size: r.size, quantity: saved(r.id) })) }, { rows: out })
      purgeWebCache()
      await load()
      setMsg({ text: 'Uloženo' })
    } catch (e) { setMsg({ text: staffErr(e, 'Počty se nepodařilo uložit.'), bad: true }) }
    setSaving(false)
  }

  return (
    <div className="space-y-3">
      {check === false && <p className="text-sm" style={{ color: '#1a2e22' }}>„Kontrolovat sklad“ je vypnuté — počty se teď nehlídají a zákazníci vidí všechny zobrazené doplňky. Co nemáte, skryjte.</p>}
      {data.branches.map(b => (
        <div key={b.id} className="bg-white rounded-card shadow-card" style={{ padding: 16 }}>
          <div className="font-extrabold uppercase tracking-wide text-sm mb-2" style={{ color: '#1a2e22' }}>Počet kusů — {b.name}</div>
          {extras.map(x => (
            <div key={x.key} className="flex items-center gap-3 py-1.5 flex-wrap" style={{ borderTop: '1px solid #eef4f0', opacity: x.is_active ? 1 : 0.6 }}>
              <span className="text-sm font-bold flex-1 min-w-[150px]" style={{ color: '#0f1a14' }}>{x.label}{!x.is_active && ' (skryto)'}</span>
              {extraSizes(x).map(size => {
                const k = stockKey(b.id, x.key, size)
                return (
                  <label key={size} className="inline-flex items-center gap-1.5 text-sm" style={{ color: '#1a2e22' }}>
                    {size !== NO_SIZE && <b>{size}</b>}
                    <input type="number" min="0" max="1000" step="1" value={edit[k] ?? saved(k)} aria-label={`${x.label} ${size !== NO_SIZE ? size : ''} — ${b.name}`}
                      onChange={e => setEdit(s => ({ ...s, [k]: e.target.value }))} className="max-lg:min-h-[40px]" style={{ ...INPUT, width: 72 }} /> ks
                  </label>
                )
              })}
            </div>
          ))}
        </div>
      ))}
      <div className="flex items-center gap-3">
        <Button green onClick={save} disabled={saving || !rows.length} className="max-lg:min-h-[40px]">{saving ? 'Ukládám…' : 'Uložit počty'}</Button>
        {msg && <span role="status" className="text-sm font-bold" style={{ color: msg.bad ? '#dc2626' : '#1a8a18' }}>{msg.text}</span>}
      </div>
    </div>
  )
}
