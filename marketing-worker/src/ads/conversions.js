// Hlášení zaplacených rezervací do Google Ads — z našeho serveru, s částkou (Data Manager API; starší
// nahrávání přes Google Ads API Google novým napojením od 6/2026 nepovoluje).
// Web uloží identifikátor kliku na reklamu jen se souhlasem návštěvníka a připojí ho k rezervaci
// (tabulka mkt_ad_clicks, RPC mkt_attach_click). Tady se po zaplacení pošle Googlu: klik, částka, čas a číslo
// rezervace — žádné jméno, e-mail ani telefon. Výchozí stav je VYPNUTO (mkt_settings.ads.conversions.enabled,
// mění jen majitel); bez SQL se nestane nic. Do protokolu běhu jen počty a obecný text chyby bez čísel.
import { sb, must, isMissingSql, http } from '../db.js'
import { hasGoogleAds } from '../env.js'
import * as google from './google.js'
import { googleAcc } from './sync.js'

export const ACTION_NAME = google.PAID_ACTION_NAME   // 'MotoGo24 – zaplacená rezervace (server)'
const API = 'https://datamanager.googleapis.com/v1'
const PAID = ['paid', 'partial_refund']           // stejné pojetí „zaplaceno“ jako denní čísla (mkt_day_summary)
const MAX_ATTEMPTS = 8, MAX_AGE_DAYS = 88, STUCK_DAYS = 3
export const GOOGLE_KINDS = ['gclid', 'gbraid', 'wbraid']   // Googlu jdou jen kliky z Googlu — klik z jiné sítě se mu nikdy neposílá
const clean = (t) => String(t || '').replace(/\d{5,}/g, '…').slice(0, 600)   // do protokolu nikdy čísla účtů ani projektů

/** Řádek (klik + rezervace) → událost pro Google; null = zatím není co hlásit (nezaplaceno, zkušební, nulová částka). */
export function toEvent(row) {
  const b = row.bookings || {}, value = Math.round(Number(b.total_price || 0) * 100) / 100
  if (!GOOGLE_KINDS.includes(row.click_kind)) return null
  if (!PAID.includes(String(b.payment_status)) || b.is_test === true || !(value > 0) || !b.created_at) return null
  return { adIdentifiers: { [row.click_kind]: row.click_id }, eventTimestamp: `${new Date(b.created_at).toISOString().slice(0, 19)}Z`,
    transactionId: row.booking_id, conversionValue: value, currency: 'CZK', eventSource: 'WEB',
    consent: { adUserData: 'CONSENT_GRANTED', adPersonalization: 'CONSENT_GRANTED' } }
}

/** Kam se nahrává: účet Google Ads + číslo konverzní akce (případně nadřazený účet, přes který se hlásíme). */
export function destination(acc, actionId) {
  const id = google.digits(acc.customer_id), login = google.digits(acc.login_customer_id)
  return { operatingAccount: { accountType: 'GOOGLE_ADS', accountId: id }, productDestinationId: String(actionId),
    ...(login && login !== id ? { loginAccount: { accountType: 'GOOGLE_ADS', accountId: login } } : {}) }
}

/** Odpověď na dotaz „jak dopadlo nahrání“ → přijato / zpracovává se / zkusit znovu / odmítnuto. */
export function verdict(data, sentAt, now = Date.now()) {
  const d = data?.requestStatusPerDestination?.[0] || {}, st = String(d.requestStatus || '')
  const reason = (d.errorInfo?.errorCounts || []).map((e) => String(e.reason || '').replace('PROCESSING_ERROR_REASON_', '')).filter(Boolean).join(', ').slice(0, 200)
  if (st === 'SUCCESS' || /DUPLICATE_TRANSACTION_ID/.test(reason)) return { state: 'accepted' }   // duplicita = Google ji už má
  if (st === 'PROCESSING' || !st) return now - new Date(sentAt).getTime() > STUCK_DAYS * 86400000 ? { state: 'retry', reason: 'bez odpovědi' } : { state: 'processing' }
  if (!reason || /TOO_RECENT|INTERNAL|UNKNOWN/.test(`${st} ${reason}`)) return { state: 'retry', reason: reason || st }
  return { state: 'rejected', reason }
}

