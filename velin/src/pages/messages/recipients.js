// Komu půjde hromadná zpráva nebo kampaň — jedno místo pro počet na obrazovce i pro samotné odeslání.
import { supabase } from '../../lib/supabase'
import { fetchAllRows } from '../../lib/branchFleet'

// Souhlas s konkrétním kanálem — kampaň (edge send-broadcast) ho vyžaduje vedle souhlasu s marketingem.
const CONSENT = { email: 'consent_email', whatsapp: 'consent_whatsapp', sms: 'consent_sms' }

async function usersWithBooking(completedOnly) {
  const rows = await fetchAllRows(() => {
    const q = supabase.from('bookings').select('user_id').order('id')
    return completedOnly ? q.eq('status', 'completed') : q
  })
  return new Set(rows.map(r => r.user_id).filter(Boolean))
}

/** Zákazníci skupiny [{ id, full_name, email, phone }]; `marketing` = jen se souhlasem (kampaně). Chyba čtení se vyhodí. */
export async function loadRecipients({ channel, segment, country, language, marketing = false }) {
  const contact = channel === 'email' ? 'email' : 'phone'
  const rows = await fetchAllRows(() => {
    let q = supabase.from('profiles').select('id, full_name, email, phone').not(contact, 'is', null)
    if (marketing) q = q.eq('marketing_consent', true).eq(CONSENT[channel] || CONSENT.sms, true)
    if (country) q = q.eq('country', country)
    if (language) q = q.eq('language', language)
    if (segment === 'vip') q = q.gt('reliability_score->total', 80)   // stejný tvar jako edge send-broadcast
    return q.order('id')
  })
  if (segment === 'past_customers') { const ids = await usersWithBooking(true); return rows.filter(r => ids.has(r.id)) }
  if (segment === 'new_no_booking') { const ids = await usersWithBooking(false); return rows.filter(r => !ids.has(r.id)) }
  return rows
}
