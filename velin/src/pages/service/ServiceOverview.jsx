import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import Card from '../../components/ui/Card'
import SearchInput from '../../components/ui/SearchInput'
import ServiceBundleBox from '../../components/fleet/ServiceBundleBox'
import { useAdminIdentity } from '../../hooks/useAdminIdentity'
import { LoadError, Loading } from '../../components/ui/States'
import { ask, tell } from '../../lib/ask'
import { plural } from '../../lib/format'
import { staffErr } from '../../lib/staffError'
import { fetchServiceDue, groupDueByMoto, DUE_STATE, dueText, intervalText, fmtDate, fmtKm, acceptServiceState, todayIso } from '../../lib/serviceBook'
import { technicianLocked } from './ServiceFormFields'

/**
 * Servis → K řešení: motorky, kterým něco chybí podle km — po termínu nebo do 1 000 km (get_service_due).
 * Všechny intervaly motorky (i ty daleko) jsou v její servisní knížce; otevřené servisy v záložce „V servisu“.
 * „Naplánovat“ otevře společný servis motorky (výběr úkonů + datum) a založí jeden servisní záznam.
 */
export default function ServiceOverview({ onRefresh, onStk }) {
  const navigate = useNavigate()
  const me = useAdminIdentity()
  const isSuper = !technicianLocked(me)   // hromadné „Převzít stav z papíru“ = jen superadmin (podúčet ne)
  const [due, setDue] = useState([])
  const [stk, setStk] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [q, setQ] = useState('')
  const [openId, setOpenId] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)

  useEffect(() => { load() }, [])
  async function load() {
    setError(null)
    try {
      const in30 = new Date(Date.now() + 30 * 86400000).toLocaleDateString('sv-SE')   // stejná hranice jako zvonek nahoře
      const [d, s] = await Promise.all([
        fetchServiceDue(null),
        supabase.from('motorcycles').select('id, license_required').neq('status', 'retired').lte('stk_valid_until', in30),
      ])
      if (s.error) throw s.error
      setDue(d); setStk((s.data || []).filter(m => m.license_required !== 'N').length)
    } catch (e) { setError(e) }
    setLoading(false)
  }
  const reload = () => { load(); onRefresh?.() }

  const groups = useMemo(() => {
    const has = (s) => (s || '').toLowerCase().includes(q.trim().toLowerCase())
    return groupDueByMoto(due).filter(g => !q.trim() || has(g.model) || has(g.spz) || g.rows.some(r => has(r.label)))
  }, [due, q])
  const todo = groups.filter(g => g.overdue + g.due_soon > 0)
  const missing = groups.filter(g => g.unknown > 0)

  // „Převzít stav z papíru“ pro celou flotilu — stav hlídaný jinde (papír); plány v pořádku se nemění
  async function acceptFleet() {
    const n = due.filter(r => !r.open_log_id && r.state !== 'ok' && !(r.state === 'due_soon' && r.baseline_source === 'log')).length
    if (!n) { setMsg('Žádný úkon není po termínu, do 1 000 km ani bez km — není co převzít.'); return }
    if (!(await ask(`Převzít stav z jiné evidence pro CELOU flotilu: ${n} úkonů (po termínu / do 1 000 km / chybí km) dostane „naposledy provedeno“ = dnes při aktuálním stavu tachometru každé motorky. Úkony v pořádku a úkony blížící se podle skutečného servisního záznamu se nemění. Pokračovat?`, { title: 'Převzít stav z papíru', confirmLabel: 'Převzít stav' }))) return
    setBusy(true); setMsg(null)
    try { const r = await acceptServiceState(null, `stav převzat z evidence ${fmtDate(todayIso())}`); setMsg(`Převzato: ${r?.updated || 0} úkonů u ${r?.motos || 0} motorek se počítá od dnešního stavu tachometru.`); reload() }
    catch (e) { await tell('Stav se nepodařilo převzít: ' + staffErr(e), { danger: true }) }
    setBusy(false)
  }

  if (loading) return <Loading />

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 flex-wrap">
        <SearchInput value={q} onChange={setQ} placeholder="Hledat motorku / SPZ / úkon…" />
        <span className="text-xs flex-1 max-md:basis-full" style={{ color: '#6b7280' }}>Jen to, co je po termínu nebo zbývá nejvýš 1 000 km. Počítá se od km posledního servisu, u nového stroje od nákupu.</span>
        {isSuper && !error && <button onClick={acceptFleet} disabled={busy} className="rounded-btn text-xs font-extrabold uppercase tracking-wide cursor-pointer px-3.5 py-1.5 max-lg:py-2.5" style={{ background: '#e8fde8', color: '#1a8a18', border: 'none' }} title="Stav hlídaný jinde (papír): úkony po termínu, do 1 000 km a bez km začnou v celé flotile počítat od dnešního stavu tachometru (jen majitel)">Převzít stav z papíru</button>}
      </div>
      {msg && <div className="text-sm p-2 rounded" style={{ background: '#dcfce7', color: '#1a8a18' }}>{msg}</div>}
      <LoadError error={error} onRetry={load} what="servisní úkony" />
      {stk > 0 && <button onClick={onStk} className="w-full text-left text-sm font-bold p-2.5 rounded cursor-pointer" style={{ background: '#fef3c7', color: '#b45309', border: '1px solid #fde68a' }}>STK: {plural(stk, 'motorka má', 'motorky mají', 'motorek má')} propadlou nebo končící STK do 30 dní →</button>}

      {todo.length === 0 && !error && <Card><p className="text-sm font-bold" style={{ color: '#1a8a18' }}>{q ? 'Nic neodpovídá hledání.' : 'Vše v pořádku — do 1 000 km není potřeba žádný servis.'}</p></Card>}
      {todo.map(g => {
        const unit = g.tracking_unit === 'mh' ? 'MH' : 'km'
        return (
          <Card key={g.moto_id} style={{ padding: 0, overflow: 'hidden' }}>
            <div className="flex items-center gap-3 flex-wrap p-3" style={{ background: g.overdue ? '#fee2e2' : '#fef3c7' }}>
              <button onClick={() => navigate(`/servis/motorka/${g.moto_id}`)} className="font-extrabold text-sm cursor-pointer text-left" style={{ color: '#0f1a14', background: 'none', border: 'none', padding: 0 }} title="Otevřít servisní knížku">{g.model}</button>
              <span className="font-mono text-xs" style={{ color: '#1a2e22' }}>{g.spz}</span>
              <span className="text-xs" style={{ color: '#1a2e22' }}>{fmtKm(g.rows[0]?.current_km, unit)}</span>
              <span className="ml-auto flex items-center gap-3 text-xs font-bold max-md:ml-0 max-md:w-full max-md:flex-wrap">
                {g.overdue > 0 && <span style={{ color: DUE_STATE.overdue.color }}>{g.overdue} po termínu</span>}
                {g.due_soon > 0 && <span style={{ color: DUE_STATE.due_soon.color }}>{g.due_soon} do 1 000 km</span>}
                {g.planned > 0 && <span style={{ color: '#4f46e5' }}>{g.planned} už naplánováno</span>}
                <button onClick={() => { setOpenId(openId === g.moto_id ? null : g.moto_id); setMsg(null) }} className="rounded-btn font-extrabold uppercase cursor-pointer px-3 py-1 max-lg:py-2" style={{ background: '#74FB71', color: '#1a2e22', border: 'none' }}>{openId === g.moto_id ? 'Zavřít' : 'Naplánovat'}</button>
              </span>
            </div>
            <div className="p-3">
              {openId === g.moto_id
                ? <ServiceBundleBox moto={{ id: g.moto_id }} due={g.rows} unitLabel={unit} onPlanned={() => { setOpenId(null); setMsg(`Naplánováno: ${g.model}. Termín potvrďte v záložce „V servisu“ — do té doby se motorka dál půjčuje.`); reload() }} />
                : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-1">
                    {g.rows.filter(r => !r.open_log_id && (r.state === 'overdue' || r.state === 'due_soon')).map(r => (
                      <div key={r.schedule_id} className="flex items-center gap-2 text-sm max-lg:flex-wrap px-1.5 py-1">
                        <span style={{ color: DUE_STATE[r.state].color, fontSize: 10 }}>●</span>
                        <span className="font-bold" style={{ color: '#0f1a14' }}>{r.label}</span>
                        <span className="text-xs" style={{ color: '#9ca3af' }}>{intervalText(r, unit)}</span>
                        <span className="text-xs font-bold ml-auto" style={{ color: DUE_STATE[r.state].color }}>{dueText(r, unit)}</span>
                      </div>
                    ))}
                  </div>
                )}
            </div>
          </Card>
        )
      })}

      {missing.length > 0 && (
        <Card>
          <h3 className="text-sm font-extrabold uppercase tracking-widest mb-1" style={{ color: '#1a2e22' }}>Chybí km posledního servisu</h3>
          <p className="text-xs mb-2" style={{ color: '#6b7280' }}>Bez km při nákupu nebo při posledním servisu nejde spočítat, kdy je potřeba další. Doplňte je v servisní knížce motorky.</p>
          <div className="flex gap-2 flex-wrap">
            {missing.map(g => (
              <button key={g.moto_id} onClick={() => navigate(`/servis/motorka/${g.moto_id}`)} className="rounded-btn text-sm font-bold cursor-pointer px-3 py-1.5" style={{ background: DUE_STATE.unknown.bg, color: '#1a2e22', border: `1px solid ${DUE_STATE.unknown.border}` }}>{g.model} <span style={{ color: '#6b7280' }}>· {g.unknown}</span></button>
            ))}
          </div>
        </Card>
      )}
    </div>
  )
}
