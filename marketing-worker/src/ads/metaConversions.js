// Zaplacené rezervace z reklamy na Facebooku / Instagramu → Meta (Conversions API) přes server (edge mkt-admin,
// akce meta_conv — token Meta zná jen server). Jen kliky fbclid, které web uložil se souhlasem s marketingovými
// cookies. Posílá se klik, částka, čas, číslo rezervace a typ prohlížeče — žádné jméno, e-mail ani telefon.
// Výchozí vypnuto (mkt_settings.ads.meta_conversions.enabled, mění jen majitel ve Velínu → Marketing → Měření).
// Do protokolu běhu jen počty.
import { sb, must, isMissingSql } from '../db.js'
import { askServer, hide } from './metaAsk.js'

const PAID = ['paid', 'partial_refund']   // stejné pojetí „zaplaceno“ jako hlášení Googlu a denní čísla
const MAX_ATTEMPTS = 8, MAX_AGE_DAYS = 88, FRESH_S = 6 * 86400, OLD_S = 30 * 86400

/** Zaplacená, ostrá rezervace s částkou a klikem z Facebooku / Instagramu? */
const payable = (r) => r.click_kind === 'fbclid' && PAID.includes(String(r.bookings?.payment_status)) && r.bookings?.is_test !== true
  && Number(r.bookings?.total_price) > 0 && Boolean(r.bookings?.created_at)

/** Rezervace starší 30 dní se už neposílá — Facebook by ji reklamě nepřiřadil a čas by neseděl. */
export const tooOld = (r, now = Date.now()) => payable(r) && Date.parse(r.bookings.created_at) < now - OLD_S * 1000

/** Událost pro Meta, nebo null (nezaplaceno, zkušební, bez částky). Čas události smí být nejvýš 7 dní starý. */
export function toMetaEvent(r, now = Date.now()) {
  if (!payable(r)) return null
  const made = Math.floor(Date.parse(r.bookings.created_at) / 1000), nowS = Math.floor(now / 1000)
  return { booking_id: r.booking_id, fbclid: r.click_id, clicked_at: r.clicked_at, value: Math.round(Number(r.bookings.total_price) * 100) / 100, ua: String(r.client_ua || ''),
    event_time: Number.isFinite(made) && made > nowS - FRESH_S && made <= nowS ? made : nowS - 60 }
}

const patchRow = async (id, values) => must(await sb.from('mkt_ad_clicks').update(values).eq('booking_id', id), 'stav hlášení')
const askConv = (body) => askServer(body, fetch, 'meta_conv')

/** Odešle nově zaplacené rezervace. io = { rows(since) → řádky, patch(id, values) }. Vrací počty, nebo null (vypnuto). */
export async function reportMetaConversions(settings, ask = askConv, io = null, now = Date.now()) {
  if (settings.ads?.meta_conversions?.enabled !== true) return null
  let rows
  if (io) rows = await io.rows()
  else {
    const got = await sb.from('mkt_ad_clicks').select('booking_id, click_kind, click_id, clicked_at, client_ua, attempts, bookings(payment_status, total_price, created_at, is_test)')
      .eq('status', 'waiting').eq('click_kind', 'fbclid').gte('clicked_at', new Date(now - MAX_AGE_DAYS * 86400000).toISOString()).order('created_at').limit(200)
    if (got.error) { if (isMissingSql(got.error)) return null; throw new Error(`kliky z reklam: ${got.error.message}`) }
    rows = got.data
  }
  const patch = io?.patch || patchRow
  const out = { accepted: 0, rejected: 0, waiting: 0 }
  const ready = []
  for (const r of rows) {
    const event = toMetaEvent(r, now)
    if (!event || Number(r.attempts || 0) >= MAX_ATTEMPTS) out.waiting++
    else if (tooOld(r, now)) { await patch(r.booking_id, { status: 'rejected', last_error: 'rezervace starší 30 dní — Facebooku se už neposílá' }); out.rejected++ }
    else if (!event.ua) { await patch(r.booking_id, { status: 'rejected', last_error: 'chybí typ prohlížeče — Facebook by hlášení nepřijal' }); out.rejected++ }
    else ready.push([r, event])
  }
  if (!ready.length) return out
  const p = await ask({ part: 'pixel' })
  if (p.ok !== true || !p.pixel_id) return { ...out, waiting: out.waiting + ready.length, error: hide(p.error || 'měřicí kód webu se nenašel') }
  for (const [r, event] of ready) {   // po jedné: výsledek pak patří přesně této rezervaci
    try {
      const d = await ask({ part: 'send', pixel_id: p.pixel_id, event })
      if (d.ok === true) {
        await patch(r.booking_id, { status: 'accepted', request_id: String(d.trace || ''), sent_at: new Date(now).toISOString(), sent_value: event.value, last_error: null })
        out.accepted++
      } else {
        if (!d.off) await patch(r.booking_id, { attempts: Number(r.attempts || 0) + 1, last_error: hide(d.error || 'Facebook hlášení nepřijal') })
        out.waiting++
      }
    } catch (e) { await patch(r.booking_id, { attempts: Number(r.attempts || 0) + 1, last_error: hide(e.message) }); out.waiting++ }
  }
  return out
}
