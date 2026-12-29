import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '../../lib/supabase'
import Card from '../../components/ui/Card'
import { Loading, Empty, LoadError } from '../../components/ui/States'
import { useIsMobile } from '../../hooks/useIsMobile'
import { fetchAllRows } from '../../lib/branchFleet'
import { localIso } from '../../lib/localDate'
import { plural } from '../../lib/format'
import { StockCalendarPickInfo } from '../stock/StockLogistikaMobile'
import { ACTIVE_STATUSES, addDaysIso, fmtDay, recomputeBranch, tlabel, todayIso } from './gear'

const dateStyle = { padding: '6px 10px', background: '#f1faf7', border: '1px solid #d4e8e0' }

// Kalendář výbavy: kolik kusů je na pobočce který den volných. Při otevření jen ČTE — chybějící kusy
// počítá server každou hodinu a po každé akci obsluhy; ručně tlačítkem „Přepočítat“.
export default function CalendarTab({ branchId, from, to, setFrom, setTo }) {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [def, setDef] = useState({ count: 0, min: null, max: null })
  const isMobile = useIsMobile()
  const [pick, setPick] = useState(null)   // mobil: detail klepnuté buňky (místo bubliny u myši)

  const turn = useRef(0)                   // rychlé přepnutí pobočky: starší odpověď nesmí přepsat novější

  const load = useCallback(async (recompute = false) => {
    if (!branchId || !from || !to) return
    const mine = ++turn.current
    setLoading(true); setPick(null); setError(null)
    try {
      if (recompute) await recomputeBranch(branchId)
      // 90 dní × velikosti přesáhne 1 000 řádků na dotaz → po stránkách (pořadí drží funkce v databázi)
      const cal = await fetchAllRows(() => supabase.rpc('get_branch_gear_calendar', { p_branch_id: branchId, p_from: from, p_to: to }))
      // Souhrn za celou pobočku (i mimo zobrazené období)
      const { data: defs, error: defErr } = await supabase.from('gear_shortages').select('shortage_date')
        .eq('branch_id', branchId).gt('deficit_qty', 0).in('status', ACTIVE_STATUSES)
      if (defErr) throw defErr
      if (mine !== turn.current) return
      const ds = (defs || []).map(d => d.shortage_date).sort()
      setRows(cal); setDef({ count: ds.length, min: ds[0] || null, max: ds[ds.length - 1] || null })
    } catch (e) { if (mine === turn.current) setError(e) } finally { if (mine === turn.current) setLoading(false) }
  }, [branchId, from, to])
  useEffect(() => { load() }, [load])

  const outOfRange = def.count > 0 && (def.max > to || def.min < from)
  const preset = (n) => { setFrom(todayIso()); setTo(addDaysIso(n)) }

  const days = []
  if (from && to) for (let d = new Date(from + 'T00:00:00'); d <= new Date(to + 'T00:00:00'); d.setDate(d.getDate() + 1)) days.push(localIso(d))

  const group = (consumable) => {
    const map = {}
    rows.filter(r => !!r.is_consumable === consumable).forEach(r => {
      const key = `${r.accessory_type}|${r.size}`
      if (!map[key]) map[key] = { type: r.accessory_type, size: r.size, byDay: {}, stock: r.stock }
      map[key].byDay[r.shortage_date] = r
    })
    return Object.values(map)
  }
  const rented = group(false), consumed = group(true)

  return (
    <Card>
      <div className="flex items-center gap-3 mb-3 flex-wrap">
        {[['Od', from, setFrom], ['Do', to, setTo]].map(([l, v, set]) => (
          <label key={l} className="flex items-center gap-3 max-sm:w-full text-sm font-bold" style={{ color: '#1a2e22' }}>
            <span className="max-sm:w-6">{l}</span>
            <input type="date" value={v} onChange={e => set(e.target.value)} className="rounded-btn text-sm outline-none max-sm:flex-1 max-sm:min-w-0" style={dateStyle} />
          </label>
        ))}
        {[['14 dní', 14], ['30 dní', 30], ['90 dní', 90]].map(([l, n]) => (
          <button key={n} type="button" onClick={() => preset(n)} className="text-xs font-bold cursor-pointer rounded-btn max-lg:min-h-[36px]"
            style={{ padding: '5px 10px', border: '1px solid #d4e8e0', background: '#fff', color: '#1a2e22' }}>{l}</button>
        ))}
        <button type="button" disabled={loading} onClick={() => load(true)} className="text-xs font-bold cursor-pointer rounded-btn max-lg:min-h-[36px] disabled:opacity-50"
          style={{ padding: '5px 10px', border: '1px solid #1a2e22', background: '#fff', color: '#1a2e22' }}>🔄 Přepočítat</button>
        <div className="flex items-center gap-3 lg:ml-auto text-xs" style={{ color: '#1a2e22' }}>
          <Legend color="#16a34a" text="volné" /><Legend color="#f59e0b" text="vše půjčené" /><Legend color="#dc2626" text="chybí" />
        </div>
      </div>

      <LoadError error={error} onRetry={() => load()} what="kalendář výbavy" />
      {!loading && !error && outOfRange && (
        <div className="mb-3 rounded-[14px] flex items-center gap-3 flex-wrap" style={{ padding: '10px 12px', background: '#fff5f5', border: '1px solid #fca5a5' }}>
          <span className="text-sm font-bold" style={{ color: '#dc2626' }}>
            ⚠ Na této pobočce {def.count === 1 ? 'chybí výbava' : `je ${plural(def.count, 'chybějící kus', 'chybějící kusy', 'chybějících kusů')}`} ({fmtDay(def.min)} – {fmtDay(def.max)}), část je mimo zobrazené období.
          </span>
          <button type="button" onClick={() => { setFrom(def.min < todayIso() ? todayIso() : def.min); setTo(def.max) }}
            className="text-xs font-bold cursor-pointer rounded-btn max-lg:min-h-[36px]" style={{ padding: '5px 10px', border: 'none', background: '#dc2626', color: '#fff' }}>
            Ukázat celé období
          </button>
        </div>
      )}
      {!loading && !error && def.count === 0 && (
        <div className="mb-3 text-xs" style={{ color: '#1a2e22', opacity: 0.7 }}>
          Na této pobočce nic nechybí. Chybějící kus ze záložky „Chybí kus“ může být na jiné pobočce — přepněte ji nahoře.
        </div>
      )}

      {loading ? <Loading /> : error ? null
        : rented.length === 0 && consumed.length === 0 ? <Empty hint="Druhy a velikosti se přidávají v Pobočky → pobočka → Nastavení → Výbava.">Pobočka nemá žádné druhy výbavy.</Empty>
        : (
          <>
            <SectionTitle>Půjčovaná výbava</SectionTitle>
            {rented.length === 0 ? <None /> : <GearDays lines={rented} days={days} onPick={isMobile ? setPick : null} />}
            {isMobile && rented.length > 0 && <StockCalendarPickInfo pick={pick} onClose={() => setPick(null)} />}

            <SectionTitle>Spotřební výbava</SectionTitle>
            {consumed.length === 0 ? <None /> : (
              <div className="flex flex-wrap gap-2">
                {consumed.map(line => (
                  <div key={line.type + line.size} className="rounded-btn text-sm font-bold" style={{ padding: '6px 12px', background: line.stock > 0 ? '#e3f6e8' : '#fee2e2', color: line.stock > 0 ? '#16a34a' : '#dc2626', border: '1px solid #d4e8e0' }}>
                    {tlabel(line.type)} {line.size}: {line.stock} ks
                  </div>
                ))}
              </div>
            )}
          </>
        )}
    </Card>
  )
}

