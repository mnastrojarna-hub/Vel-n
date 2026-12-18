/**
 * MotoGo24 — Edge Function: Public AI Agent (booking widget backend)
 *
 * Anonymní AI asistent pro zákazníky na motogo24.cz. Volá Anthropic Claude
 * a má read-only přístup k motorkám/pobočkám/FAQ + akce (kalkulace ceny,
 * vytvoření rezervace přes RPC create_web_booking).
 *
 * Bez JWT (anonymní). Rate-limit per IP.
 *
 * Konfigurovatelný z Velínu přes app_settings.ai_public_agent_config:
 *   { persona_name, system_prompt, situations, mustDo, forbidden, tone, max_tokens, enabled,
 *     welcome_cs, welcome_en, welcome_de, … welcome_<lang> pro všech 8 jazyků (čte jen widget) }
 *
 * POST body:
 *   { messages: [{role, content}], lang?: 'cs'|'en'|'de'|'es'|'fr'|'nl'|'pl'|'uk' (UI jazyk webu = jen hint) }
 *
 * Jazyk zákazníka (2026-10-11, audit i18n): server ho odhadne z jeho zpráv (customer-language.ts,
 * hint = lang). Podle něj: odkazy (site-url.ts — .cz česky, .com + ?lang= ostatní), FAQ, jazyk
 * rezervace (set_booking_language, model ho předá v customer_language), záložní hlášky (8 jazyků).
 * Smluvní dokumenty VŽDY z českého (závazného) znění; překlad jen čerstvý (sha1 otisk).
 *
 * Response:
 *   { reply, tool_uses?: [...], booking_url?: string }
 */

import { motoNameMatches } from '../_shared/agent-knowledge/text-match.ts'
import { subscriberDeliveryAfterCreate, subscriptionPromptBlock } from '../_shared/subscription/public-info.ts'
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { readManual } from '../_shared/manual-reader.ts'
import { getBundledManualText } from '../_shared/manual-texts/index.ts'
import { type CompanyInfo, type FleetMoto, type BranchRow, motoDisplayName } from '../_shared/agent-knowledge/snapshots.ts'
import { loadKnowledgeBase } from '../_shared/agent-knowledge/knowledge-base.ts'
import { markGateBranches } from '../_shared/agent-knowledge/branch-gate.ts'
import { normLang, siteUrl } from '../_shared/agent-knowledge/site-url.ts'
import { customerLanguage } from '../_shared/agent-knowledge/customer-language.ts'
import { agentMsg } from '../_shared/agent-knowledge/agent-messages.ts'
import { getLegalDocument } from '../_shared/agent-knowledge/legal-docs.ts'
import { getBranchesTool } from '../_shared/agent-knowledge/branch-facts.ts'
import { GEAR_OFFER_TOOL, getGearRentalOffer } from '../_shared/agent-knowledge/gear-offer.ts'
import { annotateGearLookup, withGearFacts } from '../_shared/agent-knowledge/gear-booking.ts'
import { classifyAnthropicError } from '../_shared/anthropic-errors.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || ''
const SUPABASE_SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
const ANTHROPIC_API_KEY = Deno.env.get('ANTHROPIC_API_KEY') || ''
const ANTHROPIC_MODEL = 'claude-sonnet-4-6'
// Adaptivní myšlení (Sonnet 4.6) — model si sám určí, kdy a kolik přemýšlet. Zapnuto kvůli
// kvalitě odpovědí (lepší dodržování pravidel promptu, volání toolů před odpovědí, žádné
// protiřečení). Interleaved thinking se zapne automaticky, beta hlavička není potřeba.
const ANTHROPIC_THINKING = { type: 'adaptive' } as const

// Pokyn k práci s návodem — model má návod přečíst KOMPLETNĚ a odpovědět z něj.
// Když přesnou odpověď nenajde, NEODbývá to vyhýbavou „návod to nepopisuje", ale
// odvodí ji z příbuzné části a/nebo se zákazníka doptá a potvrdí.
const MANUAL_INSTRUCTION =
  'Toto je text návodu k TÉTO konkrétní motorce — přečti si ho CELÝ a pozorně. ' +
  'Odpověď hledej v celém návodu, ne jen podle přesných slov dotazu: kontrolky, ' +
  'symboly a funkce bývají popsané i jinými výrazy (např. „červený klíč" = ' +
  'imobilizér / bezpečnostní systém; „vykřičník v trojúhelníku" = obecná porucha). ' +
  'Když přesný pojem v návodu doslova není, odvoď odpověď z odpovídající části ' +
  '(kontrolky na palubní desce, symboly, startování, imobilizér). Pokud si ani po ' +
  'přečtení celého návodu nejsi jistý, CO PŘESNĚ zákazník vidí, NEODbývej to ' +
  'vyhýbavou odpovědí typu „návod to přímo nepopisuje" — polož mu 1–2 konkrétní ' +
  'upřesňující otázky; zda smíš požádat o fotku palubní desky, určuje sekce ' +
  'FOTKY OD ZÁKAZNÍKA. Když návod velí „okamžitě zastavte / vyhledejte servis", ' +
  'NEpřenášej to na zákazníka doslova — přelož to podle pravidla KALIBRACE ' +
  'ZÁVAŽNOSTI (uklidnit, jednoduché řešení, nahlásit na kontakt firmy = zákazník ' +
  'je krytý; zastavení jen u skutečně kritických příznaků). Vymyšlené technické ' +
  'údaje jsou zakázané; pokud informace v návodu opravdu není, řekni to jasně ' +
  'až PO doptání a nabídni kontakt na MotoGo24.'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const sb = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY)

// ============================================================================
// Rate limit
// ============================================================================
const rateBuckets = new Map<string, { count: number; resetAt: number }>()
function rateLimit(key: string, limit = 20, windowMs = 60_000): boolean {
  const now = Date.now()
  const b = rateBuckets.get(key)
  if (!b || b.resetAt < now) { rateBuckets.set(key, { count: 1, resetAt: now + windowMs }); return true }
  if (b.count >= limit) return false
  b.count++; return true
}

async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('')
}

async function logTraffic(toolName: string | null, statusCode: number, latencyMs: number, outcome: string, ip: string, ua: string, bookingId?: string) {
  try {
    const ipHash = await sha256Hex(ip + '|motogo24')
    await sb.from('ai_traffic_log').insert({
      source: 'widget',
      bot_name: 'motogo24-widget',
      user_agent: ua.slice(0, 500),
      path: toolName ? `widget://${toolName}` : 'widget://chat',
      endpoint: toolName,
      method: 'POST',
      ip_hash: ipHash,
      status_code: statusCode,
      latency_ms: latencyMs,
      outcome,
      booking_id: bookingId || null,
    })
  } catch { /* silent */ }
}

// Uloží celou konverzaci do `ai_public_conversations` pro pozdější analýzu ve Velínu
// (Analýza → AI konverzace). Jeden řádek per session_id (upsert), aktualizuje se messages,
// last_activity_at, message_count, outcome a případné booking_id po vytvoření rezervace.
async function persistConversation(
  sessionId: string,
  messages: Array<{ role: string; content: string }>,
  lang: string,
  pageCtx: PageContext | null | undefined,
  ip: string,
  ua: string,
  outcome: string,
  bookingId?: string,
) {
  if (!sessionId) return
  try {
    const ipHash = await sha256Hex(ip + '|motogo24')
    const cleanMessages = messages
      .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
      .map((m) => ({ role: m.role, content: String(m.content).slice(0, 8000) }))
    const row: Record<string, unknown> = {
      session_id: sessionId,
      lang: (lang || '').slice(0, 5) || null,
      page_context: pageCtx || null,
      messages: cleanMessages,
      message_count: cleanMessages.length,
      ip_hash: ipHash,
      user_agent: ua.slice(0, 500),
      outcome,
      last_activity_at: new Date().toISOString(),
    }
    if (bookingId) row.booking_id = bookingId
    await sb.from('ai_public_conversations')
      .upsert(row, { onConflict: 'session_id' })
  } catch { /* silent — konverzace se neztratí, jen ji nepoužijeme k analýze */ }
}

// ============================================================================
// Velín config loader
// ============================================================================
import type { WebAgentConfig, PageContext } from './prompt.ts'
import { buildWebSystemBlocks } from './system-blocks.ts'
import { PUBLIC_TOOLS } from './tools-defs.ts'
import { bookingRefusal, buildDiscounts, DELIVERY_NOT_IN_CHAT, normalizeExtras, pickupLeadError } from './booking-guard.ts'
import { execLiveTool } from '../_shared/agent-knowledge/live-tools-exec.ts'
import type { BookingAccess } from '../_shared/agent-knowledge/live-tools.ts'
import { loadChannelFlags, WEB_CHANNEL } from '../_shared/agent-knowledge/channel.ts'


async function loadConfig(): Promise<{ cfg: WebAgentConfig; company: CompanyInfo; fleet: FleetMoto[]; branches: BranchRow[] }> {
  // Načti všechny relevantní app_settings klíče + KOMPLETNÍ flotilu paralelně.
  // company_info je zdroj pravdy o adrese / telefonu / emailu firmy (žádné hardcoded fakty).
  // Flotilu injektujeme do system promptu, aby model NIKDY nemohl halucinovat motorku,
  // kterou nemáme, ani tvrdit "nemáme" o motorce, kterou ve skutečnosti máme.
  // Kromě aktivních strojů se načítají i maintenance/unavailable (v servisu / dočasně mimo
  // nabídku) — jsou pořád součástí flotily a agent je NESMÍ popírat. Reálný incident: tool
  // správně řekl „choppery máme, jsou v servisu", ale snapshot je neobsahoval a pravidlo
  // „co v seznamu není, neexistuje" agenta dotlačilo k falešné omluvě, že je nemáme.
  // `retired` (vyřazené/prodané) se neinjektují — ty už flotila opravdu nemá.
  // Pobočky se injektují také — reálný incident 2026-08-03: prompt tvrdil paušálně
  // „výdej je samoobslužný a nonstop", ale Mezná je v DB type='obslužná' (předává obsluha).
  // Režim výdeje/vrácení proto NIKDY nesmí být v promptu natvrdo — bere se z tohoto snapshotu.
  try {
    const [cfgRes, ciRes, fleetRes, brRes] = await Promise.all([
      sb.from('app_settings').select('value').eq('key', 'ai_public_agent_config').maybeSingle(),
      sb.from('app_settings').select('value').eq('key', 'company_info').maybeSingle(),
      sb.from('motorcycles')
        // branches!branch_id (2026-09-20): bez pobočky u KONKRÉTNÍHO stroje nešlo splnit
        // pravidlo „režim výdeje urči podle typu té pobočky" — agent při více pobočkách hádal.
        .select('id, brand, model, category, license_required, status, power_kw, engine_cc, weight_kg, price_mon, price_tue, price_wed, price_thu, price_fri, price_sat, price_sun, branch_id, branches!branch_id(name, type, is_open)')
        .in('status', ['active', 'maintenance', 'unavailable'])
        .order('brand', { ascending: true })
        .order('model', { ascending: true }),
      // select('*') SCHVÁLNĚ — výčet sloupců se zip/opening_hours (v DB `branches`
      // neexistují) shodil celý select (PostgREST 42703) → snapshot tvrdil „žádná
      // pobočka v DB" a get_branches (stejná chyba) to nezachránil. Reálný incident
      // 2026-08-05: agent zákazníkovi tvrdil, že seznam poboček je prázdný.
      sb.from('branches').select('*').order('name'),
    ])
    // Vjezdová brána (Velké Němčice): příznak has_gate do snapshotu — RPC branch_has_gate, NIKDY kód.
    const brRows = await markGateBranches(sb, ((brRes.data || []) as Array<Record<string, unknown>>)
      // Trvale zavřená pobočka (is_open=false) se zákazníkovi NENABÍZÍ — nelze
      // na ni nic zarezervovat v žádném termínu (DB `branch_is_closed`).
      .filter((b) => b.active !== false && b.is_open !== false))
    return {
      cfg: (cfgRes.data?.value as WebAgentConfig) || {},
      company: (ciRes.data?.value as CompanyInfo) || {},
      // Kus na TRVALE zavřené pobočce (is_open=false) agent nenabízí — pobočka
      // se zákazníkovi nezobrazuje a rezervovat tam nelze nic (DB `branch_is_closed`).
      fleet: (((fleetRes.data || []) as Array<Record<string, unknown>>)
        .filter((m) => (m.branches as Record<string, unknown> | null)?.is_open !== false) as unknown as FleetMoto[]),
      branches: brRows as unknown as BranchRow[],
    }
  } catch {
    return { cfg: {}, company: {}, fleet: [], branches: [] }
  }
}



