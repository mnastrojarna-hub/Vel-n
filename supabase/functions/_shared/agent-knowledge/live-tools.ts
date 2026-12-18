// ===== _shared/agent-knowledge/live-tools.ts =====
// Živé nástroje a get_knowledge sdílené webovým agentem, agentem v aplikaci i agentem zpráv ve Velínu
// (2026-12-17). Definice + rozcestník; provedení v live-tools-exec.ts a live-tools-booking.ts.
// Zásada: ČÍSLA A ZAPNUTOST NIKDY Z HLAVY — vše se čte z existujících RPC / tabulek. Chybí-li RPC, tabulka nebo
// sloupec (SQL ještě nenasazené), nástroj vrátí neutrální výsledek a agent se chová jako dosud.

import type { AgentChannel } from './channel.ts'

// deno-lint-ignore no-explicit-any
type Sb = any
type Row = Record<string, unknown>

/** Ověření rezervace pro nástroje nad konkrétní rezervací. `full` = smí se sdělit VS, částky a platební údaje. */
export type BookingAccess = { id?: string; full?: boolean; error?: string }

export type LiveCtx = {
  /** service-role klient (čtení veřejných / vlastních ověřených dat) */
  sb: Sb
  ch: AgentChannel
  lang: string
  /** klient s JWT přihlášeného zákazníka (jen aplikace) — RPC vázané na auth.uid() */
  userSb?: Sb | null
  /** ID přihlášeného zákazníka (aplikace) nebo zákazníka vlákna (agent zpráv ve Velínu) */
  userId?: string | null
  /** Web: přeloží číslo rezervace + (volitelně) kontakt a heslo na ověřený přístup. */
  resolveBooking?: (args: Row) => Promise<BookingAccess>
}

export const KNOWLEDGE_TOPICS = ['payments', 'subscription', 'operator', 'swap_sos', 'self_service', 'gear_rental', 'emails', 'loyalty', 'guide_web', 'guide_app'] as const
export type KnowledgeTopic = typeof KNOWLEDGE_TOPICS[number]

export const GET_KNOWLEDGE_TOOL = {
  name: 'get_knowledge',
  description: 'ZNALOST K TÉMATU — závazný text „jak to funguje“ + živý stav přepínačů pro tento kanál. Zavolej VŽDY, než zákazníkovi vysvětlíš některé z témat: payments (karta, QR / převod, kryptoměna, lhůty, špatný VS, vratky), subscription (předplatné — pravidla, čerpání, platby, obnovení, odstoupení), operator (kdo půjčovnu provozuje, IČO, sídlo × pobočka, DPH, starší doklady), swap_sos (výměna motorky uprostřed rezervace, SOS, náhradní motorka, vozík, zima), self_service (samoobslužná pobočka krok za krokem + výjimky + brána), gear_rental (výpůjčka jen výbavy, Přidat kus, slevy), emails (mapa e-mailů a zpráv), loyalty (věrnostní program / rank — úrovně, slevy, body, žebříček), guide_web (průvodce webem krok za krokem — přesné názvy tlačítek a stránek: rezervace, Upravit rezervaci, půjčení oblečení, poukaz, předplatné), guide_app (průvodce aplikací — kde jsou kódy, doklady, platba, faktury, zprávy, SOS, rank). Čísla (ceny, limity, lhůty z Velína) v textu NEJSOU — ta vrací živé nástroje.',
  input_schema: {
    type: 'object' as const,
    properties: { topic: { type: 'string', enum: [...KNOWLEDGE_TOPICS], description: 'Téma.' } },
    required: ['topic'],
  },
}

const BOOKING_REF_WEB = {
  booking_id: { type: 'string', description: 'Číslo rezervace #XXXXXXXX nebo UUID.' },
  contact: { type: 'string', description: 'E-mail nebo telefon z rezervace — jen s password_last4 (plné ověření: VS, částky).' },
  password_last4: { type: 'string', description: 'Poslední 4 znaky hesla k rezervaci (plné ověření).' },
}
const BOOKING_REF_APP = { booking_id: { type: 'string', description: 'UUID rezervace přihlášeného zákazníka (z get_active_booking / kontextu).' } }

