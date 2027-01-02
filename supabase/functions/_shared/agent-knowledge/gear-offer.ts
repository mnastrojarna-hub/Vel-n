// ===== _shared/agent-knowledge/gear-offer.ts =====
// Nástroj `get_gear_rental_offer` — VÝPŮJČKA VÝBAVY BEZ MOTORKY (2026-10-23).
// Sdílí veřejný agent (ai-public-agent → PUBLIC_TOOLS) i appka (ai-moto-agent →
// PUBLIC_READ_TOOLS, tím i agent zpráv ve Velínu). Vše ŽIVĚ z DB (service role):
// app_settings.gear_rental (enabled/max_days/max_ahead_days/app_visible), aktivní
// gear_rental_prices (štítky z translations v jazyce zákazníka), pobočky (active +
// is_open, příznak brány), u pobočky + termínu zavření (branch_is_closed), s kusy
// kalkulace SERVERU (quote_gear_booking, 20261023b; bez ní záloha _gear_rental_quote
// = cena/den) a volné kusy (get_gear_rental_availability). Ceny se v TS NEpočítají
// (jediná výjimka: záloha, když nová RPC ještě není nasazená). Stupňovaný ceník (2027-01-02, 20270110b–e):
// první den plná cena, další dny levněji + doplňky (gear_extras); dokud sloupec price_next_day neexistuje,
// chová se nástroj jako dřív (Kč/den).

import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { AGENT_LANGS, normLang, siteUrl } from './site-url.ts'
import { markGateBranches } from './branch-gate.ts'
import { ssSizeOk } from './gear-rental.ts'
import { gearCodesCs } from './payment-facts.ts'
import { isTieredLine, publicLine, tierText } from '../gear-price.ts'
import { type GearExtraRow, loadGearExtraRows, offerExtra, stockedExtraKeys } from '../gear-extras.ts'

type Row = Record<string, unknown>
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ISO = /^\d{4}-\d{2}-\d{2}$/

export const GEAR_OFFER_TOOL = {
  name: 'get_gear_rental_offer',
  description: 'VÝPŮJČKA VÝBAVY BEZ MOTORKY (helma, bunda, kalhoty, rukavice, boty — kusy i komplety; na obslužné pobočce i doplňky jako nepromoky, páteřák, tankvak): živý ceník z Velína (`price_text` = cena prvního dne a každého dalšího dne; `price_summary` = stručná věta o kompletu), zda je služba zapnutá, max. délka a jak daleko dopředu, pobočky k vyzvednutí (typ, brána), velikosti (na samoobslužné pobočce jen `sizes_self_service`), `app_available` (true = lze objednat i v appce; false = zatím jen web; netvrď, kdy bude v appce) a `order_url` = odkaz na objednávku na webu v jazyce zákazníka. S `branch_id` + `start_date` + `end_date` ověří, že je pobočka otevřená, a s `items` vrátí PŘESNOU kalkulaci serveru (`quote`) a volné kusy (`stock`, je-li zapnutá kontrola skladu). Volej VŽDY na dotazy o půjčení výbavy/oblečení BEZ motorky. Výbava K rezervaci motorky je jiná věc → `get_extras_catalog` (`gear_pricing`).',
  input_schema: {
    type: 'object' as const,
    properties: {
      branch_id: { type: 'string', description: 'UUID pobočky (z `branches` tohoto toolu nebo z get_branches) — volitelné.' },
      start_date: { type: 'string', description: 'První den výpůjčky YYYY-MM-DD — volitelné.' },
      end_date: { type: 'string', description: 'Poslední den výpůjčky (včetně) YYYY-MM-DD — volitelné.' },
      items: {
        type: 'array',
        description: 'Kusy [{key, size}] — key z `items[].key`, size z jeho `sizes` (boty = číslo), každý druh jednou. Komplet se započítá sám, když je levnější. Doplňky [{key, qty}] — key z `extras[].key`, qty nejvýš `max_qty` (size jen když má `sizes`).',
        items: { type: 'object', properties: { key: { type: 'string' }, size: { type: 'string' }, qty: { type: 'integer', description: 'Jen doplňky: počet kusů.' } }, required: ['key'] },
      },
      voucher_code: { type: 'string', description: 'Dárkový poukaz (volitelné).' },
      codes: { type: 'array', items: { type: 'string' }, description: 'Slevové kódy a poukazy k ověření v kalkulaci (web; server vrátí, které uznal a které odmítl). Věrnostní sleva na výbavu neplatí.' },
      customer_language: { type: 'string', enum: [...AGENT_LANGS], description: 'Jazyk zákazníka — štítky kusů a odkaz.' },
    },
  },
}

