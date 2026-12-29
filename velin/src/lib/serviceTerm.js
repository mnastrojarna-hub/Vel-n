import { supabase } from './supabase'
import { audit, todayIso, fmtDate, isPlanOnly } from './serviceBook'

export { termSupported, isPlanOnly } from './serviceBook'

// Termín naplánovaného servisu (majitel 2026-12-29: „servis se přizpůsobuje výpůjčkám“).
// Plán (status pending) nic neblokuje a sám se na „V servisu“ nepřepne, dokud obsluha NEPOTVRDÍ TERMÍN — potvrzení
// na serveru (RPC service_confirm_term) nejdřív zkontroluje rezervace. Urgentní a právě běžící servis blokují hned.
// Dokud v databázi sloupec term_confirmed_at není, chová se Velín jako dřív (plán blokuje svůj termín).

const ERRORS = {
  forbidden: 'Na potvrzení termínu nemáte oprávnění.',
  not_found: 'Servisní záznam už neexistuje — obnovte stránku.',
  already_running: 'Servis už běží — motorka je v servisu.',
  closed: 'Servis je už dokončený.',
  urgent: 'Urgentní servis blokuje motorku vždy. Nejdřív u záznamu vypněte „Urgentní“.',
  past: 'Termín už uplynul — zadejte dnešní nebo pozdější datum.',
  bad_range: 'Konec servisu musí být po začátku.',
}

/** Potvrdí termín. Vrací { ok, started } nebo { ok:false, message, conflicts, next_from, next_to }. */
export async function confirmTerm(log, from, to) {
  const { data, error } = await supabase.rpc('service_confirm_term', { p_log_id: log.id, p_from: from, p_to: to || from, p_confirm: true })
  if (error) throw error
  if (data?.ok) { await audit('service_term_confirmed', { log_id: log.id, moto_id: log.moto_id, from, to: to || from }); return data }
  return { ...data, message: data?.error === 'booking_conflict' ? 'V tomto termínu už má motorku zákazník:' : (ERRORS[data?.error] || 'Termín se nepodařilo potvrdit.') }
}

/** Zruší potvrzení — dny se uvolní pro půjčování, servis zůstane jako plán. */
export async function releaseTerm(log) {
  const { data, error } = await supabase.rpc('service_confirm_term', { p_log_id: log.id, p_confirm: false })
  if (error) throw error
  if (!data?.ok) throw new Error(ERRORS[data?.error] || 'Potvrzení se nepodařilo zrušit.')
  await audit('service_term_released', { log_id: log.id, moto_id: log.moto_id })
}

/** Krátký štítek stavu termínu do přehledů: { label, color, bg } nebo null (běžící / starší databáze). */
export function termBadge(log) {
  if (!log || !('term_confirmed_at' in log) || log.completed_date || log.status !== 'pending') return null
  const day = (log.service_date || '').slice(0, 10)
  if (isPlanOnly(log)) {
    return day < todayIso()
      ? { label: `Plán na ${fmtDate(day)} uplynul — potvrďte nový termín`, color: '#b91c1c', bg: '#fee2e2' }
      : { label: `Plán ${fmtDate(day)} — nepotvrzený, neblokuje`, color: '#b45309', bg: '#fef3c7' }
  }
  return { label: log.is_urgent ? `Urgentní ${fmtDate(day)} — blokuje půjčování` : `Potvrzeno ${fmtDate(day)} — blokuje půjčování`, color: '#15803d', bg: '#dcfce7' }
}