/** Definice živých nástrojů pro kanál (web × aplikace). */
export function liveToolDefs(kind: 'web' | 'app'): Array<{ name: string; description: string; input_schema: Row }> {
  const ref = kind === 'web' ? BOOKING_REF_WEB : BOOKING_REF_APP
  const refNote = kind === 'web'
    ? ' Jen číslem rezervace vrátí STAV bez částek a variabilního symbolu; s kontaktem + posledními 4 znaky hesla i částky a platební údaje.'
    : ' Jen pro vlastní rezervaci přihlášeného zákazníka.'
  const defs: Array<{ name: string; description: string; input_schema: Row }> = [
    GET_KNOWLEDGE_TOOL,
    {
      name: 'get_subscription_info',
      description: 'PŘEDPLATNÉ — živá nabídka pro tento kanál: zda se prodává (`sales_open`), tarify, ceny, limity (délka výpůjčky, pauza, maximální počet nadcházejících rezervací najednou), pobočky, sazby přistavení, lhůty (odstoupení, obnovení, pozdní zrušení) a kroky při neplacení. `sales_open=false` → předplatné NEPRODÁVEJ a ceny neuváděj (pokyn je ve výsledku). Volej před každou odpovědí o cenách / pravidlech předplatného.',
      input_schema: { type: 'object', properties: {} },
    },
    {
      name: 'get_payment_options',
      description: 'ZPŮSOBY PLATBY dostupné PRÁVĚ TEĎ v tomto kanálu: karta, Apple Pay / Google Pay, QR / převod (zda ho tento kanál nabízí a s jakými lhůtami) a kryptoměna (zda je zapnutá, které mince a sítě, minimum, platnost kurzu). Volej před odpovědí „čím jde platit“ / „jde platit kryptem / převodem“ / „do kdy musím zaplatit“. Dostupnost ani lhůtu neříkej z hlavy. Mince jmenuj jen z výsledku.',
      input_schema: { type: 'object', properties: {} },
    },
    {
      name: 'get_branch_calendar',
      description: 'ZAVŘENÉ DNY POBOČEK (zavírací období z Velína) — jediný zdroj pro otázky „půjčujete v zimě / kdy máte zavřeno / od kdy sezóna“. Bez parametrů vrátí všechna nadcházející zavřená období; s `branch_id` + `start_date` + `end_date` ověří konkrétní termín. Žádné období = pobočka je otevřená. Vrací i doporučení pro zimní termíny.',
      input_schema: { type: 'object', properties: {
        branch_id: { type: 'string', description: 'UUID pobočky (volitelné).' },
        start_date: { type: 'string', description: 'YYYY-MM-DD (volitelné).' },
        end_date: { type: 'string', description: 'YYYY-MM-DD (volitelné).' },
      } },
    },
    {
      name: 'get_cancel_terms',
      description: 'STORNO — kolik se vrátí při zrušení KONKRÉTNÍ rezervace teď: procento, částka, zda je storno zdarma a proč (`reason`: subscriber = předplatitel před převzetím motorky, bands = běžná pásma vč. stropu po posunu). Počítá server — nikdy z hlavy.' + (kind === 'web' ? ' Vyžaduje plné ověření (kontakt + poslední 4 znaky hesla); bez něj vrátí jen pokyn použít obecné podmínky.' : refNote),
      input_schema: { type: 'object', properties: ref, required: ['booking_id'] },
    },
    {
      name: 'get_booking_payment_state',
      description: 'STAV PLATBY rezervace: čím se platí (karta / QR-převod / kryptoměna), zda je zaplaceno, čekající platba převodem (lhůta, stav; variabilní symbol a částka jen po plném ověření), čekající platba kryptoměnou (stav pending / detected / review, mince, konec platnosti — NIKDY adresa), čekající doplatek úpravy, stav vratky (i vratka kryptoměnou čekající na adresu).' + refNote,
      input_schema: { type: 'object', properties: ref, required: ['booking_id'] },
    },
  ]
  if (kind === 'app') {
    defs.push(
      {
        name: 'get_my_subscription',
        description: 'MOJE PŘEDPLATNÉ — stav předplatného přihlášeného zákazníka: zda nějaké má, tarif, stav, zaplaceno do, další platba, dluh, od kdy lze čerpat, lhůta pro odstoupení, automatické obnovení, možnosti (vyšší tarif, přechod na měsíční úhradu), výpůjčky z předplatného a platby. Volej při jakémkoli dotazu na JEHO předplatné.',
        input_schema: { type: 'object', properties: {} },
      },
      {
        name: 'check_subscription_booking',
        description: 'OVĚŘ, zda předplatné zákazníka pokryje výpůjčku motorky v termínu (nic nezakládá): vrátí ok / kód odmítnutí + hotovou větu pro zákazníka (`message`), limit dní, dny navíc a jejich cenu, nejbližší možný termín.',
        input_schema: { type: 'object', properties: {
          moto_id: { type: 'string', description: 'UUID motorky (ze search_motorcycles / get_fleet_overview).' },
          start_date: { type: 'string', description: 'YYYY-MM-DD' },
          end_date: { type: 'string', description: 'YYYY-MM-DD (včetně)' },
          exclude_booking_id: { type: 'string', description: 'UUID upravované rezervace (volitelné).' },
        }, required: ['moto_id', 'start_date', 'end_date'] },
      },
      {
        name: 'get_gear_add_options',
        description: 'PŘIDAT KUS do výpůjčky JEN VÝBAVY: které druhy a velikosti jde k rezervaci přidat a za kolik (doplatek), nebo proč to nejde. Nic nepřidává — zákazník to udělá v úpravě výpůjčky.',
        input_schema: { type: 'object', properties: BOOKING_REF_APP, required: ['booking_id'] },
      },
    )
  }
  return defs
}

export const LIVE_TOOL_NAMES = new Set(liveToolDefs('app').map((t) => t.name))
