// ===== _shared/reasons/index.ts — srozumitelný důvod ke KAŽDÉMU kódu odmítnutí (zákazník 8 jazyků + obsluha česky) =====
// Edge funkce vracejí strojové kódy (`error` / `code`). Tento registr k nim přidává `message` (zákazník, v jeho
// jazyce) a `staff_message` (obsluha, česky: co se stalo a co s tím). Neznámý kód dostane obecný text + kód,
// takže žádné odmítnutí neskončí bez vysvětlení. Úplnost hlídá test _tests/reasons_coverage_test.ts.
import { CS, EN } from './customer-cs-en.ts'
import { DE, ES } from './customer-de-es.ts'
import { FR, NL } from './customer-fr-nl.ts'
import { PL, UK } from './customer-pl-uk.ts'
import { CODES_A } from './codes-a.ts'
import { CODES_B } from './codes-b.ts'
import { CODES_C } from './codes-c.ts'
import { CODES_D } from './codes-d.ts'
import { CODES_E } from './codes-e.ts'
import { DISCOUNT_FAMILIES as DF } from './customer-discount.ts'
import { SPEC_CS_A } from './specific-cs-a.ts'
import { SPEC_CS_B } from './specific-cs-b.ts'
import { SPEC_CS_C } from './specific-cs-c.ts'

export const REASON_LANGS = ['cs', 'en', 'de', 'es', 'fr', 'nl', 'pl', 'uk'] as const
export type ReasonLang = typeof REASON_LANGS[number]
export const FAMILY_TEXTS: Record<ReasonLang, Record<string, string>> = { cs: { ...CS, ...DF.cs }, en: { ...EN, ...DF.en }, de: { ...DE, ...DF.de },
  es: { ...ES, ...DF.es }, fr: { ...FR, ...DF.fr }, nl: { ...NL, ...DF.nl }, pl: { ...PL, ...DF.pl }, uk: { ...UK, ...DF.uk } }
export const REASON_CODES: Record<string, [string, string]> = { ...CODES_A, ...CODES_B, ...CODES_C, ...CODES_D, ...CODES_E }
export const SPECIFIC_CS: Record<string, string> = { ...SPEC_CS_A, ...SPEC_CS_B, ...SPEC_CS_C }

export function reasonLang(v: unknown): ReasonLang {
  const s = String(v || '').toLowerCase().slice(0, 2)
  if (s === 'ua') return 'uk'
  return (REASON_LANGS as readonly string[]).includes(s) ? s as ReasonLang : 'cs'
}

/** Kód z odpovědi: 'SUBAPPLY:sub_too_long' / 'sub_too_long: detail' → známý kód; jinak null. */
export function knownCode(raw: unknown): string | null {
  const s = String(raw ?? '').trim()
  if (!s) return null
  if (REASON_CODES[s]) return s
  const parts = s.split(':').map((p) => p.trim()).filter(Boolean)
  for (let i = parts.length - 1; i >= 0; i--) if (REASON_CODES[parts[i]]) return parts[i]
  return null
}

function fill(text: string, params?: Record<string, unknown> | null): string | null {
  let ok = true
  const out = text.replace(/\{(\w+)\}/g, (_m, k) => {
    const v = params?.[k]
    if (v == null || v === '') { ok = false; return '' }
    return String(v)
  })
  return ok ? out : null
}

export type Reason = { code: string; known: boolean; family: string; message: string; staff_message: string }

/** Vysvětlení kódu. `params` = pole odpovědi (plan_name, date, …) pro konkrétní českou větu. */
export function explain(raw: unknown, lang?: unknown, params?: Record<string, unknown> | null): Reason {
  const l = reasonLang(lang)
  const code = knownCode(raw)
  const shown = String(raw ?? '').trim().slice(0, 120) || 'unknown'
  if (!code) {
    return { code: shown, known: false, family: 'internal', message: `${FAMILY_TEXTS[l].internal} (${shown})`,
      staff_message: `Funkce vrátila kód „${shown}“, který není v registru důvodů (_shared/reasons). Podrobnosti hledejte v logu funkce a v debug_log; kód doplňte do registru.` }
  }
  const [family, staff] = REASON_CODES[code]
  let message = FAMILY_TEXTS[l][family] || FAMILY_TEXTS.cs[family] || FAMILY_TEXTS[l].internal
  if (l === 'cs' && SPECIFIC_CS[code]) message = fill(SPECIFIC_CS[code], params) || message
  return { code, known: true, family, message, staff_message: `${staff} [kód: ${code}]` }
}

/** Doplní do těla odpovědi `message` + `staff_message` (existující `message` nepřepisuje). Tělo bez kódu vrací beze změny. */
export function withReason<T extends Record<string, unknown>>(body: T, lang?: unknown): T {
  if (!body || typeof body !== 'object' || body.success === true || body.ok === true) return body
  const raw = body.code ?? body.error ?? body.reason
  if (typeof raw !== 'string' || !raw) return body
  const r = explain(raw, lang, body)
  const out: Record<string, unknown> = { ...body }
  if (typeof out.message !== 'string' || !out.message) out.message = r.message
  if (typeof out.staff_message !== 'string' || !out.staff_message) out.staff_message = r.staff_message
  return out as T
}
