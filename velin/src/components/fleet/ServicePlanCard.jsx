import { useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import Card from '../ui/Card'
import Button from '../ui/Button'
import { plural } from '../../lib/format'
import { ask } from '../../lib/ask'
import { staffErr } from '../../lib/staffError'
import PartsPanel from './PartsPanel'
import AddScheduleBtn from './AddScheduleBtn'
import ServiceBundleBox from './ServiceBundleBox'
import { TASK_BY_ID } from './serviceCatalog'
import { DUE_STATE, BASELINE_LABELS, SOURCE_LABELS, fmtDate, fmtKm, intervalText, planServiceFromDue, recordServiceDone, applyServicePresets, acceptServiceState, todayIso } from '../../lib/serviceBook'
import { groupDueByCatalogGroup } from '../../lib/serviceBundle'
import { useAdminIdentity } from '../../hooks/useAdminIdentity'
import { technicianLocked } from '../../pages/service/ServiceFormFields'

const inp = { padding: '4px 8px', background: '#fff', border: '1px solid #d4e8e0', fontSize: 13 }
const th = { padding: '6px 8px', color: '#1a2e22', fontSize: 11, textAlign: 'left', whiteSpace: 'nowrap' }
const td = { padding: '6px 8px', fontSize: 13, verticalAlign: 'top' }
// Mimo komponentu: definice uvnitř by při každém renderu tlačítka odpojila a znovu připojila (ztráta kliknutí).
const Note = ({ m }) => <div className="text-xs font-bold p-2 rounded" style={{ background: m.error ? '#fef2f2' : '#f1faf7', color: m.error ? '#dc2626' : '#1a8a18' }}>{m.text}</div>
const Btn = ({ onClick, color, children, title, disabled }) => <button type="button" onClick={onClick} disabled={disabled} title={title} className="font-bold cursor-pointer px-[3px] py-0 max-lg:px-2 max-lg:py-2 max-lg:min-w-[36px]" style={{ background: 'none', border: 'none', color, fontSize: 12 }}>{children}</button>

/**
 * Přehled servisních intervalů motorky — strukturovaná tabulka po skupinách (motor & olej, brzdy, …):
 * Stav · Úkon · Interval · Naposledy (datum · km · odkud) · Příští při km (zbývá) — jen podle km / motohodin.
 * Nahoře doporučený společný servis, dole body kontroly při velkém servisu. Akce na řádku: Naplánovat,
 * Provedeno (dnes + aktuální km → dokončený servisní záznam, plán se posune), Interval, Díly, Vyřadit.
 * Stav počítá DB (get_service_due). Výsledek / chyba akce se zobrazí přímo pod řádkem.
 */
export default function ServicePlanCard({ moto, due, schedules, checks = [], partsBySchedule = {}, inventoryItems = [], unitLabel = 'km', onChanged, logAudit, partsApi, onAddSchedule, saving, existingTaskKeys = [] }) {
  const me = useAdminIdentity()
  const isSuper = !technicianLocked(me)         // „Vše v pořádku k dnešku“ = rozhodnutí majitele (podúčet ne)
  const [busy, setBusy] = useState(null)
  const [done, setDone] = useState(null)        // { id, km, date, toLog } — editor „Provedeno“
  const [editing, setEditing] = useState(null)
  const [expandedParts, setExpandedParts] = useState(null)
  const [msg, setMsg] = useState(null)          // { text, error, rowId }
  const byId = Object.fromEntries((schedules || []).map(s => [s.id, s]))
  const rows = (due || []).map(d => ({ ...d, sched: byId[d.schedule_id] }))
  const counts = rows.reduce((a, r) => { const k = r.open_log_id ? 'planned' : r.state; a[k] = (a[k] || 0) + 1; return a }, {})

  const running = useRef(new Set())   // druhý klik na stejném řádku nesmí uložit (naplánovat) dvakrát
  async function run(id, fn, rowId = null) {
    if (running.current.has(id)) return
    running.current.add(id); setBusy(id); setMsg(null)
    try { const text = await fn(); if (text) setMsg({ text, rowId }); onChanged?.() }
    catch (e) { setMsg({ text: `Nepodařilo se uložit: ${staffErr(e)}`, error: true, rowId }) }
    finally { running.current.delete(id); setBusy(null) }
  }
  const plan = (d) => run(d.schedule_id, async () => { const r = await planServiceFromDue(d); return r ? `Naplánováno: ${d.label}` : null }, d.schedule_id)
  const deactivate = async (d) => { if (!(await ask(`Vyřadit plán „${d.label}“? (přestane se hlídat)`, { danger: true, confirmLabel: 'Vyřadit' }))) return; run(d.schedule_id, async () => { const { error } = await supabase.from('maintenance_schedules').update({ active: false }).eq('id', d.schedule_id); if (error) throw error; await logAudit?.('schedule_deleted', { schedule_id: d.schedule_id }) }) }
  const dropCheck = async (c) => { if (!(await ask(`Nekontrolovat při velkém servisu „${TASK_BY_ID[c.task_key]?.label || c.description}“?`, { confirmLabel: 'Nekontrolovat' }))) return; run(c.id, async () => { const { error } = await supabase.from('maintenance_schedules').update({ at_full_service: false }).eq('id', c.id); if (error) throw error; await logAudit?.('schedule_check_removed', { schedule_id: c.id }) }) }
  const openDone = (d) => setDone(done?.id === d.schedule_id ? null : { id: d.schedule_id, km: moto?.mileage ?? '', date: todayIso(), toLog: true })
  const saveDone = (d) => run(d.schedule_id, async () => {
    const r = await recordServiceDone(d, done)
    setDone(null)
    return `${d.label}: provedeno ${fmtDate(done.date)}${done.km !== '' ? ` při ${fmtKm(done.km, unitLabel)}` : ''} — ${r ? `zapsáno do servisní knihy${r.removedFromOpen ? ' a odebráno z naplánovaného servisu' : ''}` : 'zapsáno jako poslední provedení'}`
  }, d.schedule_id)
  const saveEdit = () => run(editing.id, async () => {
    const km = Number(editing.interval_km)
    if (!(km > 0)) throw new Error(`zadejte interval v ${unitLabel}.`)
    const { error } = await supabase.from('maintenance_schedules').update({ description: editing.description, interval_km: km, interval_days: null, source: 'manual', schedule_type: 'mileage' }).eq('id', editing.id)
    if (error) throw error
    await logAudit?.('schedule_updated', { schedule_id: editing.id, moto_id: moto.id }); setEditing(null)
    return 'Interval uložen'
  }, editing.id)
  const acceptAll = async () => {
    const n = rows.filter(r => !r.open_log_id && ['overdue', 'due_soon', 'unknown'].includes(r.state) && !(r.state === 'due_soon' && r.baseline_source === 'log')).length
    if (!n) { setMsg({ text: 'Žádný úkon není po termínu, do 1 000 km ani bez km — není co převzít.' }); return }
    if (!(await ask(`Převzít stav z jiné evidence: ${n} úkonů (po termínu / do 1 000 km / chybí km) dostane „naposledy provedeno“ = dnes při ${fmtKm(moto?.mileage, unitLabel)}. Úkony v pořádku a úkony blížící se podle skutečného servisního záznamu se nemění. Pokračovat?`, { confirmLabel: 'Převzít stav' }))) return
    run('accept', async () => { const r = await acceptServiceState(moto.id, `stav převzat z evidence ${fmtDate(todayIso())}`); return `Převzato: ${r?.updated || 0} plánů počítá od dneška (${fmtKm(moto?.mileage, unitLabel)}).` })
  }
  const applyStd = () => run('std', async () => { const r = await applyServicePresets(moto.id); return `Standardní plány: ${r?.created || 0} založeno, ${r?.updated || 0} aktualizováno${r?.deactivated ? `, ${r.deactivated} vyřazeno (netýká se)` : ''}` })

  return (
    <Card>
      <div className="flex items-center justify-between mb-2 flex-wrap gap-2">
        <div>
          <h3 className="text-sm font-extrabold uppercase tracking-widest" style={{ color: '#1a2e22' }}>Servisní intervaly — kdy byl a při kolika {unitLabel} bude další</h3>
          <div className="flex gap-3 mt-1 flex-wrap text-xs font-bold">
            {['overdue', 'due_soon', 'ok', 'unknown'].map(k => counts[k] ? <span key={k} style={{ color: DUE_STATE[k].color }}>{DUE_STATE[k].label}: {counts[k]}</span> : null)}
            {counts.planned ? <span style={{ color: '#4f46e5' }}>Naplánováno: {counts.planned}</span> : null}
          </div>
        </div>
        <div className="flex gap-2 flex-wrap">
          {isSuper && <button onClick={acceptAll} disabled={busy === 'accept'} className="rounded-btn text-xs font-extrabold uppercase cursor-pointer px-3 py-1.5 max-lg:py-2.5" style={{ background: '#e8fde8', color: '#1a8a18', border: 'none' }} title="Stav hlídaný jinde (papír): úkony po termínu, do 1 000 km a bez km začnou počítat od dnešního stavu tachometru (jen superadmin)">Vše v pořádku k dnešku</button>}
          <button onClick={applyStd} disabled={busy === 'std'} className="rounded-btn text-xs font-extrabold uppercase cursor-pointer px-3 py-1.5 max-lg:py-2.5" style={{ background: '#eef2ff', color: '#4f46e5', border: 'none' }} title="Založí chybějící plány základního standardu dle výrobce / katalogu">Doplnit standardní plány</button>
          <AddScheduleBtn onAdd={onAddSchedule} saving={saving} unitLabel={unitLabel} existingTypes={(schedules || []).map(s => s.description)} existingTaskKeys={existingTaskKeys} />
        </div>
      </div>
      {msg && !msg.rowId && <div className="mb-2"><Note m={msg} /></div>}
      <ServiceBundleBox moto={moto} due={rows} onPlanned={onChanged} unitLabel={unitLabel} />
      {rows.length === 0 && <p style={{ color: '#1a2e22', fontSize: 13 }}>Žádné plány — klikněte na „Doplnit standardní plány“.</p>}
      {rows.length > 0 && (
        <div className="overflow-x-auto mg-stack-wrap mg-stack-wrap-tab">
          <table className="w-full border-collapse mg-stack mg-stack-tab">
            <thead><tr style={{ background: '#f1faf7', borderBottom: '1px solid #d4e8e0' }}>
              {['Stav', 'Úkon', 'Interval', 'Naposledy', `Příští při ${unitLabel}`, ''].map((h, i) => <th key={i} className="font-extrabold uppercase tracking-wide" style={th}>{h}</th>)}
            </tr></thead>
            <tbody>
              {groupDueByCatalogGroup(rows).map(g => [
                <tr key={`g-${g.key}`} className="max-lg:!bg-transparent max-lg:!shadow-none max-lg:!mb-1 max-lg:!p-0"><td colSpan={6} className="text-xs font-extrabold uppercase tracking-wide" style={{ padding: '8px 8px 2px', color: '#1a8a18' }}>{g.label}</td></tr>,
                ...g.rows.map(d => {
                  const st = d.open_log_id ? { label: 'Naplánováno', color: '#4f46e5', bg: '#eef2ff', border: '#c7d2fe' } : (DUE_STATE[d.state] || DUE_STATE.unknown)
                  const parts = partsBySchedule[d.schedule_id] || []
                  const isD = done?.id === d.schedule_id, isE = editing?.id === d.schedule_id
                  const kmRem = d.km_remaining
                  const rowMsg = msg?.rowId === d.schedule_id ? msg : null
                  const hasX = !!(isD || isE || rowMsg || expandedParts === d.schedule_id)   // řádek s editorem → na mobilu/tabletu jedna karta
                  return [
                    <tr key={d.schedule_id} className={`md:max-lg:!grid md:max-lg:grid-cols-2 md:max-lg:gap-x-4${hasX ? ' max-lg:!mb-0 max-lg:!rounded-b-none' : ''}`} style={{ borderTop: '1px solid #e5efe9', background: d.state === 'overdue' && !d.open_log_id ? '#fff5f5' : 'transparent' }}>
                      <td style={td}><span className="text-xs font-extrabold rounded-full" style={{ padding: '1px 7px', background: st.bg, color: st.color, border: `1px solid ${st.border}`, whiteSpace: 'nowrap' }}>{st.label}</span></td>
                      <td style={{ ...td, fontWeight: 700, color: '#0f1a14' }}>{d.label}<div className="text-xs font-normal" style={{ color: '#9ca3af' }}>{SOURCE_LABELS[d.source] || d.source}{d.sched?.notes ? ` · ${d.sched.notes}` : ''}</div></td>
                      <td style={{ ...td, whiteSpace: 'nowrap', color: '#1a2e22' }}>{intervalText(d, unitLabel)}</td>
                      <td style={{ ...td, whiteSpace: 'nowrap', color: '#1a2e22' }} title={BASELINE_LABELS[d.baseline_source] || ''}>{d.last_date ? fmtDate(d.last_date) : '—'}{d.last_km != null ? ` · ${fmtKm(d.last_km, '')}` : ''}<div className="text-xs" style={{ color: '#9ca3af' }}>{d.baseline_source === 'log' ? 'servisní záznam' : d.baseline_source === 'acquisition' ? 'od nákupu' : d.baseline_source === 'manual' ? 'zadáno ručně' : 'doplňte provedení'}</div></td>
                      <td style={{ ...td, whiteSpace: 'nowrap', fontWeight: 700, color: kmRem != null && kmRem <= 0 ? '#dc2626' : '#0f1a14' }}>{d.next_km != null ? <>{fmtKm(d.next_km, '')}<div className="text-xs font-normal" style={{ color: kmRem <= 0 ? '#dc2626' : '#6b7280' }}>{kmRem <= 0 ? `${fmtKm(-kmRem, '')} po termínu` : `zbývá ${fmtKm(kmRem, '')}`}</div></> : <span style={{ color: '#9ca3af' }}>—</span>}</td>
                      <td className="md:max-lg:col-span-2" style={{ ...td, whiteSpace: 'nowrap' }}>
                        {!d.open_log_id && d.state !== 'unknown' && <Btn onClick={() => plan(d)} color="#1a8a18" disabled={busy === d.schedule_id}>Naplánovat</Btn>}
                        <Btn onClick={() => openDone(d)} color="#2563eb" title="Zapsat provedení: dnes při aktuálním stavu tachometru (lze upravit) → dokončený servisní záznam, plán se posune">Provedeno</Btn>
                        {d.open_log_id && <span className="text-xs" style={{ color: '#4f46e5' }} title="Úkon je v naplánovaném / otevřeném servisu (karta výše). „Provedeno“ ho zapíše samostatně a z checklistu toho servisu odebere.">naplánováno</span>}
                        <Btn onClick={() => setEditing(isE ? null : { id: d.schedule_id, description: d.sched?.description || d.label, interval_km: d.interval_km || '' })} color="#1a2e22">Interval</Btn>
                        <Btn onClick={() => setExpandedParts(expandedParts === d.schedule_id ? null : d.schedule_id)} color="#2563eb">{parts.length ? plural(parts.length, 'díl', 'díly', 'dílů') : 'Díly'}</Btn>
                        <Btn onClick={() => deactivate(d)} color="#dc2626" title="Vyřadit plán">×</Btn>
                      </td>
                    </tr>,
                    hasX && (
                      <tr key={`${d.schedule_id}-x`} className="max-lg:!rounded-t-none max-lg:!pt-0"><td colSpan={6} style={{ padding: '0 8px 8px' }}>
                        {rowMsg && <div className="mb-1"><Note m={rowMsg} /></div>}
                        {isD && <div className="flex items-center gap-2 flex-wrap p-2 rounded" style={{ background: '#eff6ff', border: '1px solid #bfdbfe' }}>
                          <span className="text-xs font-extrabold" style={{ color: '#1e3a8a' }}>{d.label} — provedeno dne</span>
                          <input type="date" value={done.date} max={todayIso()} onChange={e => setDone(b => ({ ...b, date: e.target.value }))} className="rounded outline-none" style={inp} />
                          <span className="text-xs font-bold" style={{ color: '#1e3a8a' }}>při</span>
                          <input type="number" min="0" value={done.km} onChange={e => setDone(b => ({ ...b, km: e.target.value }))} placeholder={unitLabel} className="rounded outline-none" style={{ ...inp, width: 110 }} />
                          <span className="text-xs" style={{ color: '#1e3a8a' }}>{unitLabel}</span>
                          <label className="text-xs flex items-center gap-1 cursor-pointer" style={{ color: '#1e3a8a' }}><input type="checkbox" checked={done.toLog} onChange={e => setDone(b => ({ ...b, toLog: e.target.checked }))} /> zapsat do servisní knihy (dokončený servis s tímto úkonem)</label>
                          <Button small green onClick={() => saveDone(d)} disabled={busy === d.schedule_id || !done.date || (done.toLog && !!d.interval_km && done.km === '')}>{busy === d.schedule_id ? 'Ukládám…' : 'Uložit'}</Button><Button small onClick={() => setDone(null)}>Zrušit</Button>
                          <div className="text-xs w-full" style={{ color: '#6b7280' }}>Předvyplněno dnes a aktuální stav tachometru ({fmtKm(moto?.mileage, unitLabel)}). Dřívější provedení: upravte datum a km — plán se počítá od nich (novější provedení už zapsané v servisní knize má přednost).{d.interval_km && done.toLog ? ` U plánu podle ${unitLabel} je stav tachometru povinný.` : ''}{!done.toLog ? ' Bez zápisu do knihy se jen nastaví „naposledy provedeno“ (bez záznamu v historii).' : ''}</div>
                        </div>}
                        {/* < lg: popisky nad poli (pole se otevírají předvyplněná → placeholder není vidět); desktop label = display:contents */}
                        {isE && <div className="flex items-center gap-2 flex-wrap">
                          <label className="flex flex-col gap-0.5 lg:contents"><span className="lg:hidden text-xs font-bold" style={{ color: '#1a2e22' }}>Popis</span><input value={editing.description} onChange={e => setEditing(x => ({ ...x, description: e.target.value }))} placeholder="Popis" className="rounded outline-none" style={{ ...inp, width: 200 }} /></label>
                          <label className="flex flex-col gap-0.5 lg:contents"><span className="lg:hidden text-xs font-bold" style={{ color: '#1a2e22' }}>{`Interval ${unitLabel}`}</span><input type="number" value={editing.interval_km} onChange={e => setEditing(x => ({ ...x, interval_km: e.target.value }))} placeholder={`Interval ${unitLabel}`} className="rounded outline-none" style={{ ...inp, width: 120 }} /></label>
                          <Button small green onClick={saveEdit} disabled={busy === d.schedule_id}>Uložit</Button><Button small onClick={() => setEditing(null)}>Zrušit</Button></div>}
                        {expandedParts === d.schedule_id && partsApi && <PartsPanel parts={parts} inventoryItems={inventoryItems} scheduleId={d.schedule_id} onAdd={partsApi.add} onRemove={partsApi.remove} onUpdateQty={partsApi.updateQty} />}
                      </td></tr>
                    ),
                  ]
                }),
              ])}
            </tbody>
          </table>
        </div>
      )}
      {checks.length > 0 && (
        <div className="mt-3 p-3 rounded-lg text-sm" style={{ background: '#f1faf7', color: '#1a2e22' }}>
          <b>Kontroluje se při velkém servisu</b> <span className="text-xs" style={{ color: '#6b7280' }}>(nemá vlastní {unitLabel}, samo na nic neupozorňuje)</span>
          <div className="flex gap-2 flex-wrap mt-2">
            {checks.map(c => (
              <span key={c.id} className="text-xs font-bold rounded-full inline-flex items-center gap-1" style={{ padding: '3px 10px', background: '#fff', border: '1px solid #d4e8e0' }}>
                {TASK_BY_ID[c.task_key]?.label || c.description}
                {c.removable && <button type="button" onClick={() => dropCheck(c)} disabled={busy === c.id} aria-label="Nekontrolovat" title="Nekontrolovat při velkém servisu" className="cursor-pointer max-lg:px-1.5" style={{ background: 'none', border: 'none', color: '#dc2626' }}>×</button>}
              </span>
            ))}
          </div>
        </div>
      )}
    </Card>
  )
}