// ============================================================================
// Tools
// ============================================================================


// Normalizuje „číslo rezervace" od zákazníka na plné UUID. Zákazník v potvrzovacím
// mailu (i v jeho předmětu) vidí KRÁTKOU referenci `#XXXXXXXX` = POSLEDNÍCH 8 znaků UUID
// (booking_number = id.slice(-8).toUpperCase()), NE první blok. Plné UUID je jen v odkazu
// „Upravit rezervaci" (?id=…). Přijmeme proto obojí: plné UUID (i bez pomlček / z celého
// odkazu) bereme rovnou; 8znakovou hex referenci přeložíme přes RPC resolve_booking_ref.
// 2026-10-11 bezpečnost: z výsledků toolů odstraní plná UUID rezervací a uživatelů
// (booking_id → booking_number „#XXXXXXXX“, user_id pryč).
const UUID_FULL = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
function redactBookingIds(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(redactBookingIds)
  if (!v || typeof v !== 'object') return v
  const out: Record<string, unknown> = {}
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
    if (k === 'user_id' || k === 'customer_id') continue
    if (k === 'booking_id' && typeof val === 'string' && UUID_FULL.test(val)) {
      if (!('booking_number' in (v as Record<string, unknown>))) out.booking_number = '#' + val.slice(-8).toUpperCase()
      continue
    }
    out[k] = typeof val === 'string' && /resume=[0-9a-f-]{36}/i.test(val)
      ? val.replace(/resume=[0-9a-f-]{36}/gi, 'resume=…') : redactBookingIds(val)
  }
  return out
}

async function resolveBookingRef(raw: unknown): Promise<{ id?: string; error?: string }> {
  const s = String(raw ?? '').trim()
  if (!s) return { error: 'missing_inputs' }
  // plné UUID kdekoli ve vstupu (klidně celý ?id=… odkaz) → ber rovnou, bez DB
  const m = s.match(/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/)
  if (m) return { id: m[0].toLowerCase() }
  const { data, error } = await sb.rpc('resolve_booking_ref', { p_ref: s })
  if (error) return { error: error.message }
  const d = (data || {}) as { success?: boolean; booking_id?: string; error?: string }
  if (d.success && d.booking_id) return { id: d.booking_id }
  return { error: d.error || 'not_found' }
}

// Ověření rezervace pro živé nástroje (storno, stav platby): jen číslem = stav bez částek (jako
// find_my_booking LIGHT); s kontaktem + posledními 4 znaky hesla = plné (částky, variabilní symbol).
async function webBookingAccess(args: Record<string, unknown>): Promise<BookingAccess> {
  const ref = await resolveBookingRef(args.booking_id)
  if (ref.error || !ref.id) return { error: ref.error || 'not_found' }
  const contact = String(args.contact ?? '').trim(), pw = String(args.password_last4 ?? '').trim()
  if (contact && pw) {
    const { data, error } = await sb.rpc('find_booking_for_modification', { p_booking_id: ref.id, p_contact: contact, p_password_last4: pw })
    return !error && (data as Record<string, unknown> | null)?.success === true ? { id: ref.id, full: true } : { error: 'verification_failed' }
  }
  // Jen existence rezervace (i nezaplacené — find_booking_light zná jen zaplacené); výsledek bez PII a bez částek,
  // stejná úroveň jako get_booking_readiness / get_booking_emails podle čísla rezervace.
  const { data, error } = await sb.from('bookings').select('id').eq('id', ref.id).maybeSingle()
  return !error && data ? { id: ref.id, full: false } : { error: 'not_found' }
}

// Chyby úpravy rezervace, které chat sám nevyřeší → přesná rada zákazníkovi
// (2026-10-01: přistavení/odvoz se nacení jen s trasou z mapy, čas vyzvednutí
// chat nemění — obojí web /upravit-rezervaci nebo appka → Upravit rezervaci).
const EDIT_ERROR_HINTS: Record<string, string> = {
  location_requires_route: 'Přistavení / odvoz (přidání nebo jiná adresa) se nacení jen podle trasy vybrané na mapě — v chatu to nejde. Pošli zákazníka do aplikace MotoGo24 (Rezervace → Upravit rezervaci) nebo na web Upravit rezervaci (odkaz v jeho jazyce ze sekce ODKAZY NA WEB); tam místo zvolí a případný rozdíl doplatí.',
  active_pickup_locked: 'Motorka už byla vyzvednuta — místo vyzvednutí už nelze změnit. Změnit jde jen konec a místo vrácení (web nebo appka → Upravit rezervaci).',
  active_pickup_time_locked: 'Motorka už byla vyzvednuta — čas vyzvednutí už nelze změnit.',
  // Výpůjčka jen výbavy (2026-10-23, 20261023e): motorku k ní nelze přidat; termín hlídá sklad + otevření pobočky.
  gear_no_moto: 'Rezervace je výpůjčka JEN VÝBAVY — motorku k ní přidat ani vyměnit nejde. Motorku si zákazník zarezervuje zvlášť; u výpůjčky výbavy jde v chatu měnit jen termín.',
  out_of_stock: 'V novém termínu nejsou volné kusy výbavy v požadované velikosti — nabídni jiný termín nebo velikost (dostupnost přes get_gear_rental_offer), změnu velikostí udělá zákazník v Upravit rezervaci.',
  branch_closed: 'Pobočka má v novém termínu zavřeno — nabídni jiný termín.',
  gear_no_delivery: 'Výpůjčka výbavy se vyzvedává i vrací jen na pobočce — přistavení ani odvoz u ní nejsou.',
  too_long: 'Nový termín výpůjčky výbavy je delší, než Velín povoluje (max. délku vrátí get_gear_rental_offer) — nabídni kratší.',
}
function withEditHint(data: unknown): unknown {
  const e = (data as Record<string, unknown> | null)?.error
  return typeof e === 'string' && EDIT_ERROR_HINTS[e]
    ? { ...(data as Record<string, unknown>), customer_hint: EDIT_ERROR_HINTS[e] }
    : data
}

