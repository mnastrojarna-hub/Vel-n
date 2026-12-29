// Smazání účtu zákazníka z detailu. Vrací null = smazáno, jinak větu, proč to nešlo (nic se nesmazalo).
import { supabase } from '../../lib/supabase'
import { debugAction } from '../../lib/debugLog'
import { staffErr } from '../../lib/staffError'
import { dateText } from '../../lib/format'
import { STATUS_LABELS } from '../booking/bookingConstants'
import { subscriptionBlocksDelete, ACCOUNT_DELETE_BLOCKED } from '../subscriptions/subscriptionApi'
import { OPEN_BOOKING_STATUSES } from './docsResult'

export async function deleteCustomer(id) {
  const open = await debugAction('customer.checkBookings', 'CustomerDetail', () =>
    supabase.from('bookings').select('id').eq('user_id', id).in('status', OPEN_BOOKING_STATUSES)
  , { customer_id: id })
  // Nejde ověřit = nemazat: níž se nevratně mažou naskenované doklady
  if (open?.error) return `Nepodařilo se ověřit rezervace zákazníka, účet se nesmazal: ${staffErr(open.error)}`
  if (open?.data?.length > 0) return 'Zákazník má aktivní rezervace. Nejdřív je stornujte.'

  // Předplatné (běžící / s dluhem / s nevyplacenou vratkou) smazání účtu blokuje — zjistit PŘED mazáním dokladů ze
  // Storage, ať odmítnutí serveru (`active_subscription`) nenechá zákazníka bez naskenovaných dokladů.
  if (await subscriptionBlocksDelete(id)) return ACCOUNT_DELETE_BLOCKED

  // Naskenované doklady zákazníka ze Storage (documents/<user_id>/). Přímý DELETE
  // ze storage.objects v SQL blokuje trigger protect_delete, proto přes Storage API
  // (admin má přístup přes RLS). DB řádky documents padnou kaskádou v RPC níž.
  // Účetní soubory (invoices/…, generated/…) mají jiný prefix → zůstávají.
  await debugAction('customer.deleteDocs', 'CustomerDetail', async () => {
    const list = await supabase.storage.from('documents').list(id)
    if (list?.error) return list
    const files = list?.data || []
    if (files.length === 0) return { data: { count: 0 } }
    return supabase.storage.from('documents').remove(files.map(f => `${id}/${f.name}`))
  }, { customer_id: id })

  // Delete profile + auth.users atomically via RPC (SECURITY DEFINER)
  const result = await debugAction('customer.delete', 'CustomerDetail', () =>
    supabase.rpc('delete_customer_account', { p_user_id: id })
  , { customer_id: id })
  if (result?.error) {
    // Fallback: try profile-only delete if RPC doesn't exist yet
    if (result.error.message?.includes('does not exist') || result.error.code === '42883') {
      const fallback = await supabase.from('profiles').delete().eq('id', id)
      return fallback?.error ? staffErr(fallback.error) : null
    }
    return staffErr(result.error)
  }
  // RPC proběhla, ale vrátila byznys-chybu uvnitř JSONB payloadu.
  // Bez tohoto větvení admin viděl "smazáno", i když auth.users zůstal nedotčený.
  const e = result?.data?.error
  if (!e) return null
  if (e === 'active_bookings') {
    // Vypiš KONKRÉTNÍ blokující rezervace (číslo/stav/termín) — ať admin nehledá
    // „neviditelnou" rezervaci (může být skrytá filtrem v seznamu / 1denní).
    const { data: bks } = await supabase.from('bookings').select('id, status, start_date, end_date')
      .eq('user_id', id).in('status', OPEN_BOOKING_STATUSES).order('start_date', { ascending: true })
    const list = (bks || []).map(b =>
      `#${String(b.id).slice(-8).toUpperCase()} · ${STATUS_LABELS[b.status] || b.status} · ${dateText(b.start_date)}–${dateText(b.end_date)}`
    ).join('   ·   ')
    return `Zákazník má ${result.data.count ?? ''} aktivních/čekajících rezervací — nejdřív je stornujte: ${list || '(otevřete rezervace zákazníka)'}`
  }
  if (e === 'not_authorized') return 'Nemáte oprávnění smazat tento účet.'
  if (e === 'active_subscription') return ACCOUNT_DELETE_BLOCKED
  return `Smazání selhalo: ${staffErr(result.data)}`
}
