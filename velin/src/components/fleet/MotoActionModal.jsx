import { termSupported } from '../../lib/serviceTerm'
import { useState, useEffect, useLayoutEffect, useRef } from 'react'
import { supabase } from '../../lib/supabase'
import { purgeWebCache } from '../../lib/webCache'
import Modal from '../ui/Modal'
import Button from '../ui/Button'
import ReplacementMotoPicker from './ReplacementMotoPicker'
import ServiceChecklistView from './ServiceChecklistView'
import { labelsToItems, mergeItemsByLabel } from './CustomServiceItems'
import { ask, tell } from '../../lib/ask'
import { dateText, dateTimeText, plural } from '../../lib/format'
import { staffErr } from '../../lib/staffError'
import { UNAVAILABLE_REASONS } from './motoActionConstants'
import MotoStatusPanel from './MotoStatusPanel'
import { fetchBlockingBookings, fetchActiveBookings, blockingBookingsMessage } from './bookingGuard'
import { confirmTrailerBranchMove } from '../../pages/BranchHelpers'
import { moveMotos } from '../../lib/motoMove'
import { useOdometerPrompt } from './OdometerReadingModal'
import { MOBILE_QUERY } from '../../hooks/useIsMobile'

// Zápis, který se nepovedl, se NESMÍ tvářit jako hotový (dřív „Motorka odeslána do servisu“ i po chybě).
const must = async (query) => { const { data, error } = await query; if (error) throw error; return data }