// Tabulka: druh a velikost × den; číslo = volné kusy, červeně = kolik chybí
function GearDays({ lines, days, onPick }) {
  return (
    <div className="overflow-x-auto mb-5">
      <table className="text-xs" style={{ borderCollapse: 'collapse', minWidth: '100%' }}>
        <thead><tr>
          <th className="text-left sticky left-0" style={{ padding: '6px 8px', background: '#fff', color: '#1a2e22', minWidth: 130 }}>Výbava</th>
          {days.map(d => <th key={d} style={{ padding: '6px 4px', color: '#1a2e22', fontWeight: 700 }}>{fmtDay(d)}</th>)}
        </tr></thead>
        <tbody>
          {lines.map(line => (
            <tr key={line.type + line.size}>
              <td className="sticky left-0 font-bold" style={{ padding: '5px 8px', background: '#fff', color: '#0f1a14', whiteSpace: 'nowrap' }}>{tlabel(line.type)} {line.size}</td>
              {days.map(d => {
                const c = line.byDay[d]
                const stock = c?.stock ?? 0, booked = c?.booked ?? 0, free = c?.free ?? 0, deficit = c?.deficit ?? 0
                const full = stock > 0 && free === 0
                const bg = deficit > 0 ? '#fde2e2' : full ? '#fef3cd' : stock > 0 ? '#e3f6e8' : '#f3f4f6'
                const fg = deficit > 0 ? '#dc2626' : full ? '#b45309' : stock > 0 ? '#16a34a' : '#9ca3af'
                return (
                  <td key={d} title={`Na pobočce ${stock} · rezervováno ${booked}`}
                    onClick={onPick ? () => onPick({ title: `${tlabel(line.type)} ${line.size} · ${fmtDay(d)}`, stock, booked, free, deficit }) : undefined}
                    style={{ padding: '3px 4px', textAlign: 'center', background: bg, color: fg, fontWeight: 800, borderRadius: 4, minWidth: 34 }}>
                    {deficit > 0 ? `−${deficit}` : stock > 0 ? free : '·'}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const SectionTitle = ({ children }) => <div className="text-sm font-extrabold uppercase tracking-wide mb-2" style={{ color: '#1a2e22' }}>{children}</div>
const None = () => <div className="text-xs mb-4" style={{ color: '#1a2e22', opacity: 0.6 }}>— žádná —</div>
const Legend = ({ color, text }) => <span className="inline-flex items-center gap-1"><span style={{ width: 10, height: 10, borderRadius: 3, background: color, display: 'inline-block' }} />{text}</span>
