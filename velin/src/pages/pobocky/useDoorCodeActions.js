import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { ask } from '../../lib/ask'
import { staffErr } from '../../lib/staffError'
import { fetchDocsGate } from '../../lib/docsGate'
import { isGearBooking, gearDocsGate } from '../../lib/bookingKind'
import { generateDoorCode } from '../BranchHelpers'

// Důvod zadržení kódu šatny, který zapisuje DB trigger _sync_locker_code u rezervace bez zapůjčené výbavy
// (hodnota v DB — NEMĚNIT). Obsluze se ukazuje „Bez zapůjčené výbavy“: vlastní výbava i „nic nevybral“.
export const OWN_GEAR_REASON = 'Vlastní výbava'
export const typeName = c => (c.code_type === 'motorcycle' ? 'motorky' : 'šatny')

// Má rezervace v šatně co vyzvednout? (RPC booking_needs_locker, stejné pravidlo jako DB trigger.) Když RPC v databázi
// není, kód šatny se vydá — nouzové generování nesmí kvůli tomu spadnout.
async function bookingNeedsLocker(bookingId) {
  const { data, error } = await supabase.rpc('booking_needs_locker', { p_booking_id: bookingId })
  if (error) { console.warn('[DoorCodes] booking_needs_locker failed:', error.message); return true }
  return data !== false
}

