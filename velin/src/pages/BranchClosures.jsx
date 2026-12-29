import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { purgeWebCache } from '../lib/webCache'
import { debugAction } from '../lib/debugLog'
import ConfirmDialog from '../components/ui/ConfirmDialog'
import { branchOrFilter } from '../lib/bookingBranch'
import { Empty, LoadError, Loading } from '../components/ui/States'
import { plural } from '../lib/format'
import { staffErr } from '../lib/staffError'
import { pragueToday } from './pobocky/branchState'

// Zavírací období pobočky (od–do, inkluzivně). V termínu nelze rezervovat
// žádnou motorku pobočky — hlídá DB (branch_is_closed → kalendář, kontroly
// dostupnosti i trigger na bookings), tohle je jen jeho správa.

const INPUT_STYLE = {
  padding: '6px 10px', background: '#f1faf7', border: '1px solid #d4e8e0',
  color: '#0f1a14', borderRadius: 8, fontSize: 14, outline: 'none',
}

export function fmtDate(d) {
  if (!d) return '—'
  const [y, m, day] = String(d).slice(0, 10).split('-')
  return `${Number(day)}. ${Number(m)}. ${y}`
}

/** `onChanged` = po přidání / smazání období (štítek v hlavičce pobočky). */
export function TabClosures({ branch, onChanged }) {
  const branchId = branch.id
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState(null)
  const [loadErr, setLoadErr] = useState(null)
  const [conflictNote, setConflictNote] = useState(null)
  const [deleteRow, setDeleteRow] = useState(null)

  useEffect(() => { load() }, [branchId])

  async function load() {
    setLoading(true)
    try {
      const { data, error } = await supabase
        .from('branch_closures')
        .select('*')
        .eq('branch_id', branchId)
        .order('closed_from')
      if (error) throw error
      setRows(data || []); setLoadErr(null)
    } catch (e) { setLoadErr(e) }
    setLoading(false)
  }

  // Rezervace, které už v zavíraném termínu na této pobočce existují.
  // Období se kvůli nim NEblokuje — obsluha je musí vyřešit ručně (přesun/storno).
  // Pobočka = pobočka REZERVACE (bookings.branch_id; nevyzvednutá jde s motorkou), u NULL záloha přes
  // aktuální motorky pobočky. Dřív embed `motorcycles!inner` bez FK (bookings má 2 FK → PGRST201) tiše padal.
  async function countConflicts(f, t) {
    try {
      const { data: bm, error: bmErr } = await supabase.from('motorcycles').select('id').eq('branch_id', branchId)
      if (bmErr) throw bmErr
      const { count, error } = await supabase
        .from('bookings')
        .select('id', { count: 'exact', head: true })
        .or(branchOrFilter(branchId, (bm || []).map(m => m.id)))
        .in('status', ['pending', 'reserved', 'active'])
        .lte('start_date', `${t}T23:59:59`)
        .gte('end_date', `${f}T00:00:00`)
      if (error) throw error
      return count || 0
    } catch (e) {
      console.error('countConflicts', e)
      return null
    }
  }

  async function handleAdd() {
    setErr(null); setConflictNote(null)
    if (!from || !to) { setErr('Vyplňte datum od i do.'); return }
    if (to < from) { setErr('Datum „do“ nesmí být dříve než „od“.'); return }
    setSaving(true)
    try {
      const { data: { user } } = await supabase.auth.getUser()
      const payload = {
        branch_id: branchId,
        closed_from: from,
        closed_to: to,
        reason: reason.trim() || null,
        created_by: user?.id || null,
      }
      const result = await debugAction('branch_closures.create', 'BranchClosures', () =>
        supabase.from('branch_closures').insert(payload).select().single()
      , payload)
      if (result?.error) throw new Error(result.error.message)
      await supabase.from('admin_audit_log').insert({
        admin_id: user?.id,
        action: 'branch_closure_created',
        new_data: { branch: branch.name, from, to, reason: payload.reason },
      })
      const conflicts = await countConflicts(from, to)
      if (conflicts > 0) {
        setConflictNote(`Pozor: v tomto termínu už na pobočce ${conflicts >= 2 && conflicts <= 4 ? 'jsou' : 'je'} ${plural(conflicts, 'živá rezervace', 'živé rezervace', 'živých rezervací')}. Období je uložené, ale stávající rezervace se samy neruší — přesuňte je, nebo stornujte.`)
      } else if (conflicts === null) {
        setConflictNote('Období je uložené, ale kontrola stávajících rezervací v termínu selhala — ověřte je ručně v Rezervacích.')
      }
      setFrom(''); setTo(''); setReason('')
      purgeWebCache() // dostupnost na webu hned
      load(); onChanged?.()
    } catch (e) {
      setErr(staffErr(e, 'Období se nepodařilo uložit.'))
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(row) {
    setDeleteRow(null); setErr(null)
    try {
      const { error } = await supabase.from('branch_closures').delete().eq('id', row.id)
      if (error) throw error
      const { data: { user } } = await supabase.auth.getUser()
      await supabase.from('admin_audit_log').insert({
        admin_id: user?.id,
        action: 'branch_closure_deleted',
        new_data: { branch: branch.name, from: row.closed_from, to: row.closed_to },
      })
      purgeWebCache() // dostupnost na webu hned
      load(); onChanged?.()
    } catch (e) {
      setErr(staffErr(e, 'Období se nepodařilo smazat.'))
    }
  }

  const today = pragueToday()

  return (
    <div>
      <div className="rounded-lg mb-3 text-sm" style={{ padding: '10px 12px', background: '#f1faf7', color: '#1a2e22' }}>
        <strong>Zavírací období</strong> = termín, kdy pobočka nefunguje (zimní sezona, rekonstrukce, dovolená).
        V těchto dnech <strong>nelze zarezervovat žádnou motorku této pobočky</strong> — dny jsou v kalendáři webu
        i appky obsazené a rezervaci odmítne i databáze. Termín je včetně obou krajních dnů.
      </div>

      {branch.is_open !== true && (
        <div className="rounded-lg mb-3 text-sm" style={{ padding: '10px 12px', background: '#fee2e2', color: '#dc2626' }}>
          Pobočka je přepínačem nastavená jako <strong>ZAVŘENÁ</strong> — motorky na ní nejdou rezervovat v <strong>žádném</strong> termínu,
          bez ohledu na období níže. Pro běžný provoz ji přepněte na „Otevřená“ (tlačítko Upravit nahoře, nebo sloupec Provoz v seznamu poboček).
        </div>
      )}

      {/* Nové období */}
      <div className="flex flex-wrap items-end gap-2 mb-3">
        <div className="max-sm:flex-1 max-sm:min-w-[140px]">
          <label className="block text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>Zavřeno od</label>
          <input type="date" value={from} onChange={e => setFrom(e.target.value)} style={INPUT_STYLE} className="max-sm:w-full max-lg:min-h-[40px]" />
        </div>
        <div className="max-sm:flex-1 max-sm:min-w-[140px]">
          <label className="block text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>Zavřeno do</label>
          <input type="date" value={to} min={from || undefined} onChange={e => setTo(e.target.value)} style={INPUT_STYLE} className="max-sm:w-full max-lg:min-h-[40px]" />
        </div>
        <div className="flex-1" style={{ minWidth: 180 }}>
          <label className="block text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>Důvod (nepovinné)</label>
          <input type="text" value={reason} placeholder="např. zimní sezona"
            onChange={e => setReason(e.target.value)} style={{ ...INPUT_STYLE, width: '100%' }} className="max-lg:min-h-[40px]" />
        </div>
        <button onClick={handleAdd} disabled={saving || !from || !to}
          className="rounded-btn text-sm font-extrabold cursor-pointer border-none max-lg:min-h-[40px] max-sm:w-full"
          style={{ padding: '8px 16px', background: '#1a2e22', color: '#74FB71', opacity: saving || !from || !to ? 0.5 : 1 }}>
          {saving ? 'Ukládám…' : 'Přidat období'}
        </button>
      </div>

      {err && <p className="mb-2 text-sm" style={{ color: '#dc2626' }}>{err}</p>}
      {conflictNote && <p className="mb-2 text-sm font-bold" style={{ color: '#b45309' }}>{conflictNote}</p>}

      <LoadError error={loadErr} what="zavírací období" onRetry={load} />
      {loading ? <Loading compact /> : rows.length === 0 ? !loadErr && (
        <Empty compact>Žádné zavírací období — pobočka je celoročně v provozu.</Empty>
      ) : (
        <div className="space-y-1">
          {rows.map((r, i) => {
            const past = r.closed_to < today
            const now = r.closed_from <= today && r.closed_to >= today
            return (
              <div key={r.id} className="flex items-center gap-2 text-sm max-lg:flex-wrap"
                style={{ padding: '8px 10px', background: i % 2 === 0 ? '#f8fcfa' : '#fff', borderRadius: 8, opacity: past ? 0.55 : 1 }}>
                <span className="font-bold font-mono max-lg:whitespace-nowrap" style={{ color: '#0f1a14' }}>
                  {fmtDate(r.closed_from)} – {fmtDate(r.closed_to)}
                </span>
                <span className="inline-block rounded-btn text-[11px] font-extrabold tracking-wide uppercase"
                  style={{
                    padding: '2px 6px',
                    background: now ? '#fee2e2' : past ? '#f3f4f6' : '#fef3c7',
                    color: now ? '#dc2626' : past ? '#1a2e22' : '#b45309',
                  }}>
                  {now ? 'Zavřeno teď' : past ? 'Proběhlo' : 'Naplánováno'}
                </span>
                {r.reason && <span style={{ color: '#1a2e22' }}>{r.reason}</span>}
                <button onClick={() => setDeleteRow(r)}
                  className="ml-auto rounded-btn text-sm font-bold cursor-pointer border-none max-lg:min-h-[36px]"
                  style={{ padding: '3px 10px', background: '#fee2e2', color: '#dc2626' }}>
                  Smazat
                </button>
              </div>
            )
          })}
        </div>
      )}

      {deleteRow && (
        <ConfirmDialog
          open danger title="Smazat zavírací období?"
          message={`${fmtDate(deleteRow.closed_from)} – ${fmtDate(deleteRow.closed_to)} — motorky pobočky půjde v tomto termínu zase rezervovat.`}
          onConfirm={() => handleDelete(deleteRow)}
          onCancel={() => setDeleteRow(null)}
        />
      )}
    </div>
  )
}

export default TabClosures