const TIER_RULES = 'Cena = první den + další dny (nikdy ji nenásob dny sám — přesnou částku vrací `quote.total`). Ceny říkej slovy z `price_text`. Kusy bez bot nestojí nikdy víc než „Komplet bez bot“ za stejný počet dní; když řádek kalkulace nese `missing`, chybějící kus jde přidat BEZ příplatku — nabídni ho. Změna termínu nebo kusů = doplatí / vrátí se jen rozdíl celé ceny. '
const EXTRAS_NOTE = 'Doplňková výbava za kus (× počet kusů) — jen na obslužné pobočce (Mezná) a podle skutečného skladu; co je volné, zjistíš s `branch_id` + termínem. Jde půjčit i samostatně bez oblečení. K rezervaci MOTORKY je zdarma (kotoučový zámek je součástí motorky) a přidává se přímo v rezervaci motorky.'

/** Cenová pole položky ceníku: nový ceník první / další den, dřívější Kč/den. */
function priceFields(r: Row, tiered: boolean, L: string): Row {
  const f = Number(r.price_per_day)
  if (!tiered) return { price_per_day: f }
  const n = r.price_next_day == null ? f : Number(r.price_next_day)
  const l = r.price_long_day == null ? n : Number(r.price_long_day)
  return { price_first_day: f, price_next_day: n, price_from_8th_day: l, price_text: tierText(f, n, l, L) }
}

/** Kalkulace serveru bez zavádějícího průměru za den (jen u stupňovaných řádků). */
function cleanQuote(q: unknown): unknown {
  const d = q as Row
  if (!d || !Array.isArray(d.lines) || !(d.lines as Row[]).some(isTieredLine)) return q
  const { per_day: _avg, ...rest } = d
  return { ...rest, lines: (d.lines as Row[]).map(publicLine) }
}

/** Volné doplňky pobočky v termínu (get_gear_extras); null = RPC chybí / chyba → zůstane ceník. */
async function liveExtras(sb: SupabaseClient, bid: string, s: string, e: string, rows: GearExtraRow[], L: string): Promise<Row[] | null> {
  try {
    const { data, error } = await sb.rpc('get_gear_extras', { p_branch_id: bid, p_start: s, p_end: e })
    const list = (data as Row | null)?.items
    if (error || !Array.isArray(list)) return null
    return (list as Row[]).map((i) => ({
      ...offerExtra({ ...(rows.find((r) => r.key === i.key) || {}), ...i, sizes: [] } as GearExtraRow, L),
      sizes: i.sizes ?? [], max_qty: i.max_qty,
    }))
  } catch { return null }
}

function daysInclusive(a: string, b: string): number {
  return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000) + 1
}

function localized(r: Row, L: string): { label: string; description: string | null } {
  const t = ((r.translations as Record<string, Row> | null) || {})[L] || {}
  return {
    label: String((L !== 'cs' && t.label) || r.label || r.key),
    description: ((L !== 'cs' && t.description) || r.description || null) as string | null,
  }
}

/** Celé číslo z nastavení Velína s výchozí hodnotou a ořezem jako v SQL (prázdné / nečíselné = výchozí). */
function cfgInt(v: unknown, def: number, max: number): number {
  const n = v === null || v === undefined || v === '' ? NaN : Math.trunc(Number(v))
  return Number.isFinite(n) ? Math.min(Math.max(n, 1), max) : def
}