// ─── Zásahy obsluhy do kódů rezervací. Kódy běžně vydává databáze sama; zápisy jsou stejné jako dřív, navíc je potvrzení. ───
export function useDoorCodeActions({ branchId, branchName, onRefresh }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState(null)
  const [releaseConfirm, setReleaseConfirm] = useState(null)   // { code, missing[] } — odeslání kódů při neúplných dokladech
  const fail = e => setError(staffErr(e, 'Změna kódu se nepovedla.'))

  // Nouzově — jen když kódy nevznikly samy
  async function emergencyGenerate(booking) {
    const who = booking.profiles?.full_name || 'zákazník bez jména'
    if (!(await ask(`Vytvořit kódy ručně: ${who}, rezervace #${String(booking.id).slice(-8).toUpperCase()}, pobočka ${branchName}?\nKódy mají vzniknout samy při potvrzení rezervace; tohle je náhrada, když se to nestalo. S kompletními doklady je zákazník uvidí hned, bez nich zůstanou zadržené.`,
      { title: 'Nouzově generovat', danger: true, confirmLabel: 'Vytvořit kódy' }))) return
    setBusy(true); setError(null)
    try {
      // Doklady = serverová brána (stejné pravidlo jako auto_generate_door_codes); nejde-li vyhodnotit, kódy se zadrží.
      // Výpůjčka jen výbavy: stačí doklad totožnosti + 18 let a vzniká jen kód šatny.
      const gear = isGearBooking(booking)
      const rawGate = await fetchDocsGate({ bookingId: booking.id })
      const gate = gear ? gearDocsGate(rawGate) : rawGate
      const hasDocuments = gate?.ok === true
      const withheldReason = hasDocuments ? null : (gate?.reason || 'Doklady nelze ověřit')
      const needsLocker = gear || await bookingNeedsLocker(booking.id)
      // Kódy jezdí s motorkou: patří na pobočku, kde motorka stojí teď (obvykle tahle)
      const targetBranch = (!gear && booking.motorcycles?.branch_id) || branchId
      const row = code_type => ({
        branch_id: targetBranch, booking_id: booking.id, moto_id: booking.moto_id, code_type,
        door_code: generateDoorCode(), is_active: true, valid_from: booking.start_date, valid_until: booking.end_date,
        sent_to_customer: !!hasDocuments, sent_at: hasDocuments ? new Date().toISOString() : null, withheld_reason: withheldReason,
      })
      const codes = gear ? [row('accessories')] : needsLocker ? [row('motorcycle'), row('accessories')] : [row('motorcycle')]
      const { error: e } = await supabase.from('branch_door_codes').insert(codes)
      if (e) throw e
      const { data: { user } } = await supabase.auth.getUser()
      await supabase.from('admin_audit_log').insert({
        admin_id: user?.id, action: 'door_codes_emergency_generated',
        new_data: { booking_id: booking.id, branch_id: targetBranch, withheld: !hasDocuments, docs_reason: withheldReason, locker: needsLocker, ...(gear ? { gear_only: true } : {}) },
      })
      onRefresh()
    } catch (e) { fail(e) } finally { setBusy(false) }
  }

  async function deactivate(code) {
    const who = code.bookings?.profiles?.full_name || 'zákazník'
    if (!(await ask(`Deaktivovat kód ${typeName(code)} ${code.door_code} (${who}), pobočka ${branchName}?\nPřestane platit hned; jednotka bez internetu ho může přijímat, dokud se nespojí. Zákazník se sám nic nedozví — dejte mu vědět.`,
      { title: 'Deaktivovat kód', danger: true, confirmLabel: 'Deaktivovat kód' }))) return
    const { error: e } = await supabase.from('branch_door_codes').update({ is_active: false }).eq('id', code.id)
    if (e) fail(e); else onRefresh()
  }

  async function activate(code) {
    setError(null)
    try {
      const upd = { is_active: true }
      // Kód šatny zadržený kvůli vlastní výbavě jde obnovit jen, když rezervace šatnu mezitím opravdu potřebuje
      const ownGear = code.code_type === 'accessories' && code.withheld_reason === OWN_GEAR_REASON
      if (ownGear) {
        if (!(await bookingNeedsLocker(code.booking_id))) { setError('Rezervace je bez zapůjčené výbavy — kód šatny nejde aktivovat. Vznikne sám, až zákazník zadá velikost výbavy (appka / web → Upravit rezervaci → Výbava).'); return }
        upd.withheld_reason = null
      }
      const { data: rows, error: e } = await supabase.from('branch_door_codes').update(upd).eq('id', code.id).select('sent_to_customer')
      if (e) throw e
      // Obnovený kód šatny, který zákazník už dřív dostal, oznámit v appce. Stav bere z řádku PO zápisu: pojistka v databázi
      // kód bez kompletních dokladů zadrží → číslo se pak neposílá.
      if (ownGear && rows?.[0]?.sent_to_customer === true && code.bookings?.user_id) {
        await supabase.from('admin_messages').insert({
          user_id: code.bookings.user_id, booking_id: code.booking_id, title: 'Kód šatny',
          message: `Kód šatny byl obnoven: ${code.door_code}`, type: 'info',
        }).then(() => {}, () => {})
      }
      onRefresh()
    } catch (e) { fail(e) }
  }

  // „Odeslat“ u zadrženého kódu: RPC admin_release_door_codes uvolní všechny zadržené kódy rezervace a pošle je zákazníkovi.
  // Uvolní i bez kompletních dokladů → nejdřív načíst bránu dokladů a při neúplných chtít výslovné potvrzení.
  async function resend(code) {
    setError(null); setNotice(null)
    const rawGate = await fetchDocsGate({ bookingId: code.booking_id })
    const gate = isGearBooking(code.bookings) ? gearDocsGate(rawGate) : rawGate
    if (gate?.ok !== true) { setReleaseConfirm({ code, missing: gate ? (gate.missing || []) : ['Stav dokladů se nepodařilo ověřit'] }); return }
    await release(code)
  }

  async function release(code) {
    setReleaseConfirm(null)
    try {
      const { data, error: e } = await supabase.rpc('admin_release_door_codes', { p_booking_id: code.booking_id })
      if (e) throw e
      if (!data?.success) throw new Error(staffErr(data, 'Kódy se nepodařilo uvolnit') + (data?.docs_reason ? ` (doklady: ${data.docs_reason})` : ''))
      const { data: { user } } = await supabase.auth.getUser()
      await supabase.from('admin_audit_log').insert({
        admin_id: user?.id, action: 'door_code_resent',
        new_data: { code_id: code.id, booking_id: code.booking_id, released: data.released, docs_reason: data.docs_reason || null },
      })
      if (data.docs_reason) setNotice(`Kódy odeslány (${data.released}×) na potvrzení obsluhy — doklady při odeslání neúplné: ${data.docs_reason}`)
      onRefresh()
    } catch (e) { fail(e) }
  }

  return { busy, error, notice, releaseConfirm, setReleaseConfirm, emergencyGenerate, deactivate, activate, resend, release }
}
