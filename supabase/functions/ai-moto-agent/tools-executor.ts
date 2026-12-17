// ===== ai-moto-agent/tools-executor.ts =====
// Tool execution logic — database queries for each tool

import { contactHoursCs } from '../_shared/agent-knowledge/contact-hours.ts'
import { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { execPublicReadTool, PUBLIC_READ_TOOL_NAMES } from './public-tools.ts'
import { appChannel, type AgentChannel } from '../_shared/agent-knowledge/channel.ts'
import { execLiveTool } from '../_shared/agent-knowledge/live-tools-exec.ts'
import { kioskReleaseNote, pickupTimeLabel, pragueDateLabel, ssTime } from './booking-context.ts'
import { BOOKING_BRANCH_SELECT, preferBookingBranch } from './customer-branch.ts'
import { branchHasGate, markBookingsGate } from '../_shared/agent-knowledge/branch-gate.ts'
import { readManual } from '../_shared/manual-reader.ts'
import { GEAR_BOOKING_COLS, GEAR_BOOKING_TITLE_CS, gearItemsCs, isGearBooking, selectGearSafe } from '../_shared/agent-knowledge/gear-booking.ts'
import { getBundledManualText } from '../_shared/manual-texts/index.ts'

// Normalizace pro fuzzy hledání stroje: bez diakritiky, jen [a-z0-9] tokeny.
function normName(s: unknown): string {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim()
}

// Kolik tokenů dotazu sedí na název stroje. „v strom" musí najít „V-strom",
// „vstrom 650" taky (squash bez mezer); krátké tokeny (v, gs, x) jen jako celá slova.
function matchScore(qTokens: string[], name: string): number {
  const padded = ` ${name} `
  const squashed = name.replace(/ /g, '')
  let sc = 0
  for (const t of qTokens) {
    if (t.length <= 2 ? padded.includes(` ${t} `) : (name.includes(t) || squashed.includes(t.replace(/ /g, '')))) sc++
  }
  return sc
}

// Sjednoceno s ai-public-agent: skládá zobrazovaný název motorky a dedupuje
// značku, pokud ji `model` v DB už obsahuje (jinak „Benelli Benelli TRK 502 X").
function motoDisplayName(brand: string | null | undefined, model: string | null | undefined): string {
  const b = (brand || '').trim()
  const m = (model || '').trim()
  if (!b) return m
  if (!m) return b
  if (m.toLowerCase().startsWith(b.toLowerCase())) return m
  return `${b} ${m}`
}

// Pokyn k práci s návodem — model má návod přečíst KOMPLETNĚ a odpovědět z něj.
// Když přesnou odpověď nenajde, NEODbývá to vyhýbavou „návod to nepopisuje", ale
// odvodí ji z příbuzné části a/nebo se zákazníka doptá a potvrdí (viz zadání).
// Samotné stažení a parsování návodu dělá sdílený ../_shared/manual-reader.ts.
const MANUAL_INSTRUCTION =
  'Toto je text návodu k TÉTO konkrétní motorce — přečti si ho CELÝ a pozorně. ' +
  'Odpověď hledej v celém návodu, ne jen podle přesných slov dotazu: kontrolky, ' +
  'symboly a funkce bývají popsané i jinými výrazy (např. „červený klíč" = ' +
  'imobilizér / bezpečnostní systém; „vykřičník v trojúhelníku" = obecná porucha). ' +
  'Když přesný pojem v návodu doslova není, odvoď odpověď z odpovídající části ' +
  '(kontrolky na palubní desce, symboly, startování, imobilizér). Pokud si ani po ' +
  'přečtení celého návodu nejsi jistý, CO PŘESNĚ zákazník vidí, NEODbývej to ' +
  'vyhýbavou odpovědí typu „návod to přímo nepopisuje" — polož mu 1–2 konkrétní ' +
  'upřesňující otázky (kterou kontrolku přesně vidí, jakou má barvu a symbol, kdy ' +
  'svítí); zda smíš požádat o fotku budíků, určuje sekce FOTKY OD ZÁKAZNÍKA. ' +
  'Když návod velí „okamžitě zastavte / vyhledejte servis", NEpřenášej to na ' +
  'zákazníka doslova — přelož to podle sekce KALIBRACE ZÁVAŽNOSTI (uklidnit, ' +
  'jednoduché řešení, nahlásit technikům; zastavení jen u skutečně kritických ' +
  'příznaků). Vymyšlené technické údaje jsou zakázané; pokud informace v návodu ' +
  'opravdu není, řekni to jasně až PO doptání a nabídni kontakt na MotoGo24.'

export async function executeTool(
  toolName: string,
  input: Record<string, unknown>,
  supabaseAdmin: SupabaseClient,
  userId: string,
  lang = 'cs',
  // Kanál (platforma / verze appky) a klient s JWT zákazníka — nepovinné: agent zpráv ve Velínu je nemá.
  live: { ch?: AgentChannel; userSb?: SupabaseClient | null } = {},
): Promise<unknown> {
  // Živé nástroje sdílené s webem (get_knowledge, předplatné, platby, storno, kalendář poboček, Přidat kus)
  const liveRes = await execLiveTool(toolName, input, { sb: supabaseAdmin, ch: live.ch ?? appChannel(null), lang, userSb: live.userSb ?? null, userId: userId || null })
  if (liveRes !== undefined) return liveRes
  // Informační tooly převzaté z veřejného agenta (search/cena/FAQ/policies/…)
  if (PUBLIC_READ_TOOL_NAMES.has(toolName)) {
    const res = await execPublicReadTool(toolName, input, supabaseAdmin, lang)
    if (res !== undefined) return res
  }

  switch (toolName) {
    case 'get_active_booking': {
      // selectGearSafe: bez migrace 20261023a dotaz bez gear sloupců (motorky beze změny)
      const { data, error } = await selectGearSafe(`
          id, status, payment_status, start_date, end_date, pickup_time, return_time,
          total_price, extras_price, pickup_method, return_method, pickup_address, return_address,
          mileage_start, mileage_end, notes, booking_source,
          picked_up_at, handover_protocol_started_at, handover_protocol_filled_at,
          late_pickup_discount_amount, sos_replacement, ${GEAR_BOOKING_COLS},
          motorcycles!moto_id(
            id, model, brand, spz, engine_type, engine_cc, power_kw, power_hp,
            weight_kg, has_abs, has_asc, features, manual_url, manual_external_url, description,
            ideal_usage, category, fuel_tank_l, seat_height_mm, color, mileage,
            year, license_required, image_url, box_number, branch_id,
            branches!branch_id(id, name, address, city, phone, type, is_open, notes, gps_lat, gps_lng)
          ),
          ${BOOKING_BRANCH_SELECT}
        `, (c) => supabaseAdmin
        .from('bookings')
        .select(c)
        .eq('user_id', userId)
        .in('status', ['active', 'reserved'])
        .order('start_date', { ascending: false })
        .limit(10))

      if (error) return { error: error.message }
      if (!data || data.length === 0) return { message: 'Zákazník nemá žádnou aktivní ani nadcházející rezervaci.' }
      // Pobočka REZERVACE (bookings.branch_id) má přednost před aktuální pobočkou motorky.
      preferBookingBranch(data as Array<Record<string, unknown>>)
      // motorcycles.branches.has_gate = vjezdová brána (Velké Němčice) — jen příznak, NIKDY kód
      await markBookingsGate(supabaseAdmin, data as Array<Record<string, unknown>>)
      // Samoobsluha: uložené 23:59 vrácení = konec dne a 00:01 vyzvednutí = starší
      // rezervace „bez času“ — agent nesmí říct „přijďte v 00:01“. Zvolený čas
      // vyzvednutí (2026-10-01 večer) se ukazuje; se slevou za vyzvednutí od
      // 12:00 kiosk vydá až od 12:00 (kiosk_release).
      const rows = (data as Array<Record<string, unknown>>).map((b) => {
        const m = b.motorcycles as Record<string, unknown> | null
        const out: Record<string, unknown> = { ...b }
        // Výpůjčka JEN VÝBAVY (2026-10-23): bez motorky, pobočka z rezervace (gear_branch).
        if (isGearBooking(b)) {
          delete out.gear_branch
          return { ...out, gear_only: true, title: GEAR_BOOKING_TITLE_CS, gear_items: gearItemsCs(b), branch: b.gear_branch ?? null,
            gear_note: 'Výpůjčka JEN VÝBAVY bez motorky — žádná motorka, kóje, km ani SOS; kódy jen šatna (+ brána); doklady jen doklad totožnosti.' }
        }
        if (String(b.pickup_time || '').startsWith('00:01')) out.pickup_time = pickupTimeLabel(b)
        if (ssTime(m, b.return_method, b.return_address)) out.return_time = 'bez času — kdykoli během posledního dne 24/7 kódem (ve smlouvě 24:00)'
        const gate = kioskReleaseNote(b, m)
        if (gate) out.kiosk_release = gate
        return out
      })
      // Aktivní MOTORKA má přednost před aktivní výpůjčkou jen výbavy.
      const active = rows.find(b => b.status === 'active' && !isGearBooking(b)) || rows.find(b => b.status === 'active')
      if (active) return active
      if (rows.length > 1) return { multiple_bookings: rows, message: rows.some((b) => isGearBooking(b)) ? 'Zákazník má více rezervací (i výpůjčku výbavy bez motorky). Zeptej se, o kterou rezervaci jde.' : 'Zákazník má více rezervací. Zeptej se, o kterou motorku jde.' }
      return rows[0]
    }

    case 'get_access_status': {
      // Stav přístupových kódů + dokladů (NIKDY samotný kód — viz description).
      // Zdroj pravdy: branch_door_codes (is_active / sent_to_customer / withheld_reason
      // / valid_from / valid_until) + pobočka a kóje z motorcycles.
      const bid = typeof input.booking_id === 'string' ? input.booking_id : null
      const accessCols = `
          id, status, payment_status, start_date, end_date, booking_kind, branch_id,
          booking_branch:branches!branch_id(name, address, city, type, phone),
          motorcycles!moto_id(id, brand, model, box_number, branch_id,
            branches!branch_id(name, address, city, type, phone))
        `
      const { data: bks, error: bErr } = await selectGearSafe(accessCols, (c) => {
        const q = supabaseAdmin.from('bookings').select(c).eq('user_id', userId)
        return (bid ? q.eq('id', bid) : q.in('status', ['active', 'reserved'])).order('start_date', { ascending: true }).limit(5)
      })
      if (bErr) return { error: bErr.message }
      if (!bks || bks.length === 0) return { message: 'Zákazník nemá rezervaci, ke které by kódy existovaly.' }
      const bk = (bks.find(b => b.status === 'active' && !isGearBooking(b)) || bks.find(b => b.status === 'active') || bks[0]) as Record<string, unknown>
      const moto = bk.motorcycles as Record<string, unknown> | null
      // Výpůjčka JEN VÝBAVY: pobočka z rezervace, jediný kód = šatna (accessories) + brána.
      const gear = isGearBooking(bk)
      const branch = gear ? ((bk.booking_branch as Record<string, unknown> | null) || null) : ((moto?.branches as Record<string, unknown> | null) || null)

      const { data: codes, error: cErr } = await supabaseAdmin
        .from('branch_door_codes')
        .select('code_type, is_active, sent_to_customer, sent_at, withheld_reason, valid_from, valid_until')
        .eq('booking_id', bk.id)
        .eq('is_active', true)
      if (cErr) return { error: cErr.message }

      const rows = (codes || []) as Array<Record<string, unknown>>
      const withheld = rows.filter(c => c.sent_to_customer !== true)
      // Výdej až od 12:00 (sleva za vyzvednutí od 12:00, 20261001h) — zdroj pravdy
      // RPC _kiosk_release_at (service role); NULL / chyba = bez hradla.
      let releaseFrom: string | null = null
      try {
        const { data: rel, error: relErr } = await supabaseAdmin.rpc('_kiosk_release_at', { p_booking_id: bk.id })
        if (!relErr && rel) releaseFrom = String(rel)
      } catch { /* bez hradla */ }
      const gated = !!releaseFrom && Date.now() < new Date(releaseFrom).getTime()
      const gateNote = gated
        ? `VÝDEJ AŽ OD 12:00: rezervace má slevu 50 % na 1. den za vyzvednutí od 12:00 — kiosk vydá šatnu i motorku až ${pragueDateLabel(releaseFrom)} od 12:00 (kód zadaný dřív displej odmítne hláškou „Vyzvednutí až od 12:00“). Potřebuje-li motorku dřív: detail rezervace → „Upravit rezervaci“ → dřívější čas vyzvednutí → sleva zanikne, rozdíl doplatí a kód platí hned. `
        : ''
      // Vjezdová brána (Velké Němčice, 2026-10-04): jen PŘÍZNAK přes RPC branch_has_gate
      // (get_booking_gate_info tu nejde — stojí na auth.uid(), service role by dostal
      // has_gate=false). Kód schránky jde zákazníkovi se stejnou zprávou jako kód
      // motorky → „doručen“ = kód motorky odeslaný u rezervace reserved/active.
      const hasGate = await branchHasGate(supabaseAdmin, gear ? bk.branch_id : moto?.branch_id)
      const liveBk = bk.status === 'reserved' || bk.status === 'active'
      const gateDelivered = hasGate && liveBk
        && rows.some(c => c.code_type === (gear ? 'accessories' : 'motorcycle') && c.sent_to_customer === true)
      const gateSummary = !hasGate ? '' : gateDelivered
        ? ` Pobočka má VJEZDOVOU BRÁNU: kód schránky s klíčem od brány dostal zákazník spolu s ostatními kódy (pořadí ${gear ? 'brána → šatna' : 'brána → šatna → motorka'}) — najde ho ve zprávě s kódy v appce (Zprávy / detail rezervace), v e-mailu a SMS; číslice NIKDY neříkej.`
        : liveBk
          ? ` Pobočka má VJEZDOVOU BRÁNU: kód schránky s klíčem od brány zákazník dostane spolu s ${gear ? 'kódem šatny' : 'kódem motorky'} (zatím odeslaný není) — číslice NIKDY neříkej.`
          : ' Pobočka má VJEZDOVOU BRÁNU (kód schránky patří jen k platné rezervaci) — číslice NIKDY neříkej.'
      return {
        booking_id: bk.id,
        booking_status: bk.status,
        branch: branch ? { name: branch.name, address: [branch.address, branch.city].filter(Boolean).join(', '), type: branch.type, phone: branch.phone } : null,
        box_number: moto?.box_number ?? null,
        self_service: branch?.type === 'samoobslužná',
        ...(gear ? { gear_only: true, gear_note: 'Výpůjčka JEN VÝBAVY: k rezervaci patří jen kód šatny (+ u pobočky s bránou kód schránky); kód motorky ani kóje neexistují. Zadržení kódu = chybí platba nebo doklad totožnosti (fotky OP líc + rub nebo pasu, datum narození 18+) — ŘP se nepotřebuje.' } : {}),
        // ISO čas, od kdy kiosk rezervaci vydá (sleva za vyzvednutí od 12:00); null = bez omezení
        release_from: gated ? releaseFrom : null,
        // Brána se schránkou na klíč (jen příznak + stav doručení, NIKDY číslice)
        gate: { has_gate: hasGate, lockbox_code_delivered: gateDelivered },
        codes: rows.map(c => ({
          code_type: c.code_type,                    // motorcycle = kóje s motorkou, accessories = šatna s výbavou
          delivered: c.sent_to_customer === true,    // odeslán zákazníkovi (appka + mail + SMS/WhatsApp)
          sent_at: c.sent_at ?? null,
          withheld_reason: c.withheld_reason ?? null,
          valid_from: c.valid_from ?? null,
          valid_until: c.valid_until ?? null,
        })),
        summary: gateNote + (rows.length === 0
          ? 'K rezervaci zatím nejsou vygenerované žádné přístupové kódy (typicky nezaplacená rezervace nebo obslužná pobočka).'
          : withheld.length > 0
            ? `Kódy existují, ale ${withheld.length} z nich je ZADRŽENÝCH: ${withheld.map(c => c.withheld_reason || 'důvod neuveden').join('; ')}. Vysvětli zákazníkovi PŘESNĚ tenhle důvod a jak ho odstranit (${gear
              // Výpůjčka JEN VÝBAVY: jen doklad totožnosti + věk, ŘP se nepotřebuje
              ? 'doplnit, co chybí: fotky OP líc + rub nebo pasu (web: rezervace výbavy → „Nahrát doklad totožnosti“ / Upravit rezervaci) a datum narození (18+ k začátku výpůjčky) → kód šatny se uvolní automaticky; řidičák u výpůjčky výbavy NEPOTŘEBUJE, nechtěj ho'
              : 'doplnit v appce, co chybí: fotky OP líc + rub nebo pasu a ŘP líc + rub, v profilu datum narození (18+ k začátku pronájmu), platnost ŘP do konce pronájmu a skupinu ŘP pro motorku → kódy se uvolní automaticky'}; „Zákazníkovi není 18 let“ doplněním nevyřeší — ať volá +420 774 256 271).`
            : 'Všechny kódy jsou vydané a odeslané — zákazník je má v appce (detail rezervace / Zprávy), v e-mailu, SMS i WhatsApp.') + gateSummary,
        never_reveal: 'Samotné číslice kódu (ani kódu schránky s klíčem od brány) tool nevrací a agent je NIKDY nesděluje, nepotvrzuje ani neodhaduje.',
      }
    }

    case 'get_booking_history': {
      const limit = typeof input.limit === 'number' ? input.limit : 10
      const { data, error } = await selectGearSafe(`
          id, status, payment_status, start_date, end_date, total_price,
          pickup_method, return_method, mileage_start, mileage_end, rating, ${GEAR_BOOKING_COLS},
          motorcycles!moto_id(id, model, brand, category, engine_cc)
        `, (c) => supabaseAdmin
        .from('bookings')
        .select(c)
        .eq('user_id', userId)
        .order('start_date', { ascending: false })
        .limit(limit))

      if (error) return { error: error.message }
      if (!data || data.length === 0) return { message: 'Zákazník nemá žádné rezervace.' }
      // Výpůjčka JEN VÝBAVY → čitelný popisek místo motorky
      return (data as Array<Record<string, unknown>>).map((b) => isGearBooking(b)
        ? { ...b, gear_only: true, title: GEAR_BOOKING_TITLE_CS, gear_items: gearItemsCs(b) }
        : b)
    }

    case 'get_motorcycle_manual': {
      // Nejdřív najdi motorku, pak PŘEČTI její návod (PDF/web) — stejně jako
      // veřejný agent. `query` = co v návodu hledáš (tlak v pneu, druh oleje,
      // kontrolky, startování, režim jízdy, pojistky…); bez query vrátí (zkrácený)
      // celý text. Když návod chybí, vrátí specifikace motorky + upozornění.
      const MOTO_COLS = 'id, brand, model, year, category, engine_type, engine_cc, power_kw, power_hp, has_abs, has_asc, fuel_tank_l, seat_height_mm, weight_kg, features, manual_url, manual_external_url'
      const motoIdArg = input.motorcycle_id || input.moto_id // alias: public agent/page_context používají moto_id
      let moto: Record<string, unknown> | null = null

      if (motoIdArg) {
        const { data, error } = await supabaseAdmin.from('motorcycles').select(MOTO_COLS).eq('id', motoIdArg).limit(1)
        if (error) return { error: error.message }
        moto = (data?.[0] as Record<string, unknown>) || null
      } else if (input.brand || input.model) {
        // FUZZY hledání přes celou flotilu. Dřívější `ilike '%model%'` selhal na
        // interpunkci: zákazník napsal „v strom", DB má „Suzuki DL 650 V-strom"
        // → „Motorka nenalezena" → agent návod vůbec nečetl (reálný případ 26. 7.).
        const { data: all, error } = await supabaseAdmin.from('motorcycles').select(MOTO_COLS).limit(200)
        if (error) return { error: error.message }
        const qTokens = normName(`${input.brand || ''} ${input.model || ''}`).split(' ').filter(Boolean)
        const scored = ((all || []) as Array<Record<string, unknown>>)
          .map((m) => ({ m, sc: matchScore(qTokens, normName(`${m.brand} ${m.model} ${m.year || ''}`)) }))
          .filter((x) => x.sc > 0)
          .sort((a, b) => b.sc - a.sc)
        if (scored.length === 0) {
          return {
            message: 'Motorka nenalezena ve flotile MotoGo24.',
            fleet: ((all || []) as Array<Record<string, unknown>>).map((m) => motoDisplayName(m.brand as string, m.model as string)),
            instruction: 'Tohle je KOMPLETNÍ flotila. Zeptej se zákazníka, který z těchto strojů má — nenabízej varianty, které v seznamu nejsou.',
          }
        }
        // Víc strojů se stejným nejlepším skóre → nech agenta doptat se.
        const top = scored.filter((x) => x.sc === scored[0].sc)
        if (top.length > 1) {
          return {
            multiple_matches: top.map((x) => ({ id: x.m.id, name: motoDisplayName(x.m.brand as string, x.m.model as string) })),
            message: 'Popisu odpovídá víc strojů z flotily. Zeptej se zákazníka, který z nich má, a zavolej tool znovu s motorcycle_id.',
          }
        }
        moto = scored[0].m
      } else {
        return { error: 'Musíš zadat motorcycle_id nebo brand+model.' }
      }

      if (!moto) return { message: 'Motorka nenalezena.' }
      const query = typeof input.query === 'string' ? input.query.trim() : ''
      const manual = await readManual({
        modelName: motoDisplayName(moto.brand as string, moto.model as string),
        pdfUrl: moto.manual_url as string, extUrl: moto.manual_external_url as string,
        query, instruction: MANUAL_INSTRUCTION,
        cachedText: await getBundledManualText(moto.id as string) || undefined,
      })

      // Specs jsou NADŘAZENÉ (kW, ccm, ABS, hmotnost, výška sedla) — vracíme je
      // vždy spolu s návodem, aby agent mohl odpovědět i bez parsování PDF.
      return {
        specs: {
          model: motoDisplayName(moto.brand as string, moto.model as string),
          year: moto.year, category: moto.category,
          engine: `${moto.engine_type || '?'} ${moto.engine_cc || '?'}cc`,
          power: `${moto.power_kw || '?'}kW / ${moto.power_hp || '?'}hp`,
          has_abs: moto.has_abs, has_asc: moto.has_asc,
          fuel_tank_l: moto.fuel_tank_l, seat_height_mm: moto.seat_height_mm,
          weight_kg: moto.weight_kg, features: moto.features,
        },
        manual,
      }
    }

    case 'search_troubleshooting': {
      // Sanitizace: čárka/závorky/hvězdička v dotazu rozbíjejí syntaxi PostgREST .or()
      // filtru („brzda, kontrolka (žlutá)" → chyba → falešné prázdno). Nahradíme mezerou.
      const searchQuery = String(input.query || '').replace(/[,()*%]/g, ' ').replace(/\s+/g, ' ').trim()

      const { data: kbData, error: kbError } = await supabaseAdmin
        .from('motorcycle_knowledge_base')
        .select('*')
        .or(`title.ilike.%${searchQuery}%,content.ilike.%${searchQuery}%`)
        .limit(5)

      if (!kbError && kbData && kbData.length > 0) {
        return kbData
      }

      return {
        message: 'Tabulka motorcycle_knowledge_base neexistuje nebo neobsahuje relevantní data. Použij obecné diagnostické znalosti.',
        general_tips: {
          red_light: 'Červená kontrolka = STOP, vypněte motor. Možné příčiny: přehřátí, únik oleje, porucha elektroniky. -> SOS',
          oil_light: 'Zastavte, vypněte motor. Zkontrolujte hladinu oleje. Při podtečení NEJEĎTE. -> SOS',
          abs_light: 'Bliká = ABS dočasně deaktivováno. Zkuste restart. Trvale svítí = opatrně brzdění.',
          temperature: 'OKAMŽITĚ zastavte. Počkejte 15-20 min. NIKDY neotevírejte víčko na horký motor. -> SOS',
          wont_start: '1) Spojka stisknutá, 2) Neutrál, 3) Kill switch=RUN, 4) Stojan zasunutý, 5) Choke u karburátorů.',
          flat_tire: 'Snižte rychlost, nebrzděte prudce, zastavte u krajnice. NEJEĎTE dál. -> SOS',
          oil_leak: 'ZASTAVTE OKAMŽITĚ, vypněte motor. -> SOS',
          battery_low: 'Pod 12V omezte spotřebu. Jumpstart: + na +, - na kostru. -> SOS',
          fuel_reserve: 'Rezerva 2-4 L, dojezd cca 30-80 km. Tankujte Natural 95/98.',
          rain_riding: 'Rain mód, snížená rychlost, zvětšené rozestupy, pozor na kanály a listy.',
          emergency_contact: `MotoGo24: SOS tlačítko v aplikaci (kdykoli); ${contactHoursCs('+420 774 256 271')}; info@motogo24.cz`,
        },
      }
    }

    case 'get_fleet_overview': {
      // Ceny: reálný ceník je per den v týdnu (price_mon..sun) — dřívější price_weekday/
      // price_weekend jsou zastaralé sloupce a neodpovídaly skutečné ceně. Vracíme jen
      // orientační min_price_kc + pokyn použít calculate_price pro přesnou cenu termínu.
      const { data, error } = await supabaseAdmin
        .from('motorcycles')
        .select('id, brand, model, category, engine_cc, engine_type, power_kw, power_hp, has_abs, has_asc, license_required, seat_height_mm, weight_kg, fuel_tank_l, price_mon, price_tue, price_wed, price_thu, price_fri, price_sat, price_sun, image_url')
        .eq('status', 'active')
        .order('brand')

      if (error) return { error: error.message }
      if (!data || data.length === 0) return { message: 'Žádné aktivní motorky ve flotile.' }
      const DAY_KEYS = ['price_mon','price_tue','price_wed','price_thu','price_fri','price_sat','price_sun']
      return {
        notice: 'Ceník je dle dne v týdnu — min_price_kc je jen NEJLEVNĚJŠÍ den pro orientaci. Přesnou cenu pro konkrétní termín VŽDY spočítej přes calculate_price, nikdy ji neodvozuj z min_price_kc.',
        motorcycles: (data as Array<Record<string, unknown>>).map((m) => {
          const ps = DAY_KEYS.map((k) => Number(m[k] || 0)).filter((v) => v > 0)
          return {
            id: m.id, name: motoDisplayName(m.brand as string, m.model as string),
            brand: m.brand, model: m.model, category: m.category,
            engine_cc: m.engine_cc, engine_type: m.engine_type,
            power_kw: m.power_kw, power_hp: m.power_hp,
            has_abs: m.has_abs, has_asc: m.has_asc,
            license: m.license_required, seat_height_mm: m.seat_height_mm,
            weight_kg: m.weight_kg, fuel_tank_l: m.fuel_tank_l,
            min_price_kc: ps.length ? Math.min(...ps) : null,
            image_url: m.image_url,
          }
        }),
      }
    }

    default:
      return { error: `Neznámý nástroj: ${toolName}` }
  }
}