export async function getGearRentalOffer(sb: SupabaseClient, args: Row, lang = 'cs'): Promise<unknown> {
  const L = normLang(args.customer_language, normLang(lang))
  const [setRes, priceRes, brRes, extraRows] = await Promise.all([
    sb.from('app_settings').select('value').eq('key', 'gear_rental').maybeSingle(),
    sb.from('gear_rental_prices').select('*')
      .eq('is_active', true).order('sort_order', { ascending: true }).order('key'),
    sb.from('branches').select('*').order('name'),
    loadGearExtraRows(sb),
  ])
  const st = ((setRes.data as Row | null)?.value || {}) as Row
  if (st.enabled === false) {
    return { enabled: false, notice: 'Půjčení výbavy bez motorky je teď ve Velínu vypnuté — nenabízej ho; výbava jde jen k rezervaci motorky (get_extras_catalog → gear_pricing).' }
  }
  const prices = (priceRes.data || []) as Row[]
  if (priceRes.error || prices.length === 0) {
    return { enabled: true, error: 'price_list_unavailable', notice: 'Ceník výbavy se nepodařilo načíst — cenu NEUVÁDĚJ, pošli zákazníka na order_url (ceník je na stránce).', order_url: siteUrl(L, '/pujceni-obleceni') }
  }
  // Samoobslužná pobočka jen po zapnutí ve Velínu (gear_rental.self_service_enabled) — stejně jako server (20261023b).
  const ssOn = st.self_service_enabled === true
  const branches = ((brRes.data || []) as Row[])
    .filter((b) => b.active !== false && b.is_open !== false)
    .filter((b) => ssOn || b.type !== 'samoobslužná')
    .map((b) => ({
      id: b.id, name: b.name, city: b.city ?? null, address: b.address ?? null, type: b.type ?? null,
      self_service: b.type === 'samoobslužná',
      pickup: b.type === 'samoobslužná'
        ? 'samoobsluha 24/7: kód šatny (+ kód schránky s klíčem od brány, má-li pobočka bránu), velikosti a podpis protokolu na displeji'
        : 'výbavu předá a převezme obsluha osobně v čase z rezervace',
    } as Row))
  await markGateBranches(sb, branches)

  // Bez sloupce price_next_day (SQL nenasazené) = dřívější ceník za den.
  const tiered = prices.some((r) => r.price_next_day != null)
  const items = prices.filter((r) => r.kind === 'item').map((r) => {
    const sizes = (Array.isArray(r.sizes) ? r.sizes : []) as string[]
    return { key: r.key, ...localized(r, L), sizes, sizes_self_service: sizes.filter((s) => ssSizeOk(String(r.key), s)), ...priceFields(r, tiered, L) }
  })
  const sets = prices.filter((r) => r.kind === 'set').map((r) => ({ key: r.key, ...localized(r, L), includes: r.includes, ...priceFields(r, tiered, L) }))
  // jen doplňky, kterých má některá pobočka aspoň kus (sklad nejde přečíst → celý číselník)
  const stocked = extraRows.length ? await stockedExtraKeys(sb) : null
  const extras = extraRows.filter((r) => r.is_active !== false && (!stocked || stocked.has(r.key))).map((r) => offerExtra(r, L) as Row)

  const out: Row = {
    enabled: true,
    // Efektivní limity = zrcadlo SQL _gear_rental_quote (COALESCE 30 / 400, oříznuto 1–366 / 1–800)
    max_days: cfgInt(st.max_days, 30, 366),
    max_ahead_days: cfgInt(st.max_ahead_days, 400, 800),
    app_available: st.app_visible === true,
    self_service_available: ssOn,
    currency: 'CZK', price_unit: tiered
      ? 'Kč za kus: první den plná cena, každý další den (2.–7.) jen příplatek, od 8. dne ještě nižší; termín od–do včetně'
      : 'Kč za den (termín od–do včetně)',
    ...(tiered && sets.length ? { price_summary: sets.map((x) => `${x.label}: ${(x as Row).price_text}`).join('; ') } : {}),
    items, sets, branches,
    ...(extras.length ? { extras, extras_note: EXTRAS_NOTE } : {}),
    rules: (tiered ? TIER_RULES : '') + 'Komplet se účtuje automaticky, když je levnější než součet jeho kusů. Na samoobslužné pobočce jen velikosti ze `sizes_self_service`. Doklady: jen doklad totožnosti (18+), ŘP ne. Věrnostní sleva neplatí; dárkový poukaz ano; slevový kód jen když není omezený na motorky (ověř přes `codes`). ' + gearCodesCs()
      + (ssOn ? '' : ' Na samoobslužné pobočce se výbava bez motorky zatím NEPŮJČUJE (ve Velínu vypnuto) — v `branches` proto není; nenabízej ji tam.'),
  }

  const bid = typeof args.branch_id === 'string' && UUID.test(args.branch_id) ? args.branch_id : null
  const s = typeof args.start_date === 'string' && ISO.test(args.start_date) ? args.start_date : null
  const e = typeof args.end_date === 'string' && ISO.test(args.end_date) ? args.end_date : (s || null)
  const q = new URLSearchParams()
  if (bid) q.set('pobocka', bid)
  if (s) q.set('start', s)
  if (e && s) q.set('end', e)
  out.order_url = siteUrl(L, '/pujceni-obleceni' + (q.toString() ? `?${q}` : ''))

  if (bid && !branches.some((b) => b.id === bid)) out.branch_error = 'bad_branch'
  if (bid && s && e) {
    if (e < s) return { ...out, quote: { error: 'bad_dates' } }
    out.days = daysInclusive(s, e)
    const { data: closed } = await sb.rpc('branch_is_closed', { p_branch_id: bid, p_start: s, p_end: e })
    if (closed === true) out.branch_closed = true
    const rawItems = Array.isArray(args.items) ? (args.items as Row[]) : []
    const pItems = rawItems.filter((i) => i && typeof i.key === 'string').slice(0, 12)
      .map((i) => ({ key: String(i.key), size: i.size == null || i.size === '' ? null : String(i.size),
        ...(extraRows.some((x) => x.key === i.key) ? { qty: Math.max(1, Math.trunc(Number(i.qty)) || 1) } : {}) }))
    const [quote, stock, freeExtras] = await Promise.all([
      pItems.length ? serverQuote(sb, bid, s, e, pItems, args.voucher_code, Number(out.days), args.codes) : Promise.resolve(null),
      sb.rpc('get_gear_rental_availability', { p_branch_id: bid, p_start: s, p_end: e }).then((r) => (r.error ? null : r.data), () => null),
      extras.length ? liveExtras(sb, bid, s, e, extraRows, L) : Promise.resolve(null),
    ])
    if (quote) out.quote = cleanQuote(quote)
    // Volné doplňky pobočky v termínu (RPC; samoobsluha / prázdný sklad = žádné)
    if (freeExtras) {
      if (freeExtras.length) { out.extras = freeExtras; out.extras_live = true }
      else { delete out.extras; out.extras_note = 'Na této pobočce v tomto termínu není volná žádná doplňková výbava — nenabízej ji.' }
    }
    if (stock) out.stock = stock
  }
  return out
}