export default function MotoActionModal({ open, onClose, moto, onUpdated }) {
  const [branches, setBranches] = useState([])
  const [selectedBranch, setSelectedBranch] = useState('')
  const [reason, setReason] = useState('')
  const [customReason, setCustomReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [success, setSuccess] = useState(null)
  const [showChecklist, setShowChecklist] = useState(false)
  // Checklist má dva režimy: úprava otevřeného záznamu vs. NOVÝ servis.
  // Režim nesmí být odvozen z hasOpenLogs — motorka může mít otevřený záznam
  // (např. zimní odstávku) a přesto potřebuje přidat další servis.
  const [checklistEdit, setChecklistEdit] = useState(false)
  const [showReplacement, setShowReplacement] = useState(false)
  const [pendingLogId, setPendingLogId] = useState(null)
  const [unavailableUntil, setUnavailableUntil] = useState('')
  const [showDeactReplace, setShowDeactReplace] = useState(false)
  const [openLogs, setOpenLogs] = useState([])
  // Přesun obslužná ↔ samoobslužná jen se stavem tachometru (okno nad touto modálkou)
  const [odoModal, askOdometer] = useOdometerPrompt()
  // Telefon/tablet: přepnutí obsahu okna (správa ↔ checklist ↔ výběr náhrady) začíná nahoře —
  // okno (.mg-modal, overflow:auto) jinak drží posun z předchozí obrazovky a nadpis, nápověda
  // i hledání checklistu zůstanou mimo obraz. Značka topRef je skrytá (bez vlivu na rozvržení).
  const topRef = useRef(null)
  const view = showChecklist ? 'checklist' : showReplacement ? 'replacement' : showDeactReplace ? 'deact' : 'status'
  useLayoutEffect(() => {
    const box = topRef.current?.closest('.mg-modal')
    if (box && window.matchMedia?.(MOBILE_QUERY).matches) box.scrollTop = 0
  }, [view])

  useEffect(() => {
    if (open && moto?.id) {
      supabase.from('branches').select('id, name, type, active').order('name')
        .then(({ data, error: e }) => { setBranches(data || []); if (e) setError(`Pobočky se nepodařilo načíst: ${staffErr(e)}`) })
      // Check for open maintenance_log entries
      supabase.from('maintenance_log').select('id, description, service_date, scheduled_date, status, items, is_urgent')
        .eq('moto_id', moto.id).is('completed_date', null)
        .then(({ data, error: e }) => { setOpenLogs(data || []); if (e) setError(`Otevřené servisy se nepodařilo načíst — okno zavřete a otevřete znovu. ${staffErr(e)}`) })
      setSelectedBranch(''); setReason(''); setCustomReason(''); setError(null); setSuccess(null)
      setShowChecklist(false); setChecklistEdit(false); setShowReplacement(false); setShowDeactReplace(false); setPendingLogId(null); setUnavailableUntil('')
    }
  }, [open, moto?.id])

  if (!open || !moto) return null

  const isSamoobsluzna = moto.branches?.type === 'samoobslužná'

  async function logAudit(action, details) {
    try { const { data: { user } } = await supabase.auth.getUser()
      await supabase.from('admin_audit_log').insert({ admin_id: user?.id, action, new_data: details })
    } catch {}
  }

  // Po úspěšné změně motorky zneplatni cache webu (jinak katalog drží starý
  // stav až 30 min) a teprve pak refetchni Velín.
  const refresh = () => { purgeWebCache(); onUpdated?.() }

  async function handleMigrate() {
    if (!selectedBranch) return
    const target = branches.find(b => b.id === selectedBranch)
    // Samoobslužná pobočka vozík nevydává — živé rezervace s vozíkem potvrdit.
    if (busy) return
    setBusy(true); setError(null)  // dvojklik během await confirm by spustil přesun dvakrát
    if (!(await confirmTrailerBranchMove(supabase, target, [moto.id]))) { setBusy(false); return }
    try {
      // RPC admin_move_motorcycle (audit v DB); mezi obslužnou ↔ samoobslužnou se zeptá na stav tachometru
      const moved = await moveMotos({ motos: [moto], branchId: selectedBranch, branchName: target?.name, askOdometer, note: 'Velín — správa motorky' })
      if (!moved) return   // zrušeno — nic se nepřesunulo
      setSuccess(`Přesunuto na ${target?.name} · kódy rezervací zůstávají (nové jen při kolizi), zákazníci s vydanými kódy dostali zprávu s novou pobočkou`); refresh()
    } catch (e) { setError(staffErr(e)) } finally { setBusy(false) }
  }

  async function handleSendToService({ selected, selectedLabels, fullDescription, isUrgent, serviceDateFrom, serviceDateTo }) {
    setBusy(true); setError(null)
    try {
      const today = new Date().toISOString().slice(0, 10)
      const serviceStart = serviceDateFrom || today
      // Servis naplánovaný na budoucí den NESMÍ motorku vyřadit už dnes — status
      // na 'maintenance' a stornování aktuálních pronájmů řešíme jen když servis
      // začíná dnes (nebo dříve). Záznam je pak 'pending' až do dne servisu.
      const isFuture = serviceStart > today
      if (!isFuture) {
        // Probíhající pronájem se NESMÍ rušit — motorku, na které někdo právě jede,
        // nelze poslat do servisu. Admin musí pronájem nejdřív vyřešit individuálně
        // (úprava rezervace dle dohody se zákazníkem).
        const active = await fetchActiveBookings(moto.id)
        if (active.length > 0) {
          await tell(blockingBookingsMessage(active), { title: 'Nejde provést', danger: true })
          setBusy(false); return
        }
      }
      const future = await must(supabase.from('bookings').select('id, start_date, end_date').eq('moto_id', moto.id).eq('status', 'reserved').gte('end_date', serviceStart).order('start_date').limit(5))
      // plán na jindy nic neblokuje — rezervace zkontroluje potvrzení termínu (Servis → V servisu)
      const planLater = isFuture && !isUrgent && await termSupported()
      if (!planLater && future?.length > 0) {
        const lines = future.map(b => `${dateText(b.start_date)} – ${dateText(b.end_date)}`).join('\n')
        await tell(`Budoucí rezervace (${future.length}):\n${lines}\nMotorka musí být ze servisu zpět včas.`, { title: 'Upozornění' })
      }
      if (!isFuture) await must(supabase.from('motorcycles').update({ status: 'maintenance' }).eq('id', moto.id))
      const { data: logData, error: logErr } = await supabase.from('maintenance_log').insert({
        moto_id: moto.id, description: fullDescription, service_type: 'extraordinary',
        service_date: serviceStart, scheduled_date: serviceDateTo || serviceStart,
        status: isFuture ? 'pending' : 'in_service', is_urgent: isUrgent,   // km doplní DB ze stavu tachometru (km_auto)
        items: labelsToItems(selectedLabels),
      }).select('id').single()
      if (logErr) throw new Error(`${isFuture ? 'Servis se nenaplánoval' : 'Motorka je v servisu, ale servisní záznam se neuložil'}: ${staffErr(logErr)}`)
      await supabase.from('service_orders').insert({
        moto_id: moto.id, type: fullDescription || 'Mimořádný servis', notes: selectedLabels.join(', '),
        status: isFuture ? 'pending' : 'in_service', maintenance_log_id: logData?.id,
      })
      await logAudit('motorcycle_status_changed', { moto_id: moto.id, to_status: 'maintenance', is_urgent: isUrgent, checklist: selected })

      const days = serviceDateTo && serviceDateFrom ? Math.ceil((new Date(serviceDateTo) - new Date(serviceDateFrom)) / 86400000) : 0
      const month = new Date().getMonth()
      if (days > 3 && month >= 3 && month <= 9 && moto.branch_id && isSamoobsluzna) {
        setPendingLogId(logData?.id); setShowReplacement(true); setShowChecklist(false); setBusy(false); return
      }
      setSuccess(planLater ? 'Servis naplánován. Motorka se dál půjčuje, dokud v Servisu → V servisu nepotvrdíte termín.' : isFuture ? 'Servis naplánován' : 'Motorka odeslána do servisu'); refresh()
    } catch (e) { setError(staffErr(e)) } finally { setBusy(false) }
  }

  // Update existing maintenance_log entry (edit mode)
  async function handleUpdateService({ selectedLabels, fullDescription, isUrgent, serviceDateFrom, serviceDateTo }) {
    const logToUpdate = openLogs[0]
    if (!logToUpdate) return
    setBusy(true); setError(null)
    try {
      const today = new Date().toISOString().slice(0, 10)
      await must(supabase.from('maintenance_log').update({
        description: fullDescription,
        service_date: serviceDateFrom || today,
        scheduled_date: serviceDateTo || serviceDateFrom || today,
        is_urgent: isUrgent,
        items: mergeItemsByLabel(logToUpdate.items, selectedLabels),   // zachová odškrtnutí, poznámky a úkony přidané technikem
      }).eq('id', logToUpdate.id))
      await logAudit('maintenance_log_updated', { log_id: logToUpdate.id, moto_id: moto.id })
      setShowChecklist(false)
      setSuccess('Servisní plán aktualizován'); refresh()
    } catch (e) { setError(staffErr(e)) } finally { setBusy(false) }
  }

  // Close open maintenance logs + set status active
  async function handleCloseServiceAndActivate() {
    setBusy(true); setError(null)
    try {
      const today = new Date().toISOString().slice(0, 10)
      await must(supabase.from('maintenance_log').update({ completed_date: today, status: 'completed' })
        .eq('moto_id', moto.id).is('completed_date', null))
      await supabase.from('service_orders').update({ status: 'completed', completed_at: new Date().toISOString() })
        .eq('moto_id', moto.id).in('status', ['pending', 'in_service'])
      await must(supabase.from('motorcycles').update({ status: 'active', last_service_date: today }).eq('id', moto.id))
      await logAudit('motorcycle_service_closed', { moto_id: moto.id, open_logs: openLogs.length })
      setSuccess('Servis ukončen, motorka aktivní'); refresh()
    } catch (e) { setError(staffErr(e)) } finally { setBusy(false) }
  }

  async function handleStatusChange(newStatus) {
    setBusy(true); setError(null)
    try {
      const today = new Date().toISOString().slice(0, 10)
      if (newStatus !== 'active' && newStatus !== 'maintenance') {
        // Vyřazení (dočasné/trvalé) NESMÍ rušit rezervace. Pokud má motorka
        // aktivní/nadcházející/pending rezervaci, akci zablokuj — admin ji vyřeší
        // individuálně (úprava rezervace dle dohody se zákazníkem).
        const blocking = await fetchBlockingBookings(moto.id)
        if (blocking.length > 0) {
          await tell(blockingBookingsMessage(blocking), { title: 'Nejde provést', danger: true })
          setBusy(false); return
        }
      }
      const upd = { status: newStatus }
      if (newStatus === 'active') {
        upd.last_service_date = today; upd.unavailable_until = null; upd.unavailable_reason = null
        // Check for open maintenance logs — warn before closing them
        const openSvcLogs = await must(supabase.from('maintenance_log').select('id, description, items')
          .eq('moto_id', moto.id).is('completed_date', null))
        if (openSvcLogs?.length > 0) {
          const itemCount = openSvcLogs.reduce((sum, l) => sum + (l.items?.length || 0), 0)
          if (!(await ask(`Motorka má ${plural(openSvcLogs.length, 'otevřený servisní záznam', 'otevřené servisní záznamy', 'otevřených servisních záznamů')} (${plural(itemCount, 'úkon', 'úkony', 'úkonů')}). Vrácením do provozu se všechny záznamy uzavřou.\n\nPokud chcete zachovat servisní záznamy, použijte „Vrátit do servisu“.\n\nPokračovat a uzavřít záznamy?`, { confirmLabel: 'Uzavřít a vrátit do provozu' }))) {
            setBusy(false); return
          }
        }
        // Close open maintenance logs + service orders
        await must(supabase.from('maintenance_log').update({ completed_date: today, status: 'completed' })
          .eq('moto_id', moto.id).is('completed_date', null))
        await supabase.from('service_orders').update({ status: 'completed', completed_at: new Date().toISOString() })
          .eq('moto_id', moto.id).in('status', ['pending', 'in_service'])
      }
      if (newStatus === 'maintenance') {
        upd.unavailable_until = null; upd.unavailable_reason = null
        // Preserve existing maintenance_log entries — do NOT modify them
      }
      if (newStatus === 'unavailable') {
        const reasonText = reason === 'other' ? customReason : UNAVAILABLE_REASONS.find(r => r.value === reason)?.label
        upd.unavailable_reason = reasonText || null
        if (unavailableUntil) {
          upd.unavailable_until = unavailableUntil
        } else {
          // Max do 28.2. následujícího roku
          const now = new Date()
          const maxYear = now.getMonth() <= 1 ? now.getFullYear() : now.getFullYear() + 1
          upd.unavailable_until = `${maxYear}-02-28T23:59:59`
        }
      }
      await must(supabase.from('motorcycles').update(upd).eq('id', moto.id))
      const reasonText = reason === 'other' ? customReason : UNAVAILABLE_REASONS.find(r => r.value === reason)?.label
      await logAudit('motorcycle_status_changed', { moto_id: moto.id, from_status: moto.status, to_status: newStatus, reason: reasonText || null })
      const labels = { active: 'Aktivní', maintenance: 'V servisu', unavailable: 'Dočasně vyřazena', retired: 'Trvale vyřazena' }
      setSuccess(`Stav: ${labels[newStatus] || newStatus}${unavailableUntil ? ` (do ${dateTimeText(unavailableUntil)})` : ''}`)
      refresh()
    } catch (e) { setError(staffErr(e)) } finally { setBusy(false) }
  }

  async function handleDeactivateReplace(replacement) {
    if (busy) return
    setBusy(true); setError(null)  // dvojklik během await níže by deaktivoval/přesouval dvakrát
    try {
      // Deaktivace NESMÍ osiřet zákaznickou rezervaci — pokud nějaká existuje,
      // admin ji vyřeší individuálně (úprava rezervace) ještě před deaktivací.
      const blocking = await fetchBlockingBookings(moto.id)
      if (blocking.length > 0) {
        await tell(blockingBookingsMessage(blocking), { title: 'Nejde provést', danger: true })
        setShowDeactReplace(false)
        return
      }
      // Náhrada se stěhuje NA pobočku servisovaného kusu — když je samoobslužná,
      // přijdou její živé rezervace s vozíkem o krytí (stejná úvaha jako u ručního
      // přesunu výše).
      if (moto.branch_id && replacement?.id &&
          !(await confirmTrailerBranchMove(supabase, moto.branch_id, [replacement.id]))) return
      if (moto.branch_id && replacement?.id) {
        // Přesun jen přes RPC (obslužná ↔ samoobslužná se stavem tachometru); zrušení = nic se nemění
        const moved = await moveMotos({ motos: [replacement], branchId: moto.branch_id, branchName: moto.branches?.name, askOdometer, note: 'Velín — náhrada za deaktivovanou motorku' })
        if (!moved) return
        const { error: rErr } = await supabase.from('motorcycles').update({ status: 'active' }).eq('id', replacement.id)
        if (rErr) throw rErr
      }
      const now = new Date()
      const maxYear = now.getMonth() <= 1 ? now.getFullYear() : now.getFullYear() + 1
      const reasonText = reason === 'other' ? customReason : UNAVAILABLE_REASONS.find(r => r.value === reason)?.label
      const { error: dErr } = await supabase.from('motorcycles').update({
        status: 'unavailable',
        unavailable_reason: reasonText || 'Deaktivováno — náhrada',
        unavailable_until: unavailableUntil || `${maxYear}-02-28T23:59:59`,
      }).eq('id', moto.id)
      if (dErr) throw dErr
      await logAudit('moto_deactivated_replaced', { moto_id: moto.id, replacement_id: replacement?.id, branch_id: moto.branch_id })
      setSuccess('Deaktivováno, náhrada přiřazena'); refresh()
    } catch (e) { setError(staffErr(e)) } finally { setBusy(false) }
  }

  // Náhrada za kus poslaný do dlouhého servisu (>3 dny v sezóně).
  async function handleServiceReplace(r) {
    if (busy) return
    setBusy(true); setError(null)  // dvojklik během await confirm by přesunul dvakrát
    try {
      if (r?.id && moto.branch_id) {
        if (!(await confirmTrailerBranchMove(supabase, moto.branch_id, [r.id]))) return
        const moved = await moveMotos({ motos: [r], branchId: moto.branch_id, branchName: moto.branches?.name, askOdometer, note: 'Velín — náhrada za motorku v servisu' })
        if (!moved) return   // zrušeno v okně stavu tachometru
        const { error: rErr } = await supabase.from('motorcycles').update({ status: 'active' }).eq('id', r.id)
        if (rErr) throw rErr
        if (pendingLogId) await must(supabase.from('maintenance_log').update({ replacement_moto_id: r.id }).eq('id', pendingLogId))
        await logAudit('moto_replaced_long_service', { moto_id: moto.id, replacement_id: r.id })
      }
      setShowReplacement(false); setSuccess('Motorka v servisu, náhrada přiřazena'); refresh()
    } catch (e) { setError(staffErr(e)) } finally { setBusy(false) }
  }

  async function handleDeactivateSimple() {
    if (busy) return
    setBusy(true); setError(null)
    try {
      // Deaktivace NESMÍ osiřet zákaznickou rezervaci — pokud nějaká existuje,
      // admin ji vyřeší individuálně (úprava rezervace) ještě před deaktivací.
      const blocking = await fetchBlockingBookings(moto.id)
      if (blocking.length > 0) {
        await tell(blockingBookingsMessage(blocking), { title: 'Nejde provést', danger: true })
        return
      }
      const now = new Date()
      const maxYear = now.getMonth() <= 1 ? now.getFullYear() : now.getFullYear() + 1
      const reasonText = reason === 'other' ? customReason : UNAVAILABLE_REASONS.find(r => r.value === reason)?.label
      await must(supabase.from('motorcycles').update({
        status: 'unavailable',
        unavailable_reason: reasonText || 'Deaktivováno',
        unavailable_until: unavailableUntil || `${maxYear}-02-28T23:59:59`,
      }).eq('id', moto.id))
      await logAudit('moto_deactivated', { moto_id: moto.id })
      setSuccess('Motorka dočasně vyřazena'); refresh()
    } catch (e) { setError(staffErr(e)) } finally { setBusy(false) }
  }

  const hasOpenLogs = openLogs.length > 0
  const openChecklist = (edit) => { setChecklistEdit(edit); setError(null); setShowChecklist(true) }

  return (
    <>
    <Modal open={open} onClose={showChecklist ? () => setShowChecklist(false) : onClose}
      title={showChecklist ? `${moto.model} — ${checklistEdit ? 'Upravit servisní plán' : 'Úkony servisu'}` : `${moto.model} — Správa`} wide>
      <i ref={topRef} hidden />

      {showChecklist ? (
        <ServiceChecklistView moto={moto}
          onConfirm={checklistEdit ? handleUpdateService : handleSendToService}
          onBack={() => setShowChecklist(false)} busy={busy} error={error}
          initialData={checklistEdit ? openLogs[0] : null}
          editMode={checklistEdit} />
      ) : showReplacement ? (
        <div className="p-3 rounded-lg" style={{ background: '#fef3c7', border: '1px solid #fde68a' }}>
          <div className="text-sm font-bold mb-2" style={{ color: '#b45309' }}>Servis &gt;3 dny v sezóně — vyberte náhradu na {moto.branches?.name || '—'}:</div>
          <ReplacementMotoPicker branchId={moto.branch_id} excludeMotoId={moto.id}
            onSelect={handleServiceReplace}
            onCancel={() => { setShowReplacement(false); setSuccess('Motorka v servisu (bez náhrady)'); refresh() }} />
        </div>
      ) : showDeactReplace ? (
        <div className="p-3 rounded-lg" style={{ background: '#ede9fe', border: '1px solid #c4b5fd' }}>
          <div className="text-sm font-bold mb-2" style={{ color: '#7c3aed' }}>Deaktivovat {moto.model} — vyberte náhradu:</div>
          <ReplacementMotoPicker branchId={moto.branch_id} excludeMotoId={moto.id}
            onSelect={handleDeactivateReplace} onCancel={() => setShowDeactReplace(false)} />
        </div>
      ) : (
        <MotoStatusPanel
          moto={moto} branches={branches} selectedBranch={selectedBranch} setSelectedBranch={setSelectedBranch}
          handleMigrate={handleMigrate} handleStatusChange={handleStatusChange}
          handleCloseServiceAndActivate={handleCloseServiceAndActivate}
          handleDeactivateSimple={handleDeactivateSimple}
          openChecklist={openChecklist} setShowDeactReplace={setShowDeactReplace}
          reason={reason} setReason={setReason} customReason={customReason} setCustomReason={setCustomReason}
          unavailableUntil={unavailableUntil} setUnavailableUntil={setUnavailableUntil}
          openLogs={openLogs} busy={busy} success={success} error={error}
          onClose={onClose} isSamoobsluzna={isSamoobsluzna}
        />
      )}
    </Modal>
    {odoModal}
    </>
  )
}

// StatusBtn and UnavailableReasonPicker moved to ./MotoActionHelpers.jsx