// `lang` = jazyk ZÁKAZNÍKA (customerLanguage) — odkazy, FAQ, jazyk rezervace.
async function execPublicTool(name: string, args: Record<string, unknown>, lang: string = 'cs'): Promise<unknown> {
  // Živé nástroje sdílené s aplikací (get_knowledge, předplatné, platby, storno, kalendář poboček).
  const live = await execLiveTool(name, args, { sb, ch: WEB_CHANNEL, lang: normLang(args.customer_language, normLang(lang)), resolveBooking: webBookingAccess })
  if (live !== undefined) return live
  switch (name) {
    case 'search_motorcycles': {
      let q = sb.from('motorcycles').select('id, model, brand, year, category, engine_cc, engine_type, power_kw, power_hp, torque_nm, weight_kg, seat_height_mm, top_speed_kmh, fuel_tank_l, fuel_consumption_l100km, fuel_type, transmission, drivetrain, brake_type, has_abs, has_asc, seats_count, license_required, color, price_mon, price_tue, price_wed, price_thu, price_fri, price_sat, price_sun, ideal_usage, description, features, suitable_for, min_rental_days, max_rental_days, image_url, manual_url, manual_external_url, branch_id, branches!branch_id(name, address, city, type, phone, is_open)')
        .eq('status', 'active').order('model')
      if (args.category) q = q.ilike('category', `%${args.category}%`)
      // ŘP je hierarchické: kdo má vyšší skupinu, smí legálně řídit i nižší
      // (AM < A1 < A2 < A). Zákazníkovi s „A" proto nabídneme i A2/A1/AM stroje
      // (často vhodnější — např. návrat do sedla), ne jen přesně „A". N ponecháme
      // přesně. „B" (autořidičák): vlastní B/AM stroje + A1 s AUTOMATICKOU převodovkou
      // (typicky skútr 125) — ty v ČR držitel B řídit smí (viz pravidla ŘP v promptu);
      // manuální A1 se pro B odfiltruje níže v JS. Výkonový strop řeší kw_max výše.
      const RIDEABLE: Record<string, string[]> = {
        A: ['A', 'A2', 'A1', 'AM'],
        A2: ['A2', 'A1', 'AM'],
        A1: ['A1', 'AM'],
        AM: ['AM'],
        B: ['B', 'AM', 'A1'],
      }
      const licGroup = args.license_group ? String(args.license_group) : ''
      const licAllowed = licGroup ? (RIDEABLE[licGroup] || [licGroup]) : null
      if (licAllowed) q = q.in('license_required', licAllowed)
      if (args.kw_min) q = q.gte('power_kw', Number(args.kw_min))
      if (args.kw_max) q = q.lte('power_kw', Number(args.kw_max))
      const { data } = await q
      // značka a model bez ohledu na diakritiku / mezery („Tenere“ najde „Ténéré 700“)
      let result = (data || []).filter((m: Record<string, unknown>) => motoNameMatches(m, args.brand, args.model_query))
      // Kus na TRVALE zavřené pobočce (is_open=false) se nenabízí — pobočku
      // zákazník nevidí a rezervovat tam nelze nic (DB `branch_is_closed`).
      result = result.filter((m: Record<string, unknown>) =>
        (m.branches as Record<string, unknown> | null)?.is_open !== false)
      // Skupina B: z přibraných A1 strojů nech jen ty s automatickou převodovkou (skútry) —
      // jen ty smí držitel B v ČR řídit. Manuální A1 pro B nenabízíme.
      const isAutomatic = (m: Record<string, unknown>) =>
        /scoot/i.test(String(m.category || '')) || /automat|cvt|bezstup/i.test(`${m.transmission || ''} ${m.engine_type || ''}`)
      if (licGroup === 'B') {
        result = result.filter((m: Record<string, unknown>) => m.license_required !== 'A1' || isAutomatic(m))
      }
      if (args.price_max) {
        const maxP = Number(args.price_max)
        result = result.filter((m: Record<string, unknown>) => {
          const ps = ['price_mon','price_tue','price_wed','price_thu','price_fri','price_sat','price_sun']
            .map((k) => Number((m as Record<string, unknown>)[k] || 0)).filter((p) => p > 0)
          return ps.length > 0 && Math.min(...ps) <= maxP
        })
      }

      // Filtr dostupnosti — buď konkrétní den (available_on) nebo rozsah (available_from/to)
      const availFrom = args.available_on ? String(args.available_on) : (args.available_from ? String(args.available_from) : null)
      const availTo = args.available_on ? String(args.available_on) : (args.available_to ? String(args.available_to) : null)
      // Jména strojů, které filtrům vyhověly, ale v termínu jsou OBSAZENÉ — agent pak umí říct
      // „máme, ale v tom termínu je obsazený" místo nepravdivého „nemáme". Kolize se SERVISNÍM
      // blokem se hlásí zvlášť VČETNĚ datumů from–to: plánovaný servis blokuje jen svůj rozsah
      // a agent nesmí tvrdit „je v servisu", když tam stroj v požadovaný den reálně není.
      let bookedInWindow: string[] = []
      const serviceInWindow: Array<{ name: string; service_from: string; service_to: string }> = []
      if (availFrom && availTo) {
        const checks = await Promise.all(result.map(async (m: Record<string, unknown>) => {
          const { data: booked } = await sb.rpc('get_moto_booked_dates', { p_moto_id: m.id })
          const ranges = (booked || []) as Array<{ start_date: string; end_date: string; status?: string }>
          const conflicts = ranges.filter((r) => !(availTo < r.start_date || availFrom > r.end_date))
          return { moto: m, conflicts }
        }))
        for (const c of checks) {
          if (c.conflicts.length === 0) continue
          const name = motoDisplayName((c.moto as Record<string, unknown>).brand as string | null, (c.moto as Record<string, unknown>).model as string | null)
          const svc = c.conflicts.find((r) => r.status === 'service')
          if (svc && c.conflicts.every((r) => r.status === 'service')) {
            serviceInWindow.push({ name, service_from: svc.start_date, service_to: svc.end_date })
          } else {
            bookedInWindow.push(name)
          }
        }
        result = checks.filter((c) => c.conflicts.length === 0).map((c) => c.moto as Record<string, unknown>)
      }

      // Nic nevyhovělo, ale hledala se konkrétní kategorie/značka/model → zjisti, jestli takový
      // stroj ve flotile EXISTUJE, jen právě není v nabídce (status maintenance/unavailable). Agent
      // pak řekne „máme, ale momentálně je v servisu" místo nepravdivého „nemáme vůbec".
      // POZOR: `retired` sem NESMÍ — vyřazený stroj už ve flotile NENÍ (prodaný/odepsaný); hlásit ho
      // jako „v servisu" je dezinformace (reálný incident: agent sliboval choppery, které firma nemá).
      let outOfService: Array<Record<string, unknown>> = []
      if (result.length === 0 && bookedInWindow.length === 0 && serviceInWindow.length === 0 && (args.category || args.brand || args.model_query)) {
        let q2 = sb.from('motorcycles').select('brand, model, status, category, license_required').in('status', ['maintenance', 'unavailable'])
        if (args.category) q2 = q2.ilike('category', `%${args.category}%`)
        if (licAllowed) q2 = q2.in('license_required', licAllowed)
        const { data: d2 } = await q2
        outOfService = ((d2 || []) as Array<Record<string, unknown>>)
          .filter((m) => motoNameMatches(m, args.brand, args.model_query))
          .filter((m) => licGroup !== 'B' || m.license_required !== 'A1' || isAutomatic(m))
          .map((m) => ({
            name: motoDisplayName(m.brand as string | null, m.model as string | null),
            status: m.status,
            status_note: m.status === 'maintenance' ? 'právě v servisu (aktuální stav)' : 'dočasně mimo nabídku',
            category: m.category, license: m.license_required,
          }))
      }

      const minPriceFor = (m: Record<string, unknown>): number => {
        const ps = ['price_mon','price_tue','price_wed','price_thu','price_fri','price_sat','price_sun']
          .map((k) => Number((m as Record<string, unknown>)[k] || 0)).filter((p) => p > 0)
        return ps.length > 0 ? Math.min(...ps) : 0
      }

      const dayKeys = ['sun','mon','tue','wed','thu','fri','sat']
      const dayLabels = ['neděle','pondělí','úterý','středa','čtvrtek','pátek','sobota']
      // Když je dotaz vázaný na termín (konkrétní den nebo rozsah), spočítáme PŘESNOU cenu pro ten termín
      // — agent NESMÍ použít „od X Kč/den" když má zákazník v dotazu konkrétní datum.
      const priceForRange = (m: Record<string, unknown>, fromIso: string, toIso: string): { total: number; days: Array<{ date: string; weekday: string; price_kc: number }>; missing_days: string[] } => {
        const start = new Date(fromIso), end = new Date(toIso)
        const days: Array<{ date: string; weekday: string; price_kc: number }> = []
        const missing: string[] = []
        let total = 0
        if (isNaN(start.getTime()) || isNaN(end.getTime()) || end < start) return { total: 0, days, missing_days: [fromIso] }
        const d = new Date(start)
        while (d <= end) {
          const dn = dayKeys[d.getDay()]
          const raw = (m as Record<string, unknown>)['price_' + dn]
          const price = raw == null ? null : Number(raw)
          const iso = d.toISOString().slice(0, 10)
          if (price == null || !isFinite(price) || price <= 0) {
            missing.push(iso)
          } else {
            total += price
            days.push({ date: iso, weekday: dayLabels[d.getDay()], price_kc: price })
          }
          d.setDate(d.getDate() + 1)
        }
        return { total, days, missing_days: missing }
      }

      return {
        count: result.length,
        availability_window: availFrom ? { from: availFrom, to: availTo } : null,
        // Stroje vyhovující filtrům, ale OBSAZENÉ v požadovaném termínu (jen když nic volného nezbylo).
        booked_in_window: (result.length === 0 && bookedInWindow.length > 0) ? bookedInWindow : undefined,
        // Stroje blokované v POŽADOVANÉM termínu plánovaným servisem — s datumy from–to.
        service_in_window: (result.length === 0 && serviceInWindow.length > 0) ? serviceInWindow : undefined,
        // Stroje, které ve flotile existují, ale nejsou právě v nabídce (servis/mimo provoz).
        out_of_service_matches: outOfService.length > 0 ? outOfService : undefined,
        notice: result.length === 0
          ? (bookedInWindow.length > 0
            ? 'Stroje v `booked_in_window` MÁME a filtrům vyhovují, ale v požadovaném termínu jsou OBSAZENÉ. Řekni to zákazníkovi přesně takto a nabídni jiný termín (get_availability ukáže obsazené rozsahy). NIKDY netvrď, že takový stroj nemáme.'
            : (serviceInWindow.length > 0
              ? 'Stroje v `service_in_window` MÁME, ale v POŽADOVANÉM termínu mají plánovaný servis (rozsah `service_from`–`service_to`). Řekni to zákazníkovi S TĚMITO DATUMY („v termínu od–do má plánovaný servis") a nabídni termín mimo tento rozsah nebo alternativu. Mimo uvedený rozsah je stroj normálně dostupný — NIKDY netvrď, že „je v servisu" teď, když servis teprve proběhne v budoucnu.'
              : (outOfService.length > 0
                ? 'Stroje v `out_of_service_matches` ve flotile EXISTUJÍ, ale právě NEJSOU v nabídce — použij přesně důvod ze `status_note` každého stroje („právě v servisu" vs. „dočasně mimo nabídku") a nabídni alternativu nebo pozdější termín. NIKDY netvrď, že takový stroj vůbec nemáme. Stroje mimo tento seznam a mimo aktivní flotilu NEEXISTUJÍ — žádné jiné modely si nedomýšlej.'
                : undefined)))
          : undefined,
        motorcycles: result.slice(0, 20).map((m: Record<string, unknown>) => {
          const base: Record<string, unknown> = {
            id: m.id,
            name: motoDisplayName(m.brand as string | null, m.model as string | null),
            brand: m.brand,
            model: m.model,
            year: m.year,
            category: m.category,
            // Motor + výkon
            engine_cc: m.engine_cc,
            engine_type: m.engine_type,
            power_kw: m.power_kw,
            power_hp: m.power_hp,
            torque_nm: m.torque_nm,
            // Geometrie / hmotnost
            weight_kg: m.weight_kg,
            seat_height_mm: m.seat_height_mm,
            // Provoz
            top_speed_kmh: m.top_speed_kmh,
            fuel_tank_l: m.fuel_tank_l,
            fuel_consumption_l100km: m.fuel_consumption_l100km,
            fuel_type: m.fuel_type,
            transmission: m.transmission,
            drivetrain: m.drivetrain,
            brake_type: m.brake_type,
            has_abs: m.has_abs,
            has_asc: m.has_asc,
            seats_count: m.seats_count,
            // Pronájem
            license: m.license_required,
            color: m.color,
            min_rental_days: m.min_rental_days,
            max_rental_days: m.max_rental_days,
            min_price_kc: minPriceFor(m),
            // Návod k motorce existuje? (PDF má přednost před externím odkazem.) Když true, pro
            // technické super-detaily nad rámec těchto specs zavolej `get_motorcycle_manual` s moto_id.
            has_manual: !!(String(m.manual_url || '').trim() || String(m.manual_external_url || '').trim()),
            // Popisy (pokud zákazník chce „k čemu se hodí")
            ideal_usage: m.ideal_usage,
            description: typeof m.description === 'string' ? String(m.description).slice(0, 500) : null,
            features: m.features,
            suitable_for: typeof m.suitable_for === 'string' ? String(m.suitable_for).slice(0, 500) : null,
            image_url: m.image_url,
            url: siteUrl(lang, `/katalog/${m.id}`),
          }
          if (licGroup === 'B' && m.license_required === 'A1') {
            base.license_note = 'Stroj skupiny A1 s automatickou převodovkou — v ČR ho smí řídit i držitel ŘP B (dle zákonných podmínek délky držení ŘP). Zákazníkovi to výslovně řekni a podmínky ať si ověří dle svého ŘP.'
          }
          // Pokud je v dotazu konkrétní termín, doplň PŘESNOU cenu pro ten termín — agent ji použije
          // místo min_price_kc. min_price_kc je jen orientační (nejlevnější den v týdnu) a NESMÍ se
          // prezentovat zákazníkovi, který se ptá na konkrétní den.
          if (availFrom && availTo) {
            const pr = priceForRange(m, availFrom, availTo)
            if (pr.missing_days.length === 0 && pr.days.length > 0) {
              base.requested_window = { from: availFrom, to: availTo, days: pr.days.length }
              base.requested_price_total_kc = pr.total
              base.requested_per_day = pr.days
              if (pr.days.length === 1) {
                base.requested_price_kc_for_day = pr.days[0].price_kc
                base.requested_weekday = pr.days[0].weekday
              }
            } else if (pr.missing_days.length > 0) {
              base.requested_price_unknown = true
              base.requested_missing_days = pr.missing_days
            }
          }
          return base
        }),
      }
    }
    case 'get_availability': {
      const { data } = await sb.rpc('get_moto_booked_dates', { p_moto_id: args.moto_id })
      const rows = (data || []) as Array<{ start_date: string; end_date: string; status?: string; created_at?: string }>
      // Servisní bloky se oddělují od rezervací a posuzují se PODLE DATUMŮ vůči dnešku
      // (Europe/Prague). Plánovaný servis (např. zimní) blokuje VÝHRADNĚ svůj rozsah —
      // agent NESMÍ tvrdit „motorka je v servisu", když tam dnes / v požadovaný den není.
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Prague', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
      const serviceRows = rows.filter((r) => r.status === 'service')
      const bookedRows = rows.filter((r) => r.status !== 'service')
      const inServiceToday = serviceRows.some((r) => r.start_date <= today && today <= r.end_date)
      return {
        today,
        booked: bookedRows,
        service_blocks: serviceRows.map((r) => ({ from: r.start_date, to: r.end_date, in_progress: r.start_date <= today && today <= r.end_date })),
        in_service_today: inServiceToday,
        notice: serviceRows.length > 0
          ? 'PRÁCE S DATUMY (POVINNÉ): servisní blok v `service_blocks` blokuje motorku VÝHRADNĚ v rozsahu `from`–`to` — mimo něj je motorka normálně dostupná. „Motorka je v servisu" smíš říct JEN když `in_service_today`=true (dotaz na dnešek), nebo když zákazníkem požadovaný den spadá DO rozsahu bloku. Budoucí plánovaný servis (např. zimní) NIKDY nepopisuj jako „je v servisu" — správně: „od <from> do <to> má plánovaný servis, do té doby je normálně k dispozici".'
          : undefined,
      }
    }
    case 'calculate_price': {
      const { moto_id, start_date, end_date, promo_code } = args
      const { data: moto } = await sb.from('motorcycles')
        .select('model, price_mon, price_tue, price_wed, price_thu, price_fri, price_sat, price_sun, min_rental_days, max_rental_days')
        .eq('id', moto_id).maybeSingle()
      if (!moto) return { error: 'Motorka nenalezena' }
      const days = ['sun','mon','tue','wed','thu','fri','sat']
      const start = new Date(String(start_date)), end = new Date(String(end_date))
      if (isNaN(start.getTime()) || isNaN(end.getTime())) return { error: 'Neplatné datum' }
      if (end < start) return { error: 'Konec musí být po začátku' }

      const motoRow = moto as Record<string, unknown>
      const dayLabelsCs = ['neděle', 'pondělí', 'úterý', 'středa', 'čtvrtek', 'pátek', 'sobota']
      let total = 0, count = 0
      const missingDays: string[] = []
      const breakdown: Array<{ date: string; weekday: string; price_kc: number }> = []
      const d = new Date(start)
      while (d <= end) {
        const dn = days[d.getDay()]
        const raw = motoRow['price_' + dn]
        const price = raw == null ? null : Number(raw)
        const iso = d.toISOString().slice(0, 10)
        const weekday = dayLabelsCs[d.getDay()]
        if (price == null || !isFinite(price) || price <= 0) {
          missingDays.push(iso)
        } else {
          total += price
          breakdown.push({ date: iso, weekday, price_kc: price })
        }
        count++
        d.setDate(d.getDate() + 1)
      }
      // Cena pro motorku není kompletní — radši nic nevrať než ohlásit nesprávně nízkou cenu.
      if (missingDays.length > 0) {
        return {
          error: 'Ceník této motorky pro některé dny chybí v DB — nemůžu zaručit přesnou cenu. Doporuč zákazníkovi rezervaci dokončit ve formuláři, kde se cena spočítá konzervativně.',
          missing_price_days: missingDays,
        }
      }
      // Vynucení min/max délky pronájmu z dat motorky (dřív hlídal jen text promptu — tool
      // spočítal cenu i pro délku mimo limity a agent ji sebejistě odprezentoval).
      const minDays = Number(motoRow.min_rental_days || 0)
      const maxDays = Number(motoRow.max_rental_days || 0)
      if (minDays > 0 && count < minDays) {
        return { error: `Tato motorka má minimální délku pronájmu ${minDays} ${minDays === 1 ? 'den' : minDays < 5 ? 'dny' : 'dní'} — požadovaný termín má jen ${count}. Nabídni zákazníkovi prodloužení termínu, nebo jinou motorku bez tohoto limitu.`, min_rental_days: minDays, requested_days: count }
      }
      if (maxDays > 0 && count > maxDays) {
        return { error: `Tato motorka má maximální délku pronájmu ${maxDays} dní — požadovaný termín má ${count}. Nabídni zkrácení termínu nebo jinou motorku.`, max_rental_days: maxDays, requested_days: count }
      }
      // Sleva za vyzvednutí od 12:00 (50 % 1. dne, výpůjčka 2+ dny) — autoritativně
      // RPC _late_pickup_discount (jako create_web_booking); promo/voucher se pak
      // počítá z ceny po této slevě (stejné pořadí jako create_web_booking).
      let late = 0
      const pt = String(args.pickup_time || '').trim()
      if (/^\d{1,2}:\d{2}/.test(pt) && count >= 2 && pt.padStart(5, '0') >= '12:00') {
        const { data: lp, error: lpErr } = await sb.rpc('_late_pickup_discount', {
          p_moto_id: moto_id, p_start: start_date, p_end: end_date, p_pickup_time: pt,
        })
        if (!lpErr && lp != null && Number.isFinite(Number(lp))) late = Math.max(0, Math.round(Number(lp)))
      }
      const afterLate = Math.max(0, total - late)
      let discount = 0
      let promoApplied: { type: string; value: number; kind?: string } | null = null
      if (promo_code) {
        const { data: pr } = await sb.rpc('validate_promo_code', { p_code: promo_code })
        if (pr && (pr as Record<string, unknown>).valid) {
          const p = pr as Record<string, unknown>
          const v = Number(p.value)
          if (p.type === 'percent') discount = Math.round(afterLate * v / 100)
          else discount = v
          promoApplied = { type: String(p.type), value: v, kind: 'promo' }
        } else {
          // Není to promo kód — zkus VOUCHER (dárkový poukaz), stejně jako validate_promo_or_voucher.
          // Dřív kalkulace vouchery ignorovala → agent voucher „ověřil", ale do ceny nezapočítal.
          const { data: vch } = await sb.rpc('validate_voucher_code', { p_code: promo_code })
          if (vch && (vch as Record<string, unknown>).valid) {
            const p = vch as Record<string, unknown>
            const v = Number(p.amount ?? p.value ?? 0)
            if (v > 0) {
              discount = Math.min(v, afterLate)
              promoApplied = { type: 'amount', value: v, kind: 'voucher' }
            }
          }
        }
      }
      return {
        days: count,
        per_day_breakdown: breakdown,
        rental_total: total,
        late_pickup_discount: late,
        promo_discount: discount,
        promo_applied: promoApplied,
        grand_total: afterLate - discount,
        ...(late > 0 ? { late_pickup_note: 'Sleva 50 % na 1. den za vyzvednutí od 12:00. U SAMOOBSLUŽNÉ pobočky kiosk takovou rezervaci (motorku i šatnu) vydá až od 12:00 v den začátku.' } : {}),
        currency: 'CZK',
        // Důležitá výhrada: agentu přímo říkáme, co cena NEzahrnuje — ať to zmíní zákazníkovi, ne aby
        // tvrdil "celková cena XY Kč" a zákazník byl pak překvapený extras nebo dopravou.
        note_excludes: 'Cena nezahrnuje příplatky za přistavení mimo Mezná, výbavu spolujezdce, boty pro řidiče, GPS, top case ani jiné extras — ty se připočítají v rezervačním formuláři dle výběru.',
      }
    }
    case 'get_faq': {
      // Jediný zdroj pravdy: tabulka `faq_items` (admin edituje z Velínu → CMS → Texty webu → Časté dotazy;
      // stejný zdroj, který čte i veřejný web motogo24.cz). Čteme JEN published=true řádky a řadíme stejně
      // jako web (category_key, sort_order). Pro cizí jazyk bereme přeloženou verzi z `translations[lang]`
      // (tvar { <lang>: { question, answer, category_label } }), jinak český originál — shoda s web `localized()`.
      // ŽÁDNÝ hardcoded fallback s konkrétními tvrzeními — když je FAQ prázdná, vracíme prázdno
      // a agent musí přiznat, že na to neodpoví, místo aby halucinoval policies z hlavy.
      const stripHtml = (s: string) => String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
      const L = (lang || 'cs').slice(0, 2)
      const faqs: Array<{ q: string; a: string; cat?: string }> = []
      try {
        const { data: rows } = await sb.from('faq_items')
          .select('category_key, category_label, question, answer, translations, sort_order')
          .eq('published', true)
          .order('category_key', { ascending: true })
          .order('sort_order', { ascending: true })
        for (const r of (rows || []) as Record<string, unknown>[]) {
          const tr = (r.translations as Record<string, { question?: string; answer?: string; category_label?: string }> | null)?.[L] || {}
          const q = (L !== 'cs' && tr.question) ? tr.question : String(r.question || '')
          const a = (L !== 'cs' && tr.answer) ? tr.answer : String(r.answer || '')
          const cat = (L !== 'cs' && tr.category_label) ? tr.category_label : String(r.category_label || r.category_key || '')
          if (q && a) faqs.push({ q: stripHtml(q), a: stripHtml(a), cat: cat || undefined })
        }
      } catch { /* DB nedostupná — vrátíme prázdno a agent to korektně přizná */ }

      if (faqs.length === 0) {
        return {
          source: 'empty',
          count: 0,
          faqs: [],
          notice: 'FAQ v CMS není naplněna. NESDÍLEJ konkrétní policies z hlavy. Doporuč zákazníkovi kontakt firmy (telefon/e-mail viz sekce KONTAKTY v promptu — neber jiné), nebo zavolej tool get_policies a získej oficiální podmínky odtud. NIKDY si neimprovizuj cenu kauce, % storno-poplatku ani podmínky pojištění.',
        }
      }

      // Párování dotazu je tolerantní: bez diakritiky + po SLOVECH (ne celý dotaz jako jeden
      // podřetězec). Dřív `includes(celý_dotaz)` selhalo, jakmile agent poslal víceslovný dotaz
      // („skupina B Niken“ není souvislý podřetězec) → falešné „FAQ to nezmiňuje“. Teď stačí shoda
      // jednotlivých slov; když token-shoda nic nenajde, vrátíme pár prvních FAQ (agent není slepý).
      const stripDia = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '')
      const norm = (s: string) => stripDia(String(s || '').toLowerCase())
      const rawQuery = String(args.query || '').trim()
      let matched = faqs
      if (rawQuery) {
        const qNorm = norm(rawQuery)
        // Min. délka tokenu 2 (ne 3): klíčové zkratky „ŘP"→„rp", „OP", „km", „EU" jsou dvouznakové
        // a s limitem 3 se vůbec nematchovaly → dotazy na doklady/limity km padaly do irelevantního
        // fallbacku. Jednoznakové tokeny (předložky) dál zahazujeme.
        const tokens = qNorm.split(/[^a-z0-9]+/).filter((t) => t.length >= 2)
        const scored = faqs
          .map((f) => {
            const hay = norm(f.q + ' ' + f.a + ' ' + (f.cat || ''))
            let score = 0
            if (qNorm && hay.includes(qNorm)) score += 5 // celý dotaz jako podřetězec = silná shoda
            for (const t of tokens) if (hay.includes(t)) score += 1
            return { f, score }
          })
          .filter((x) => x.score > 0)
          .sort((a, b) => b.score - a.score)
        matched = scored.length > 0 ? scored.map((x) => x.f) : faqs
      }
      return { source: 'cms', count: matched.length, faqs: matched.slice(0, 8) }
    }
    case 'get_policies': {
      // Oficiální podmínky půjčovny z CMS klíče app_settings.site.policies. Admin si tam vyplňuje
      // strukturovaný JSON ve Velínu. Pokud je klíč prázdný, vracíme prázdno + explicitní pokyn agentovi.
      try {
        const { data: cms } = await sb.from('app_settings').select('value').eq('key', 'site.policies').maybeSingle()
        const policies = (cms?.value as Record<string, unknown>) || {}
        if (!policies || Object.keys(policies).length === 0) {
          return {
            source: 'empty',
            policies: {},
            notice: 'Policies v CMS nejsou nastavené. NESDÍLEJ z hlavy konkrétní procenta storna, výši kauce, cenu přistavení, pojištění mimo EU ani věkové limity skupin ŘP, které nejsou v české vyhlášce. Místo toho přiznej, že přesná čísla najde zákazník v textu smlouvy / VOP, nebo doporuč kontakt firmy (telefon/e-mail viz sekce KONTAKTY v promptu).',
          }
        }
        const topic = String((args as Record<string, unknown>).topic || '').toLowerCase().trim()
        if (topic && policies[topic] !== undefined) {
          return { source: 'cms', topic, value: policies[topic] }
        }
        return { source: 'cms', policies }
      } catch (e) {
        return { error: `Nepodařilo se načíst policies: ${(e as Error).message}` }
      }
    }
    case 'get_legal_document': {
      // Sdílená implementace (_shared/agent-knowledge/legal-docs.ts, 2026-10-11): ČESKÝ master =
      // zdroj pravdy; překlad jen čerstvý (sha1 otisk translation_src); url v jazyce zákazníka.
      return await getLegalDocument(sb, args, lang)
    }
    case 'get_motorcycle_manual': {
      // Přečte návod konkrétní motorky. PDF (manual_url, public bucket `media`) má přednost před
      // externím odkazem (manual_external_url). Z PDF vytáhneme text přes `unpdf` (serverless pdf.js),
      // z webové stránky stripneme HTML. Při `query` vrátíme jen relevantní pasáže (stejně jako
      // get_legal_document) — návody bývají dlouhé a celý text by zbytečně žral tokeny.
      const motoId = String(args.moto_id || '').trim()
      const query = typeof args.query === 'string' ? String(args.query).trim() : ''
      if (!motoId) return { error: 'Chybí moto_id.' }
      const { data: moto } = await sb.from('motorcycles')
        .select('id, brand, model, manual_url, manual_external_url')
        .eq('id', motoId).maybeSingle()
      if (!moto) return { error: 'Motorka nenalezena.' }
      const mm = moto as Record<string, unknown>
      const mName = motoDisplayName(mm.brand as string, mm.model as string)
      const pdfUrl = String(mm.manual_url || '').trim()
      const extUrl = String(mm.manual_external_url || '').trim()
      const sourceUrl = pdfUrl || extUrl
      if (!sourceUrl) {
        return {
          found: false, model: mName,
          notice: `K motorce ${mName} není v systému nahraný návod ani externí odkaz. NEVYMÝŠLEJ si technické údaje — řekni, že návod k téhle motorce k dispozici nemáš, a odkaž na detail motorky (${siteUrl(lang, `/katalog/${motoId}`)}) nebo na kontakt firmy.`,
        }
      }

      // Stažení + parsování dělá sdílený ../_shared/manual-reader.ts (browser UA,
      // retry, PDF magic bytes, PDF odkazy z rozcestníku, oba zdroje) — viz komentář tam.
      return await readManual({
        modelName: mName, pdfUrl, extUrl, query, instruction: MANUAL_INSTRUCTION,
        contactHint: `detail motorky (${siteUrl(lang, `/katalog/${motoId}`)}) nebo kontakt firmy`,
        cachedText: await getBundledManualText(motoId) || undefined,
      })
    }
    case 'get_extras_catalog': {
      // Dva zdroje: `extras_catalog` (top case, GPS, přistavení…) + `accessory_types` (ceník
      // OBLEČENÍ/výbavy — helma, bunda, kalhoty, rukavice, boty, kukla; stejný zdroj jako
      // rezervační formulář na webu). Bez druhého zdroje agent neuměl říct cenu výbavy spolujezdce.
      // `extras_catalog` (top case, GPS…) se už nečte: tabulka má jiné sloupce (dotaz padal na 42703
      // → vždy prázdný seznam) a obsahuje jen ukázková data. Přistavení, vozík a doplňky = formulář.
      const { data: acc } = await sb.from('accessory_types')
        .select('key, label, sizes, price_czk, pricing_unit, is_active')
        .eq('is_active', true).order('sort_order', { ascending: true })
      return {
        extras: [],
        extras_notice: 'Přistavení / vrácení na adrese, přívěsný vozík a další doplňky si zákazník zvolí v rezervačním formuláři (redirect_to_booking) — cenu přistavení spočítá formulář podle adresy. Ceny z hlavy neuváděj.',
        gear_pricing: (acc || []).map((a: Record<string, unknown>) => ({
          type: a.key, label: a.label, sizes: a.sizes,
          price_kc: a.pricing_unit === 'free' ? 0 : Number(a.price_czk || 0),
          pricing_unit: a.pricing_unit, // free = v ceně | per_booking = jednorázově za rezervaci | per_day = za každý den
        })),
        gear_notice: 'Ceny výbavy (oblečení) ber VÝHRADNĚ z `gear_pricing`: `free`/0 Kč = v ceně pronájmu, `per_booking` = jednorázový příplatek za rezervaci, `per_day` = příplatek za každý den. Základní výbava ŘIDIČE (helma, bunda, kalhoty, rukavice) je v ceně; placené bývají boty řidiče a výbava spolujezdce — ale řiď se daty, ne touto větou. Když je `gear_pricing` prázdné, řekni, že přesný ceník výbavy potvrdí půjčovna — NEVYMÝŠLEJ částky. Tohle je výbava K REZERVACI MOTORKY; samostatná výpůjčka výbavy bez motorky má vlastní ceník → `get_gear_rental_offer`.',
      }
    }
    case 'get_gear_rental_offer': {
      // Výpůjčka výbavy bez motorky (2026-10-23): živý ceník, pobočky, kalkulace serveru, odkaz.
      return await getGearRentalOffer(sb, args, lang)
    }
    case 'get_branches': {
      // Sdílená implementace (_shared/agent-knowledge/branch-facts.ts, 2026-10-11): čitelná provozní
      // doba (dřív syrový jsonb + is_open_nonstop), režim pobočky, NONSTOP fakta majitele.
      return await getBranchesTool(sb)
    }
    case 'validate_promo_or_voucher': {
      const code = String(args.code || '').trim()
      if (!code) return { valid: false, error: 'Prázdný kód' }
      const { data: promo } = await sb.rpc('validate_promo_code', { p_code: code })
      if (promo && (promo as Record<string, unknown>).valid) {
        return { valid: true, kind: 'promo', ...(promo as Record<string, unknown>) }
      }
      const { data: vch } = await sb.rpc('validate_voucher_code', { p_code: code })
      if (vch && (vch as Record<string, unknown>).valid) {
        return { valid: true, kind: 'voucher', ...(vch as Record<string, unknown>) }
      }
      return { valid: false, error: 'Kód není platný nebo už byl použit.' }
    }
    case 'create_booking_request': {
      const a = args as Record<string, string>
      // Sanity: dnešní datum nebo budoucnost
      const today = new Date(); today.setHours(0,0,0,0)
      const start = new Date(a.start_date)
      if (isNaN(start.getTime()) || start < today) {
        return { error: 'Neplatné datum začátku — musí být dnes nebo později.' }
      }
      const startMs = start.getTime()
      const endMs = new Date(a.end_date).getTime()
      if (isNaN(endMs) || endMs < startMs) {
        return { error: 'Neplatné datum konce — musí být stejné nebo pozdější než začátek (YYYY-MM-DD).' }
      }
      // Min/max délka pronájmu z dat motorky — stejné vynucení jako v calculate_price.
      const rentalDays = Math.round((endMs - startMs) / 86_400_000) + 1
      const { data: motoLimits } = await sb.from('motorcycles')
        .select('min_rental_days, max_rental_days, branches!branch_id(type)').eq('id', a.moto_id).maybeSingle()
      // Parita s webem/appkou (zadání 2026-10-01 večer): čas vyzvednutí se volí
      // u všech poboček (řídí slevu za vyzvednutí od 12:00; samoobsluha ji vydá
      // až od 12:00), výchozí 10:00. Vrácení na samoobslužné pobočce bez času → 23:59.
      const ssBranch = ((motoLimits as Record<string, unknown> | null)?.branches as Record<string, unknown> | null)?.type === 'samoobslužná'
      const limMin = Number((motoLimits as Record<string, unknown>)?.min_rental_days || 0)
      const limMax = Number((motoLimits as Record<string, unknown>)?.max_rental_days || 0)
      if (limMin > 0 && rentalDays < limMin) {
        return { error: `Tato motorka má minimální délku pronájmu ${limMin} dní (požadováno ${rentalDays}). Rezervaci nevytvářím — nabídni delší termín nebo jinou motorku.` }
      }
      if (limMax > 0 && rentalDays > limMax) {
        return { error: `Tato motorka má maximální délku pronájmu ${limMax} dní (požadováno ${rentalDays}). Rezervaci nevytvářím — nabídni kratší termín nebo jinou motorku.` }
      }
      // Validate availability
      const { data: booked } = await sb.rpc('get_moto_booked_dates', { p_moto_id: a.moto_id })
      const bookedArr = Array.isArray(booked) ? booked : []
      for (const b of bookedArr as Array<Record<string, unknown>>) {
        if (b.status === 'cancelled' || b.status === 'completed' || b.status === 'rejected') continue
        const bs = new Date(String(b.start_date)).getTime()
        const be = new Date(String(b.end_date)).getTime()
        if (startMs <= be && endMs >= bs) {
          return { error: b.status === 'branch_closed' ? 'V tomto termínu má pobočka zavřeno. Vyber termín mimo zavírací období (get_branch_calendar).' : 'Termín je obsazený. Vyber jiný termín.' }
        }
      }
      const ax = args as Record<string, unknown>
      // Pojistky (booking-guard.ts): přistavení/vozík jen formulářem, cena výbavy ze serveru,
      // ověřený kód → p_discounts, předstih vyzvednutí jako web.
      if (a.delivery_address || a.return_address) return DELIVERY_NOT_IN_CHAT
      if (!a.pickup_time) return { error: 'Chybí čas vyzvednutí (HH:MM). Doptej se zákazníka — u obslužné pobočky nejdřív za 1 hodinu od teď.' }
      const branchType = String(((motoLimits as Record<string, unknown> | null)?.branches as Record<string, unknown> | null)?.type || '') || null
      const leadErr = pickupLeadError(a.start_date, a.pickup_time, branchType)
      if (leadErr) return { error: leadErr }
      const ex = await normalizeExtras(sb, ax.extras, rentalDays)
      if ('error' in ex) return { error: ex.error }
      const extrasArr = ex.extras
      const disc = await buildDiscounts(sb, a.promo_code)
      if ('error' in disc) return { error: disc.error }
      // Jazyk rezervace = jazyk, kterým zákazník PÍŠE (model ho předá v customer_language; jinak
      // serverový odhad z jeho zpráv). Řídí smlouvu, VOP, e-maily, SMS i platební stránku.
      const bookLang = normLang(ax.customer_language, normLang(lang))
      // Parita s webovým formulářem: VOP + GDPR jsou na webu povinné checkboxy. Tady je nahrazuje
      // výslovný souhlas zákazníka v chatu — bez obou rezervaci nevytvoříme (jinak by se do profilu
      // uložil defaultní „true" bez reálného souhlasu, viz mig. 20260523_create_web_booking_consents).
      const consentVop = ax.consent_vop === true || ax.consent_vop === 'true'
      const consentGdpr = ax.consent_gdpr === true || ax.consent_gdpr === 'true'
      if (!consentVop || !consentGdpr) {
        return { error: 'Chybí povinný souhlas. Nejdřív si od zákazníka vyžádej VÝSLOVNÝ souhlas s VOP (obchodní podmínky + smlouva) a se zpracováním osobních údajů (GDPR), pak zavolej znovu s consent_vop=true a consent_gdpr=true.' }
      }
      // Datum narození — na webu povinné pole. Vyžadujeme platný formát YYYY-MM-DD.
      const dob = String(a.date_of_birth || '').slice(0, 10)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || isNaN(new Date(dob).getTime())) {
        return { error: 'Chybí nebo je neplatné datum narození (očekávám YYYY-MM-DD). Doptej se zákazníka a zavolej znovu.' }
      }
      // consent_photo default true (potřebné k ověření dokladů), false jen při výslovném odmítnutí.
      const consentPhoto = !(ax.consent_photo === false || ax.consent_photo === 'false')
      const marketingConsent = ax.marketing_consent === true || ax.marketing_consent === 'true'
      const { data, error } = await sb.rpc('create_web_booking', {
        p_moto_id: a.moto_id,
        p_start_date: a.start_date,
        p_end_date: a.end_date,
        p_name: a.name,
        p_email: a.email,
        p_phone: a.phone,
        p_street: a.street || null,
        p_city: a.city || null,
        p_zip: a.zip || null,
        p_country: a.country || 'CZ',
        p_note: a.note || 'Rezervace z AI asistenta',
        p_pickup_time: a.pickup_time,
        p_delivery_address: a.delivery_address || null,
        p_return_address: a.return_address || null,
        p_extras: extrasArr,
        p_discount_amount: 0,
        p_discount_code: null,
        p_promo_code: null,
        p_voucher_id: null,
        p_discounts: disc.discounts,
        p_license_group: a.license_group || null,
        p_password: null,
        p_helmet_size: a.helmet_size || null,
        p_jacket_size: a.jacket_size || null,
        p_pants_size: a.pants_size || null,
        p_boots_size: a.boots_size || null,
        p_gloves_size: a.gloves_size || null,
        p_passenger_helmet_size: a.passenger_helmet_size || null,
        p_passenger_jacket_size: a.passenger_jacket_size || null,
        p_passenger_gloves_size: a.passenger_gloves_size || null,
        p_passenger_boots_size: a.passenger_boots_size || null,
        p_passenger_pants_size: a.passenger_pants_size || null,
        // Stejně jako web: přistavení + vrácení na stejné adrese = vrácení mimo pobočku.
        p_return_time: (ssBranch && !a.return_address && !a.delivery_address) ? '23:59' : (a.return_time || null),
        p_date_of_birth: dob,
        p_consent_vop: true,
        p_consent_gdpr: true,
        p_marketing_consent: marketingConsent,
        p_consent_photo: consentPhoto,
      })
      if (error) {
        return { error: `Rezervaci se nepodařilo vytvořit: ${error.message}` }
      }
      const result = data as Record<string, unknown>
      const refused = bookingRefusal(result)
      if (refused) return refused
      const bookingId = String(result?.booking_id || '')
      const userId = String(result?.user_id || '')
      let amount = Number(result?.amount || 0)
      // Předplatné (P11a 2.9): zákazník s aktivním předplatným → přistavení sazbou tarifu hned (cena v odpovědi = cena platby)
      const subDlv = await subscriberDeliveryAfterCreate(sb, bookingId)
      if (subDlv.applied && subDlv.total != null) amount = subDlv.total

      // Označ rezervaci jako vytvořenou přes AI agenta — Velín tak zobrazí
      // 🤖 AI badge vedle WEB. Sloupec `created_via_ai` přibyl 2026-05-02
      // (booking-source granularity per request od admina).
      try {
        if (bookingId) {
          await sb.from('bookings').update({ created_via_ai: true }).eq('id', bookingId)
          // i18n: ulož jazyk zákazníka do bookings.language → smlouva, VOP, maily/SMS/push
          // půjdou v jazyce, kterým s agentem mluvil (vč. 'uk'). RPC set_booking_language
          // obnovuje migrace 20261011_i18n_customer_language — do jejího nasazení vrací
          // PGRST202; chyba se loguje (dřív tiše polknutá → rezervace zůstávaly 'cs').
          try {
            const { error: langErr } = await sb.rpc('set_booking_language', { p_booking_id: bookingId, p_language: bookLang })
            if (langErr) console.warn('[create_booking_request] set_booking_language failed:', langErr.message)
            // Nový účet: jazyk i do profilu (zprávy mimo rezervaci). CHECK s 'uk' přidává táž migrace.
            if (result?.is_new_user && userId) {
              const { error: pErr } = await sb.from('profiles').update({ language: bookLang }).eq('id', userId)
              if (pErr) console.warn('[create_booking_request] profile language failed:', pErr.message)
            }
          } catch (e) { console.warn('[create_booking_request] language error:', (e as Error).message) }
        }
      } catch { /* non-blocking — feature degraduje gracefully na obyč WEB badge */ }

      // Skupina ŘP do profilu, pokud ji agent z konverzace zná (nepovinné — čísla
      // dokladů se v NOVÉM flow nesbírají v chatu, zákazník je doplní až po platbě).
      try {
        // jen NOVÝ účet — existujícímu zákazníkovi (přiřazení k účtu podle
        // e-mailu) chat skupinu ŘP nepřepisuje (2026-10-01)
        if (userId && a.license_group && result?.is_new_user) {
          await sb.from('profiles').update({ license_group: [a.license_group] }).eq('id', userId)
        }
      } catch { /* non-blocking */ }

      // Nastavit heslo zákazníka (pro správu rezervace a přihlášení do appky).
      // Selhání NEshazuje rezervaci, ale musí se propsat do odpovědi — dřív bylo tiché
      // a agent zákazníkovi tvrdil „heslo nastaveno", i když se neuložilo.
      let passwordSet = false
      try {
        if (a.password && bookingId) {
          const { data: pwData, error: pwErr } = await sb.rpc('set_web_booking_password', { p_booking_id: bookingId, p_password: a.password })
          // RPC vrací odmítnutí v datech ({error}) — např. account_exists: heslo
          // existujícího účtu jde změnit jen po přihlášení (2026-10-01)
          const pwRefused = (pwData as { error?: string } | null)?.error
          passwordSet = !pwErr && !pwRefused
          if (pwErr || pwRefused) console.warn('[create_booking_request] set_web_booking_password failed:', pwErr?.message || pwRefused)
        }
      } catch (e) { console.warn('[create_booking_request] set_web_booking_password error:', (e as Error).message) }
      const passwordNotice = passwordSet
        ? null
        : 'POZOR: heslo se NEPODAŘILO uložit. Zákazníkovi řekni, že pro přihlášení do správy rezervace / appky použije „Zapomenuté heslo" (obnovu přes e-mail) — netvrď mu, že heslo je nastavené.'

      // Platební metoda: "qr" = QR / bankovní převod (spustí edge fn qr-payment,
      // která přidělí VS, vystaví ZF a pošle zákazníkovi platební údaje + QR mailem),
      // jinak "card" = online kartou (resume URL → krok platby na webu). Doklady se
      // v OBOU případech doplňují až PO platbě přímo v rezervaci (žádný skener v chatu).
      const paymentMethod = String((a.payment_method || 'card')).toLowerCase() === 'qr' ? 'qr' : 'card'
      const langShort = bookLang

      if (paymentMethod === 'qr') {
        try {
          const qrRes = await fetch(`${SUPABASE_URL}/functions/v1/qr-payment`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${SUPABASE_SERVICE_KEY}`,
              apikey: SUPABASE_SERVICE_KEY,
            },
            body: JSON.stringify({ booking_id: bookingId, locale: langShort }),
          })
          const qr = (await qrRes.json().catch(() => ({}))) as Record<string, unknown>
          if (qr?.success) {
            return {
              success: true,
              booking_id: bookingId,
              amount_kc: amount,
              is_new_user: !!result?.is_new_user,
              password_set: passwordSet,
              password_notice: passwordNotice,
              payment_method: 'qr',
              qr_payment: {
                account: qr.account,
                iban: qr.iban,
                bank: qr.bank,
                variable_symbol: qr.vs,
                amount_kc: qr.amount,
                due_hours: qr.due_hours || 4,
                invoice_number: qr.invoice_number || null,
                booking_number: qr.booking_number,
              },
              message: 'Rezervace vytvořena, platba QR / převodem je připravena. NEPIŠ žádnou URL. Tvoje odpověď: krátké shrnutí (motorka, termín, celková cena) + přehledně zopakuj platební údaje z pole qr_payment — číslo účtu, IBAN, variabilní symbol a částku. Řekni, že stejné údaje i QR kód dostal právě e-mailem (v příloze zálohová faktura) a že platbu je potřeba provést do lhůty z pole qr_payment.due_hours (hodin od volby QR / převodu), jinak se rezervace automaticky zruší a termín uvolní. Dodej, že platbu se SPRÁVNÝM variabilním symbolem systém spáruje a rezervaci potvrdí SÁM, obvykle do několika minut od připsání na náš účet (běžný mezibankovní převod podle banky déle), a potvrzení přijde e-mailem; ČÍSLA dokladů (OP/ŘP) a případný sken doplní až potom přímo v rezervaci na webu (Upravit rezervaci) nebo v appce — teď je řešit nemusí.',
            }
          }
          // QR selhalo → spadni na kartu (nechceme zákazníka nechat bez cesty k platbě)
          console.warn('[create_booking_request] qr-payment failed:', JSON.stringify(qr))
        } catch (e) {
          console.warn('[create_booking_request] qr-payment error:', (e as Error).message)
        }
      }

      // Karta (default nebo QR fallback): resume URL → krok platby na webu.
      // V NOVÉM flow zákazník nejdřív zaplatí a AŽ POTOM (samostatný krok) doplní
      // doklady (fotky OP/pas + ŘP líc i rub — bez nich kódy nepřijdou) — proto v chatu žádné doklady neřešíme.
      // Platební stránka v jazyce zákazníka (motogo24.cz je vždy česky → Stripe/QR/e-mail by šly česky).
      const paymentUrl = siteUrl(bookLang, `/rezervace?resume=${bookingId}`)
      return {
        success: true,
        booking_id: bookingId,
        amount_kc: amount,
        is_new_user: !!result?.is_new_user,
        password_set: passwordSet,
        password_notice: passwordNotice,
        payment_method: 'card',
        payment_url: paymentUrl,
        message: 'Rezervace vytvořena. NEPIŠ URL do textu — systém k tvé odpovědi automaticky doplní tlačítko "Pokračovat k platbě". Tvoje odpověď: krátké shrnutí (motorka, termín, celková cena) + věta "Rezervaci jsem vytvořil — klikni na tlačítko níže a otevře se zabezpečená platba kartou (Stripe). Po zaplacení tě systém navede na nahrání dokladů (fotky OP líc + rub nebo pasu a ŘP líc + rub — bez nich přístupové kódy nepřijdou); teď v chatu je řešit nemusíš. Potvrzení a přístupové údaje ti dorazí e-mailem."',
      }
    }
    case 'find_my_booking': {
      const a = args as Record<string, string>
      // Přelož krátkou referenci (#XXXXXXXX = posledních 8 znaků) NEBO plné UUID na plné UUID.
      const ref = await resolveBookingRef(a.booking_id)
      if (ref.error) return { success: false, error: ref.error }
      const bid = ref.id as string
      // LIGHT (jen číslo rezervace, bez hesla) → server vrátí stav bez PII.
      // FULL (s heslem) → 3faktorové ověření jako dřív.
      const hasFull = !!(a.password_last4 && a.contact)
      if (!hasFull) {
        const { data, error } = await sb.rpc('find_booking_light', { p_booking_id: bid })
        if (error) return { success: false, error: error.message }
        // Ověřeno jen číslem rezervace → u výbavy jen druh rezervace, ne pobočka ani velikosti (bod 32).
        return await withGearFacts(sb, data, bid, { minimal: true })
      }
      const { data, error } = await sb.rpc('find_booking_for_modification', {
        p_booking_id: bid,
        p_contact: a.contact,
        p_password_last4: a.password_last4,
      })
      if (error) return { success: false, error: error.message }
      return await withGearFacts(sb, data, bid)
    }
    case 'lookup_my_bookings': {
      // READ-ONLY ověření podle e-mailu/telefonu — bez hesla. Vrací stav + odeslané maily, NE citlivá PII.
      const a = args as Record<string, string>
      const contact = String(a.contact || '').trim()
      if (!contact) return { success: false, error: 'missing_inputs' }
      const { data, error } = await sb.rpc('ai_lookup_bookings_by_contact', { p_contact: contact })
      if (error) return { success: false, error: error.message }
      return await annotateGearLookup(sb, data)
    }
    case 'get_booking_emails': {
      // READ-ONLY — které maily reálně odešly k rezervaci. Bez hesla. Slouží k ověření platby/stavu.
      const a = args as Record<string, string>
      const ref = await resolveBookingRef(a.booking_id)
      if (ref.error) return { success: false, error: ref.error }
      const { data, error } = await sb.rpc('ai_get_booking_emails', { p_ref: ref.id })
      if (error) return { success: false, error: error.message }
      return data
    }
    case 'get_booking_readiness': {
      // READ-ONLY — připravenost k vyzvednutí (doklady + kódy), jen stav, bez hesla, bez PII.
      const a = args as Record<string, string>
      const ref = await resolveBookingRef(a.booking_id)
      if (ref.error) return { success: false, error: ref.error }
      const { data, error } = await sb.rpc('ai_booking_readiness', { p_ref: ref.id })
      if (error) return { success: false, error: error.message }
      // Jen stav jako u motorky: u výbavy druh rezervace + pravidla, bez pobočky a velikostí (bod 32).
      return await withGearFacts(sb, data, ref.id, { minimal: true })
    }
    case 'get_order_status': {
      // READ-ONLY — stav e-shop objednávky / poukazu podle e-mailu nebo čísla objednávky. PII-minimal.
      const a = args as Record<string, string>
      const contact = String(a.contact || '').trim()
      if (!contact) return { success: false, error: 'missing_inputs' }
      const { data, error } = await sb.rpc('ai_get_order_status', { p_contact: contact })
      if (error) return { success: false, error: error.message }
      return data
    }
    case 'preview_booking_change':
    case 'apply_booking_change': {
      const a = args as Record<string, unknown>
      const isDryRun = name === 'preview_booking_change'
      const ref = await resolveBookingRef(a.booking_id)
      if (ref.error) return { success: false, error: ref.error }
      const bid = ref.id as string
      const hasFull = !!(a.password_last4 && a.contact)
      // LIGHT: bez hesla — server pustí REÁLNOU změnu jen u nulového dopadu (net_diff=0),
      // jinak vrátí full_verification_required a agent si vyžádá heslo (FULL větev níže).
      if (!hasFull) {
        const { data, error } = await sb.rpc('apply_booking_change_light', {
          p_booking_id: bid,
          p_new_start: a.new_start_date || null,
          p_new_end: a.new_end_date || null,
          p_new_moto_id: a.new_moto_id || null,
          p_new_pickup_method: a.new_pickup_method || null,
          p_new_pickup_address: a.new_pickup_address || null,
          p_new_pickup_fee: a.new_pickup_fee ?? null,
          p_new_return_method: a.new_return_method || null,
          p_new_return_address: a.new_return_address || null,
          p_new_return_fee: a.new_return_fee ?? null,
          p_new_pickup_time: null,
          p_reason: a.reason || (isDryRun ? 'light_preview' : 'light_edit'),
          p_dry_run: isDryRun,
        })
        if (error) return { success: false, error: error.message }
        return withEditHint(data)
      }
      const { data, error } = await sb.rpc('apply_booking_changes_anon', {
        p_booking_id: bid,
        p_contact: a.contact,
        p_password_last4: a.password_last4,
        p_new_start: a.new_start_date || null,
        p_new_end: a.new_end_date || null,
        p_new_moto_id: a.new_moto_id || null,
        p_new_pickup_method: a.new_pickup_method || null,
        p_new_pickup_address: a.new_pickup_address || null,
        p_new_pickup_lat: null,
        p_new_pickup_lng: null,
        p_new_pickup_fee: a.new_pickup_fee ?? null,
        p_new_return_method: a.new_return_method || null,
        p_new_return_address: a.new_return_address || null,
        p_new_return_lat: null,
        p_new_return_lng: null,
        p_new_return_fee: a.new_return_fee ?? null,
        p_reason: a.reason || (isDryRun ? 'preview' : 'ai_agent_edit'),
        p_dry_run: isDryRun,
      })
      if (error) return { success: false, error: error.message }
      return withEditHint(data)
    }
    case 'redirect_to_booking': {
      const params = new URLSearchParams()
      if (args.moto_id) params.set('moto', String(args.moto_id))
      if (args.start_date) params.set('start', String(args.start_date))
      if (args.end_date) params.set('end', String(args.end_date))
      return {
        url: siteUrl(normLang(args.customer_language, normLang(lang)), `/rezervace?${params}`),
        instruction: 'Pošli uživateli tento odkaz s pozváním k dokončení rezervace na webu.',
      }
    }
    default:
      return { error: `Unknown tool: ${name}` }
  }
}

// ============================================================================
// System prompt builder
// ============================================================================



// ============================================================================
// Anthropic loop
// ============================================================================

async function runClaudeLoop(
  messages: Array<{ role: string; content: unknown }>,
  system: unknown,
  maxTokens: number,
  lang: string = 'cs',
  maxIters = 6,
): Promise<{ reply: string; toolUses: Array<{ name: string; input: Record<string, unknown>; result: unknown }> }> {
  const toolUses: Array<{ name: string; input: Record<string, unknown>; result: unknown }> = []
  const apiMessages: Array<{ role: string; content: unknown }> = [...messages]
  // Celkový wall-clock strop pro celou tool-use smyčku. Edge funkce má omezený běh; když ho překročí,
  // platforma ji zabije UPROSTŘED → widget dostane prázdno/chybu („něco se zaseklo") a konverzace umře.
  // Radši se zastavíme sami a vrátíme slušnou hlášku, než aby nás zabil runtime.
  const deadline = Date.now() + 110_000
  // Fallback při timeoutu/chybě: NEŽÁDÁ zákazníka o zopakování zprávy — celou historii drží
  // widget i server, takže stačí libovolná další zpráva („pokračuj") a agent naváže. Dřívější
  // „pošli poslední zprávu znovu" nutilo zákazníka opakovat se (viz analýza reálné konverzace).
  // Ve VŠECH 8 jazycích (agent-messages.ts) — dřív jen cs/en/de, es/fr/nl/pl/uk dostali češtinu.
  const fb = agentMsg(lang, 'timeout')
  // Dovětek k odpovědi uříznuté limitem tokenů (stop_reason max_tokens i po navýšení stropu).
  const truncNote = agentMsg(lang, 'trunc')

  for (let iter = 0; iter < maxIters; iter++) {
    if (Date.now() > deadline) return { reply: fb, toolUses }
    // Retry až 3× na 429/5xx/timeout/síťovou chybu — Anthropic občas vrátí transientní chybu.
    let resp: Response | null = null
    let lastErr = ''
    for (let attempt = 0; attempt < 3; attempt++) {
      if (Date.now() > deadline) break
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), 45_000) // per-call timeout, ať jeden zatuhlý call nezablokuje vše
      try {
        resp = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'x-api-key': ANTHROPIC_API_KEY,
            'anthropic-version': '2023-06-01',
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            model: ANTHROPIC_MODEL,
            max_tokens: maxTokens,
            thinking: ANTHROPIC_THINKING,
            // effort 'medium' drží kvalitu Sonnetu, ale omezuje přemýšlení i počet tool callů
            // → výrazně nižší latence a spolehlivost (default 'high' chat zpomaloval do timeoutů).
            output_config: { effort: 'medium' },
            system: system,
            tools: PUBLIC_TOOLS,
            messages: apiMessages,
          }),
          signal: ctrl.signal,
        })
      } catch (e) {
        // abort (timeout) nebo síťová chyba → retry s backoffem
        resp = null
        lastErr = `fetch_failed: ${(e as Error).message}`
        clearTimeout(timer)
        await new Promise((r) => setTimeout(r, 300 * (attempt + 1) ** 2))
        continue
      }
      clearTimeout(timer)
      if (resp.ok) break
      lastErr = await resp.text()
      if (resp.status >= 500 || resp.status === 429) {
        await new Promise((r) => setTimeout(r, 300 * (attempt + 1) ** 2))
        continue
      }
      break
    }
    if (!resp || !resp.ok) {
      // Po vyčerpání pokusů NEHÁZEJ výjimku (serve by vrátil 500 → widget „něco se zaseklo" a uživatel
      // zůstane viset). Vrať slušnou hlášku; konverzace zůstane živá a další zpráva může projít.
      console.error('ai-public-agent: Anthropic call failed', resp?.status || 'no-resp', String(lastErr).slice(0, 300))
      // Důvod (došlý kredit, neplatný klíč…) do debug_log → vidět ve Velínu; zákazník dál dostane slušnou hlášku
      try {
        const info = resp ? classifyAnthropicError(resp.status, lastErr) : null
        await sb.from('debug_log').insert({
          source: 'ai-public-agent', action: 'anthropic_error', status: 'error',
          error_message: info ? `${resp!.status} ${info.type || '-'}: ${info.detail}` : String(lastErr).slice(0, 300),
          request_data: { code: info?.code || 'no_response' },
        })
      } catch { /* log je jen pomůcka */ }
      return { reply: fb, toolUses }
    }
    const data = await resp.json() as { content: Array<Record<string, unknown>>; stop_reason: string }

    // Odpověď uříznutá limitem tokenů (adaptivní thinking se do max_tokens počítá, takže nízký
    // strop usekne tabulku uprostřed řádku — viděno v reálných konverzacích). Jednou to zopakuj
    // s maximálním stropem; pokud nezbývá čas, nech doběhnout normální zpracování níže.
    if (data.stop_reason === 'max_tokens' && maxTokens < 8000 && Date.now() < deadline - 20_000) {
      maxTokens = 8000
      continue
    }

    if (data.stop_reason === 'tool_use') {
      const toolBlocks = data.content.filter((b) => b.type === 'tool_use')
      apiMessages.push({ role: 'assistant', content: data.content })
      const toolResults: Array<Record<string, unknown>> = []
      for (const tb of toolBlocks) {
        const raw = await execPublicTool(String(tb.name), tb.input as Record<string, unknown>, lang)
        // 2026-10-11 bezpečnost: plné UUID rezervace = klíč k osobním údajům (resume odkaz) —
        // modelu ani klientovi ho nedáváme (kromě vlastní právě vytvořené rezervace).
        const result = String(tb.name) === 'create_booking_request' ? raw : redactBookingIds(raw)
        toolUses.push({ name: String(tb.name), input: tb.input as Record<string, unknown>, result })
        toolResults.push({
          type: 'tool_result', tool_use_id: tb.id,
          content: JSON.stringify(result),
        })
      }
      apiMessages.push({ role: 'user', content: toolResults })
      continue
    }

    const textBlocks = data.content.filter((b) => b.type === 'text')
    const reply = textBlocks.map((b) => String(b.text)).join('\n').trim()
    // I když model kvůli max_tokens skončí jen s thinking blokem (prázdný text), NEVRACEJ prázdno —
    // widget by `reply || error` ukázal „něco se zaseklo". Radši slušná výzva k zopakování.
    if (!reply) return { reply: fb, toolUses }
    // Uříznutý text (i po navýšení stropu) — přiznej to a naveď na „pokračuj" místo tichého useknutí.
    return { reply: data.stop_reason === 'max_tokens' ? reply + truncNote : reply, toolUses }
  }
  return { reply: fb, toolUses }
}

// Sestaví historii konverzace pro Claude. Cíl: agent si pamatuje CELOU vedenou konverzaci,
// ne jen pár posledních zpráv (dřív se tvrdě usekávalo na `slice(-20)` → ztráta staršího
// kontextu uprostřed delšího chatu). Sonnet 4.6 má 1M kontext, takže se vejde i dlouhá konverzace.
// Widget posílá celou historii (drží ji i v sessionStorage), tady jen přidáme pojistky proti
// zneužití/nákladům — `messages` chodí z anonymního widgetu a řídí je klient:
//   - jen role user/assistant s neprázdným stringovým obsahem,
//   - každá zpráva ořezaná na 8000 znaků (shodně s persistencí),
//   - celkový rozpočet ~240k znaků (~80k tokenů) — při přetečení se zahazují NEJSTARŠÍ zprávy,
//   - tvrdý strop 400 zpráv,
//   - historie musí začínat 'user' zprávou (Anthropic API to vyžaduje) → odřízneme úvodní assistant tahy.
function buildHistory(
  messages: Array<{ role: string; content: string }>,
): Array<{ role: string; content: string }> {
  const MAX_MSGS = 400
  const PER_MSG_CHARS = 8000
  const TOTAL_CHARS = 240_000
  let hist = messages
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim() !== '')
    .map((m) => ({ role: m.role, content: m.content.length > PER_MSG_CHARS ? m.content.slice(0, PER_MSG_CHARS) : m.content }))
  if (hist.length > MAX_MSGS) hist = hist.slice(-MAX_MSGS)
  // Rozpočet znaků — zahazuj nejstarší zprávy, dokud se nevejdeme (poslední kontext je nejdůležitější).
  let total = hist.reduce((s, m) => s + m.content.length, 0)
  while (hist.length > 1 && total > TOTAL_CHARS) {
    total -= hist[0].content.length
    hist.shift()
  }
  // Anthropic API vyžaduje, aby konverzace začínala 'user' zprávou.
  while (hist.length && hist[0].role !== 'user') hist.shift()
  return hist
}

// ============================================================================
// Server
// ============================================================================

serve(async (req) => {
  const startedAt = Date.now()
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Only POST' }), { status: 405, headers: { ...CORS, 'Content-Type': 'application/json' } })
  }

  const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown'
  const ua = req.headers.get('user-agent') || ''

  if (!rateLimit(`ip:${ip}`, 20, 60_000)) {
    // Hláška v jazyce zákazníka (widget ji ukáže za svou chybovou větou) — dřív jen anglicky.
    const rl = await req.json().catch(() => ({})) as Record<string, unknown>
    const rlLang = customerLanguage(Array.isArray(rl.messages) ? rl.messages as Array<{ role?: string; content?: unknown }> : [], rl.lang)
    return new Response(JSON.stringify({ error: agentMsg(rlLang, 'rateLimit') }), {
      status: 429, headers: { ...CORS, 'Content-Type': 'application/json', 'Retry-After': '60' },
    })
  }

  try {
    const body = await req.json()
    const messages = body.messages as Array<{ role: string; content: string }> | undefined
    // UI jazyk webu (html lang) = jen hint; jazyk zákazníka se určí z jeho zpráv níže.
    const hintLang = normLang(body.lang)
    // session_id ze widgetu — stabilní napříč navigací, používá se pro upsert do ai_public_conversations.
    // Když chybí (starý widget cache, partner integrace), vygenerujeme nový — log se neztratí.
    const rawSession = typeof body.session_id === 'string' ? body.session_id : ''
    const sessionId = /^[0-9a-f-]{8,40}$/i.test(rawSession) ? rawSession : crypto.randomUUID()

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return new Response(JSON.stringify({ error: 'Missing messages' }), {
        status: 400, headers: { ...CORS, 'Content-Type': 'application/json' },
      })
    }
    const recent = buildHistory(messages)
    // Jazyk ZÁKAZNÍKA (jeho zprávy > hint webu): odkazy, FAQ, jazyk rezervace, záložní hlášky.
    const lang = customerLanguage(recent, hintLang)

    // Fotky budíků/kontrolek z widgetu (max 3) — připnou se k POSLEDNÍ user zprávě
    // jako content blocks JEN pro volání API; do logu konverzace jde textový marker
    // „[N× foto]" (base64 do ai_public_conversations nepatří).
    const imgs = (Array.isArray(body.images) ? body.images : [])
      .filter((i: Record<string, unknown>) => typeof i?.base64 === 'string' && /^image\//.test(String(i?.media_type || '')))
      .slice(0, 3) as Array<{ base64: string; media_type: string }>
    let apiRecent: Array<{ role: string; content: unknown }> = recent
    if (imgs.length > 0 && recent.length > 0 && recent[recent.length - 1].role === 'user') {
      const lastText = recent[recent.length - 1].content
      apiRecent = [
        ...recent.slice(0, -1),
        { role: 'user', content: [
          ...imgs.map((i) => ({ type: 'image', source: { type: 'base64', media_type: i.media_type, data: i.base64 } })),
          { type: 'text', text: lastText },
        ] },
      ]
      recent[recent.length - 1] = { role: 'user', content: `[${imgs.length}× foto] ${lastText}` }
    }

    if (!ANTHROPIC_API_KEY) {
      console.error('ai-public-agent: ANTHROPIC_API_KEY missing')
      return new Response(JSON.stringify({ error: agentMsg(lang, 'unavailable') }), {
        status: 503, headers: { ...CORS, 'Content-Type': 'application/json' },
      })
    }

    // Config + znalostní báze (FAQ/VOP/smlouva/GDPR/podmínky) paralelně. KB se drží v module cache s TTL.
    const [{ cfg, company, fleet, branches }, kb] = await Promise.all([loadConfig(), loadKnowledgeBase(sb, lang)])
    if (cfg.enabled === false) {
      return new Response(JSON.stringify({
        reply: agentMsg(lang, 'disabled', { phone: company.phone, email: company.email }),
      }), { headers: { ...CORS, 'Content-Type': 'application/json' } })
    }

    // page_context z widgetu — kde uživatel zrovna je (URL, typ stránky, moto_id, ...)
    const pageCtx = (body.page_context && typeof body.page_context === 'object')
      ? body.page_context as PageContext
      : null

    // Předplatné: živé tarify — jen když se na webu prodává; jinak platí pravidlo 46 (neprodávat, ceny neuvádět).
    // Přepínače kanálu (krypto, výbava, e-shop) se čtou živě; chyba = vše vypnuto (bezpečné chování).
    const [subBlock, flags] = await Promise.all([subscriptionPromptBlock(sb, 'web'), loadChannelFlags(sb, 'web')])
    const systemBlocks = buildWebSystemBlocks({
      lang, hintLang, cfg, company, fleet, branches, pageCtx, kb, subBlock, flags, supportsImages: body.supports_images === true,
    })
    // S adaptivním myšlením se thinking tokeny počítají do max_tokens — proto vyšší strop i floor,
    // ať zbyde prostor na myšlení i na samotnou odpověď (nízký limit by odpověď uřízl uprostřed).
    // Cap držíme na 8000, ať edge fn nenarazí na wall-clock limit a non-streaming fetch nevytimeoutuje.
    // Default 5000 (dřív 2048): thinking tokeny se počítají do max_tokens, takže nízký strop
    // usekával tabulky uprostřed řádku. Floor 2048 chrání i před příliš nízkou hodnotou z Velínu.
    const maxTokens = Math.min(Math.max(Number(cfg.max_tokens) || 5000, 2048), 8000)
    const { reply, toolUses } = await runClaudeLoop(apiRecent, systemBlocks, maxTokens, lang)

    const latency = Date.now() - startedAt
    let bookingCreated: string | undefined
    let bookingUrl: string | undefined
    for (const tu of toolUses) {
      const outcome = tu.name === 'create_booking_request' && (tu.result as Record<string, unknown>)?.success
        ? 'booking_created'
        : tu.name === 'redirect_to_booking' ? 'quote' : 'view'
      if (tu.name === 'create_booking_request') {
        const r = tu.result as Record<string, unknown>
        if (r?.success) {
          bookingCreated = String(r.booking_id || '')
          bookingUrl = String(r.payment_url || '')
        }
      }
      void logTraffic(tu.name, 200, latency, outcome, ip, ua, bookingCreated)
    }
    void logTraffic(null, 200, latency, bookingCreated ? 'booking_created' : 'view', ip, ua, bookingCreated)

    // Uložíme kompletní konverzaci včetně právě vygenerované assistant odpovědi.
    const fullConv = recent.concat([{ role: 'assistant', content: reply }])
    void persistConversation(
      sessionId, fullConv, lang, pageCtx, ip, ua,
      bookingCreated ? 'booking_created' : 'view',
      bookingCreated,
    )

    // 2026-10-11 bezpečnost: klientovi jen to, co widget používá (název toolu + URL přesměrování)
    const publicToolUses = toolUses.map((tu) => ({
      name: tu.name,
      result: tu.name === 'redirect_to_booking' && (tu.result as Record<string, unknown>)?.url
        ? { url: (tu.result as Record<string, unknown>).url } : undefined,
    }))
    return new Response(JSON.stringify({ reply, tool_uses: publicToolUses, booking_url: bookingUrl, session_id: sessionId }), {
      headers: { ...CORS, 'Content-Type': 'application/json' },
    })
  } catch (e) {
    void logTraffic(null, 500, Date.now() - startedAt, 'error', ip, ua)
    return new Response(JSON.stringify({ error: (e as Error).message }), {
      status: 500, headers: { ...CORS, 'Content-Type': 'application/json' },
    })
  }
})
