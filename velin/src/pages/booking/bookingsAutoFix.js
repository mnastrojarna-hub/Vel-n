import { supabase } from '../../lib/supabase'
import { generateFinalInvoice } from '../../lib/invoiceUtils'

function localIso(d) {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

// Prevent concurrent runs (React StrictMode double-mounts useEffect in dev,
// and we don't want two parallel passes racing on invoice numbers / status updates).
const _running = { kf: null, cancel: null, activate: null, pendingPaid: null }
function _once(key, fn) {
  if (_running[key]) return _running[key]
  _running[key] = (async () => { try { return await fn() } finally { _running[key] = null } })()
  return _running[key]
}

export async function autoCancelStale() { return _once('cancel', _autoCancelStale) }
async function _autoCancelStale() {
  try {
    // Sjednocení plateb (SQL 20261219a/c): s nasazenou jednotnou lhůtou ruší nezaplacené rezervace VÝHRADNĚ
    // server (auto_cancel_expired_pending respektuje vyžádané okno appky i zvolený QR). Velín by je jinak
    // rušil dřív (appka po 10 min, web 4 h od vytvoření) — proto tu nic nedělá. Bez SQL dnešní chování.
    const caps = await supabase.rpc('get_payment_capabilities', { p_source: 'web' })
    if (!caps.error && caps.data && caps.data.hold) return
    const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString()
    const fourHoursAgo = new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString()

    // App bookings: cancel after 10 minutes
    const { data: staleApp } = await supabase
      .from('bookings').select('id')
      .eq('status', 'pending').eq('payment_status', 'unpaid')
      .eq('booking_source', 'app')
      .lt('created_at', tenMinAgo)
    if (staleApp && staleApp.length > 0) {
      await supabase.from('bookings')
        .update({ status: 'cancelled', cancellation_reason: 'Automaticky zrušeno — nezaplaceno do 10 minut' })
        .in('id', staleApp.map(b => b.id))
    }

    // Web bookings: cancel after 4 hours
    const { data: staleWeb } = await supabase
      .from('bookings').select('id')
      .eq('status', 'pending').eq('payment_status', 'unpaid')
      .eq('booking_source', 'web')
      .lt('created_at', fourHoursAgo)
    if (staleWeb && staleWeb.length > 0) {
      await supabase.from('bookings')
        .update({ status: 'cancelled', cancellation_reason: 'Automaticky zrušeno — nezaplaceno do 4 hodin' })
        .in('id', staleWeb.map(b => b.id))
    }
  } catch (e) { console.error('[AutoCancel]', e) }
}

export async function autoActivateReserved() { return _once('activate', _autoActivateReserved) }
async function _autoActivateReserved() {
  try {
    const today = localIso(new Date())
    const { data: ready } = await supabase.from('bookings')
      .select('id, user_id, motorcycles!moto_id(branch_id, branches!branch_id(type))')
      .eq('status', 'reserved').eq('payment_status', 'paid')
      .not('is_test', 'is', true) // testovací rezervace se nikdy neaktivují (parita se SQL cronem)
      // Výpůjčku JEN výbavy (bez motorky) Velín z prohlížeče nikdy neaktivuje — vydává se vždy na
      // pobočce (protokol / šatna). Bez motorky by tu typ pobočky vyšel prázdný a rezervace by se
      // překlopila na active (resp. dostala výzvu k ŘP). Motorka NULL u reserved = jen výbava
      // (smazání motorky s živou rezervací Velín blokuje) — filtr nezávisí na sloupci booking_kind.
      .not('moto_id', 'is', null)
      .lte('start_date', today)
    if (!ready || !ready.length) return

    for (const b of ready) {
      // Pobočkové rezervace aktivuje až SKUTEČNÉ převzetí motorky — na samoobslužné
      // pobočce zadání kódu do boxu, na obslužné předávací protokol (parita se SQL
      // cronem auto_activate_reserved_bookings i s triggery). Kdyby je překlopil
      // Velín z prohlížeče, zákazník by v den vyzvednutí přišel o bezplatný posun
      // termínu a rezervace by tvrdila „vyzvednuto", i kdyby motorka stála v kóji.
      const branchType = b.motorcycles?.branches?.type
      if (branchType === 'samoobslužná' || branchType === 'obslužná') continue

      // Kontrola dokladů — zákazník MUSÍ mít nahrané doklady před aktivací
      const { data: prof } = await supabase.from('profiles')
        .select('license_group, docs_verified_at, docs_verification_status')
        .eq('id', b.user_id).single()

      const docsOk = prof?.license_group?.length > 0 && (prof?.docs_verified_at || prof?.docs_verification_status === 'verified')

      if (docsOk) {
        // Doklady OK → aktivovat
        await supabase.from('bookings')
          .update({ status: 'active', picked_up_at: new Date().toISOString() })
          .eq('id', b.id)
        console.log('[AutoActivate] Booking activated:', b.id)
      } else {
        // Doklady CHYBÍ → zůstává reserved, odeslat výzvu
        console.warn('[AutoActivate] Booking', b.id, '— doklady chybí, odesílám výzvu')
        // Zalogovat do notification_log pro velín
        await supabase.from('notification_log').insert({
          user_id: b.user_id,
          booking_id: b.id,
          type: 'docs_missing_reminder',
          channel: 'system',
          message: 'Rezervace nemůže být aktivována — chybí doklady (řidičský průkaz). Nahrajte prosím doklady v aplikaci MotoGo24.',
        }).then(() => {}, () => {})   // builder nemá metodu catch → then(ok, err), best-effort
        // Trigger edge function pro WA/SMS/email (pokud existuje)
        supabase.functions.invoke('send-notification', {
          body: {
            user_id: b.user_id,
            booking_id: b.id,
            template: 'docs_missing_reminder',
            channels: ['sms', 'email', 'whatsapp', 'push'],
          },
        }).catch(() => {}) // fire and forget
      }
    }
  } catch (e) { console.error('[AutoActivate]', e) }
}

export async function autoFixPendingPaid() { return _once('pendingPaid', _autoFixPendingPaid) }
async function _autoFixPendingPaid() {
  try {
    const today = localIso(new Date())
    const { data: stuck } = await supabase.from('bookings').select('id, start_date, moto_id')
      .eq('status', 'pending').eq('payment_status', 'paid')
      .not('is_test', 'is', true) // testovací rezervace nechat na pokoji
    if (stuck && stuck.length > 0) {
      for (const b of stuck) {
        const startLocal = b.start_date ? b.start_date.slice(0, 10) : ''
        // výpůjčka jen výbavy (bez motorky) → jen reserved, aktivuje ji až předání na pobočce
        if (startLocal <= today && b.moto_id) {
          // confirmed_at i tady: na pobočce strážce trg_gate_obsluzna_activation přechod bez
          // protokolu srazí na 'reserved' (2026-09-28 i samoobsluha) — rezervace pak musí mít čas potvrzení.
          const now = new Date().toISOString()
          await supabase.from('bookings').update({ status: 'active', picked_up_at: now, confirmed_at: now }).eq('id', b.id)
        } else {
          await supabase.from('bookings').update({ status: 'reserved', confirmed_at: new Date().toISOString() }).eq('id', b.id)
        }
      }
      console.log('[AutoFixPendingPaid]', stuck.length, 'bookings fixed')
    }
  } catch (e) { console.error('[AutoFixPendingPaid]', e) }
}

export async function autoGenerateKF() { return _once('kf', _autoGenerateKF) }
async function _autoGenerateKF() {
  try {
    const today = localIso(new Date())
    const { data: expired } = await supabase.from('bookings').select('id, status, end_date')
      .in('status', ['active', 'reserved', 'completed']).eq('payment_status', 'paid')
      .not('is_test', 'is', true) // testovací rezervace nikdy negenerují KF
      .lt('end_date', today)
    if (!expired || expired.length === 0) return
    for (const b of expired) {
      const { data: kf } = await supabase.from('invoices').select('id')
        .eq('booking_id', b.id).eq('type', 'final').limit(1)
      if (kf && kf.length > 0) continue
      try { await generateFinalInvoice(b.id) } catch (e) { console.error('[AutoKF]', b.id, e.message) }
    }
  } catch (e) { console.error('[AutoKF]', e) }
}
