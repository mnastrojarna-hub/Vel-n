import { supabase } from '../../lib/supabase'
import { generateFinalInvoice } from '../../lib/invoiceUtils'
import { localIso } from '../../lib/localDate'

// Zrušení nezaplacených a předání (aktivaci) řeší VÝHRADNĚ server: auto_cancel_expired_pending (každé 2 minuty),
// auto_activate_reserved_bookings a skutečné převzetí na pobočce (protokol / kiosk).

// Prevent concurrent runs (React StrictMode double-mounts useEffect in dev,
// and we don't want two parallel passes racing on invoice numbers / status updates).
const _running = { kf: null, pendingPaid: null }
function _once(key, fn) {
  if (_running[key]) return _running[key]
  _running[key] = (async () => { try { return await fn() } finally { _running[key] = null } })()
  return _running[key]
}

// Zaplacená rezervace zaseklá v „čeká na platbu“ → rezervovaná. Nikdy ne rovnou „aktivní“: motorku vydává
// až předání na pobočce (dřív Velín zapsal vyzvednutí i zákazníkovi, který ještě nepřišel).
export async function autoFixPendingPaid() { return _once('pendingPaid', _autoFixPendingPaid) }
async function _autoFixPendingPaid() {
  try {
    const { data: stuck } = await supabase.from('bookings').select('id')
      .eq('status', 'pending').eq('payment_status', 'paid')
      .not('is_test', 'is', true) // testovací rezervace nechat na pokoji
    for (const b of (stuck || [])) {
      await supabase.from('bookings').update({ status: 'reserved', confirmed_at: new Date().toISOString() })
        .eq('id', b.id).eq('status', 'pending')
    }
  } catch (e) { console.error('[AutoFixPendingPaid]', e) }
}

// Dokončená zaplacená rezervace bez konečné faktury → vystavit. Stejná pravidla jako server
// (generate_final_invoice_on_complete): jen dokončená, ne test, ne náhradní motorka po SOS,
// ne výpůjčka z předplatného za 0 Kč. Starší než 60 dní se nedohánějí.
export async function autoGenerateKF() { return _once('kf', _autoGenerateKF) }
async function _autoGenerateKF() {
  try {
    const since = new Date(); since.setDate(since.getDate() - 60)
    const { data: done } = await supabase.from('bookings').select('id')
      .eq('status', 'completed').eq('payment_status', 'paid')
      .not('is_test', 'is', true).not('sos_replacement', 'is', true)
      .or('subscription_id.is.null,total_price.gt.0')
      .gte('end_date', localIso(since)).lt('end_date', localIso(new Date()))
    if (!done || done.length === 0) return
    const { data: kfs, error } = await supabase.from('invoices').select('booking_id')
      .eq('type', 'final').in('booking_id', done.map(b => b.id))
    if (error) return   // bez jistoty, že faktura chybí, se nic nevystavuje
    const have = new Set((kfs || []).map(k => k.booking_id))
    for (const b of done) {
      if (have.has(b.id)) continue
      try { await generateFinalInvoice(b.id) } catch (e) { console.error('[AutoKF]', b.id, e.message) }
    }
  } catch (e) { console.error('[AutoKF]', e) }
}