// Kalkulace serveru: quote_gear_booking (DB-A) — jinak záloha _gear_rental_quote (cena/den).
async function serverQuote(sb: SupabaseClient, bid: string, s: string, e: string, items: Row[], voucher: unknown, days: number, codesRaw?: unknown): Promise<unknown> {
  const v = typeof voucher === 'string' && voucher.trim() ? voucher.trim() : null
  const codes = (Array.isArray(codesRaw) ? codesRaw : []).filter((c) => typeof c === 'string' && c.trim()).map((c) => String(c).trim()).slice(0, 10)
  // Slevové kódy (web, 20261127a2 p_codes); starší server parametr nezná → kalkulace jako dosud (jen poukaz).
  if (codes.length) {
    const rc = await sb.rpc('quote_gear_booking', { p_branch_id: bid, p_start: s, p_end: e, p_items: items, p_voucher_code: v, p_codes: codes })
    if (!rc.error) return rc.data
  }
  const r = await sb.rpc('quote_gear_booking', { p_branch_id: bid, p_start: s, p_end: e, p_items: items, p_voucher_code: v })
  if (!r.error) return codes.length ? { ...(r.data as Row), codes_not_checked: true } : r.data
  const f = await sb.rpc('_gear_rental_quote', { p_items: items })
  if (f.error) return { error: 'quote_unavailable' }
  const d = (f.data || {}) as Row
  if (d.error) return d
  const perDay = Number(d.per_day || 0)
  if (((d.lines as Row[]) || []).some(isTieredLine)) return { error: 'quote_unavailable' } // stupňovanou cenu počítá jen server
  return { source: 'fallback', per_day: perDay, days, total: perDay * days, lines: d.lines, note: 'Orientační cena bez poukazu a bez kontroly skladu — přesnou částku ukáže objednávka na webu.' }
}