async function dm(method, path, body) {
  const r = await http(`${API}/${path}`, { method, headers: { Authorization: `Bearer ${await google.accessToken(google.SCOPE_DATA)}`, 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}) }, 90000)
  if (!r.ok) {
    // podrobnosti chyby: které pole a proč (bez nich je odpověď jen „There was a problem with the request“)
    const why = (r.data?.error?.details || []).flatMap((d) => [...(d.fieldViolations || []).map((v) => `${v.field}: ${v.description}`), ...(d.reason ? [d.reason] : [])])
    throw new Error(`Google Data Manager: HTTP ${r.status} ${r.data?.error?.status || ''} ${r.data?.error?.message || r.text}${why.length ? ` [${why.slice(0, 6).join('; ')}]` : ''}`.slice(0, 600))
  }
  return r.data
}
const ingest = (acc, actionId, events, validateOnly = false) => dm('POST', 'events:ingest', { destinations: [destination(acc, actionId)], events, validateOnly })
const patch = async (id, values) => must(await sb.from('mkt_ad_clicks').update(values).eq('booking_id', id), 'stav hlášení')

export async function reportConversions(settings) {
  const ads = settings.ads || {}
  if (ads.conversions?.enabled !== true) return null
  if (!hasGoogleAds() || !google.digits(ads.google_ads?.customer_id)) return { error: 'chybí přístup ke Google Ads nebo číslo účtu' }
  const since = new Date(Date.now() - MAX_AGE_DAYS * 86400000).toISOString()
  const got = await sb.from('mkt_ad_clicks').select('booking_id, click_kind, click_id, status, attempts, request_id, sent_at, bookings(payment_status, total_price, created_at, is_test)')
    .in('status', ['waiting', 'sent']).in('click_kind', GOOGLE_KINDS).gte('clicked_at', since).order('created_at').limit(200)
  if (got.error) { if (isMissingSql(got.error)) return null; throw new Error(`kliky z reklam: ${got.error.message}`) }
  const acc = googleAcc(ads)
  // akce se zakládá hned po zapnutí, ne až s první rezervací — Google do čerstvě založené akce nahrát nedovolí
  const actionId = await google.findUploadAction(acc, ACTION_NAME) || await google.createUploadAction(acc, ACTION_NAME)
  const out = { accepted: 0, rejected: 0, sent: 0, waiting: 0 }

  for (const r of got.data.filter((x) => x.status === 'sent' && x.request_id)) {       // jak dopadlo dřívější nahrání
    const v = verdict(await dm('GET', `requestStatus:retrieve?requestId=${encodeURIComponent(r.request_id)}`), r.sent_at)
    if (v.state === 'accepted') { await patch(r.booking_id, { status: 'accepted', last_error: null }); out.accepted++ }
    else if (v.state === 'rejected') { await patch(r.booking_id, { status: 'rejected', last_error: v.reason }); out.rejected++ }
    else if (v.state === 'retry') await patch(r.booking_id, { status: 'waiting', request_id: null, attempts: Number(r.attempts || 0) + 1, last_error: v.reason })
  }
  for (const r of got.data.filter((x) => x.status === 'waiting')) {                    // nově zaplacené
    const event = toEvent(r)
    if (!event || Number(r.attempts || 0) >= MAX_ATTEMPTS) { out.waiting++; continue }
    try {   // po jedné: výsledek pak patří přesně této rezervaci
      const d = await ingest(acc, actionId, [event])
      await patch(r.booking_id, { status: 'sent', request_id: String(d.requestId || ''), sent_at: new Date().toISOString(), sent_value: event.conversionValue, last_error: null })
      out.sent++
    } catch (e) { await patch(r.booking_id, { attempts: Number(r.attempts || 0) + 1, last_error: clean(e.message) }); out.waiting++ }
  }
  return out
}

/** Zkouška nanečisto (nic nezakládá ani neposílá): dostane se pracovník k akci v Google Ads a k rozhraní pro nahrávání? */
export async function testConversions(settings) {
  const ads = settings.ads || {}, out = {}
  if (!hasGoogleAds() || !google.digits(ads.google_ads?.customer_id)) return { error: 'chybí přístup ke Google Ads nebo číslo účtu' }
  const acc = googleAcc(ads)
  let id = null
  try {
    id = await google.findUploadAction(acc, ACTION_NAME)
    if (!id) await google.createUploadAction(acc, ACTION_NAME, true)
    out.action = id ? 'existuje' : 'zatím není, zkouška založení prošla'
  } catch (e) { out.action_error = clean(e.message) }
  try {
    await ingest(acc, id || '1', [{ adIdentifiers: { gclid: 'Cj0KCQjwzkouska_nanecisto_0000000000000000000000' }, eventTimestamp: `${new Date(Date.now() - 3600000).toISOString().slice(0, 19)}Z`,
      transactionId: 'zkouska-nanecisto', conversionValue: 1, currency: 'CZK', eventSource: 'WEB' }], true)
    out.upload = 'zkouška prošla'
  } catch (e) { out.upload_error = clean(e.message) }
  console.log(`Hlášení rezervací Googlu — zkouška nanečisto: ${JSON.stringify(out)}`)
  return out
}
