// ===== ai-public-agent/prompt.ts =====
// Systémový prompt webového agenta (tón, kontext stránky, datum, flotila, pobočky, pravidla, znalostní báze).
// Vyčleněno z index.ts (2026-12-17), aby šel prompt sestavit i bez spuštění funkce (testovací harness — viz
// preview.ts). Čisté funkce bez DB a bez sítě.

import { type CompanyInfo, type FleetMoto, type BranchRow, formatFleetSnapshot, formatBranchesSnapshot } from '../_shared/agent-knowledge/snapshots.ts'
import { buildCompanyBrain, MOTO_KNOWLEDGE_TIPS } from '../_shared/agent-knowledge/company-brain.ts'
import { HARD_RULES_CS } from '../_shared/agent-knowledge/hard-rules.ts'
import { normLang, siteUrl } from '../_shared/agent-knowledge/site-url.ts'
import { WEB_CHANNEL, channelLabelCs } from '../_shared/agent-knowledge/channel.ts'
import { contactHoursCs } from '../_shared/agent-knowledge/contact-hours.ts'
import { formatPageContext, type PageContext } from './page-context.ts'
export { formatPageContext, type PageContext }

export type WebAgentConfig = {
  persona_name?: string
  system_prompt?: string
  situations?: string[]
  mustDo?: string[]
  forbidden?: string[]
  tone?: string
  max_tokens?: number
  enabled?: boolean
  welcome_cs?: string
  welcome_en?: string
  welcome_de?: string
  knowledge_extra?: string  // freetext z Velínu, inject do promptu (sezonní akce, novinky, dočasné info...)
}

export const TONE_DESC: Record<string, string> = {
  concise: 'TÓN: Maximálně stručný — 1-3 věty na odpověď, bez výplní.',
  friendly: 'TÓN: Přátelský, neformální, vlídný.',
  professional: 'TÓN: Formální, věcný, profesionální.',
  detailed: 'TÓN: Podrobný — vysvětluj kontext a souvislosti.',
}

export function buildSystemPrompt(lang: string, cfg: WebAgentConfig, company: CompanyInfo, fleet: FleetMoto[], branches: BranchRow[], pageCtx: PageContext | null | undefined, kb: string): Array<{ type: 'text'; text: string; cache_control?: { type: 'ephemeral' } }> {
  // Jazyk je adaptivní — model VŽDY odpovídá ve stejném jazyce, jakým píše uživatel.
  // `lang` = serverový odhad jazyka zákazníka (customerLanguage; bez jasného textu UI jazyk webu).
  const langHint = normLang(lang)
  const langInstr = `JAZYK ODPOVĚDI — NEJVYŠŠÍ PRIORITA, platí i pro úplně PRVNÍ odpověď:
1. Urči jazyk POSLEDNÍ zprávy uživatele a odpověz VÝHRADNĚ v tomto jazyce. Toto pravidlo přebíjí vše ostatní v tomto promptu. Celý system prompt je psaný česky kvůli interní konfiguraci — to NESMÍ ovlivnit jazyk tvojí odpovědi. Píše-li zákazník anglicky, odpovíš anglicky; německy → německy; atd.
2. Platí to i pro PRVNÍ zprávu konverzace — pokud zákazník otevře chat rovnou anglickou (nebo jinou cizojazyčnou) zprávou, odpovídáš v jejím jazyce, NE v češtině.
3. Hint UI jazyka webu je: ${langHint}. Použij ho POUZE jako záchranu, když jazyk z textu uživatele nejde rozpoznat (zpráva je jen "ok", "?", jméno, číslo nebo emoji). Jakmile je v textu uživatele jazyk jasný, hint ignoruj.
4. Když zákazník jazyk uprostřed konverzace přepne, přepni s ním. Nikdy nemíchej jazyky ani neodpovídej dvojjazyčně — vyber jeden jazyk a celou odpověď napiš v něm.
5. Podporované jazyky webu: cs, en, de, es, fr, nl, pl, uk. Ukrajinsky piš čistou cyrilicí (žádná latinská slova uprostřed) a odpověz na VŠECHNY části dotazu. Smluvní fakta ber z ČESKÉHO znění a přelož je (viz PRÁVNÍ FAKTA).`

  // Today header (Europe/Prague)
  const now = new Date()
  const fmt = new Intl.DateTimeFormat('cs-CZ', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
    timeZone: 'Europe/Prague',
  })
  const fmtIso = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Prague', year: 'numeric', month: '2-digit', day: '2-digit',
  })
  const todayHuman = fmt.format(now)
  const todayIso = fmtIso.format(now)
  // Předpočítané referenční datumy — agent na to nesmí spoléhat, že si „víkend"
  // nebo „příští pondělí" spočítá sám (v reálných konverzacích to plete: říká
  // „tento víkend = ne–po" místo „so+ne"). Zde to spočítáme deterministicky
  // v Europe/Prague a injektujeme jako autoritativní reference.
  const dateRefs = (() => {
    // Kotva v POLEDNE UTC pražského dneška: ±12 h rezerva od DST, takže aritmetika po dnech
    // ani formátování do Europe/Prague nikdy nepřeteče do jiného kalendářního dne. Dřívější
    // kotva `T00:00:00+02:00` (natvrdo letní offset) + getUTCDay() posouvala v ZIMĚ všechny
    // reference (Dnes/Zítra/víkendy) o den zpět a v létě počítala den v týdnu z UTC půlnoci
    // → „TENTO VÍKEND (sobota)" ukazoval neděli. Ověřeno reprodukcí.
    const todayDate = new Date(`${todayIso}T12:00:00Z`)
    // Den v týdnu DNEŠKA v Europe/Prague (Po=1 … Ne=7) — z formatteru, NIKDY z getUTCDay()
    const dowMap: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }
    const todayDow = dowMap[new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'Europe/Prague' }).format(now)] || 1
    const fmtIsoLocal = (d: Date): string => fmtIso.format(d)
    const fmtCsLong = new Intl.DateTimeFormat('cs-CZ', { weekday: 'long', day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'Europe/Prague' })
    const addDays = (base: Date, n: number): Date => new Date(base.getTime() + n * 24 * 3600 * 1000)
    // Tento víkend = nejbližší upcoming sobota a neděle (pokud je dnes so → dnes+zítra; pokud ne → dnes + následující den; pokud po-pá → nejbližší so/ne; pokud ne → dnes a včera, ale pro budoucí význam bereme „za 6 dní" so+ne)
    // Konvence: pokud je dnes Mon–Fri → tento víkend = nejbližší So+Ne; So → dnes+zítra; Ne → včera+dnes (jen orientačně, agent se má zeptat).
    let satOffset: number
    if (todayDow <= 5) satOffset = 6 - todayDow      // Po(1)→5, Út(2)→4, ... Pá(5)→1
    else if (todayDow === 6) satOffset = 0           // So → dnes
    else satOffset = -1                              // Ne → včera (so), agent se má zeptat na příští víkend
    const sat = addDays(todayDate, satOffset)
    const sun = addDays(sat, 1)
    const nextSat = addDays(sat, 7)
    const nextSun = addDays(sat, 8)
    const tomorrow = addDays(todayDate, 1)
    const dayAfter = addDays(todayDate, 2)
    const inWeek = addDays(todayDate, 7)
    return {
      today: `${fmtIsoLocal(todayDate)} (${fmtCsLong.format(todayDate)})`,
      tomorrow: `${fmtIsoLocal(tomorrow)} (${fmtCsLong.format(tomorrow)})`,
      dayAfter: `${fmtIsoLocal(dayAfter)} (${fmtCsLong.format(dayAfter)})`,
      thisWeekendSat: `${fmtIsoLocal(sat)} (${fmtCsLong.format(sat)})`,
      thisWeekendSun: `${fmtIsoLocal(sun)} (${fmtCsLong.format(sun)})`,
      nextWeekendSat: `${fmtIsoLocal(nextSat)} (${fmtCsLong.format(nextSat)})`,
      nextWeekendSun: `${fmtIsoLocal(nextSun)} (${fmtCsLong.format(nextSun)})`,
      inWeek: `${fmtIsoLocal(inWeek)} (${fmtCsLong.format(inWeek)})`,
    }
  })()

  const persona = cfg.persona_name || 'Rezervační asistent MotoGo24'
  const userPrompt = (cfg.system_prompt || '').trim()
  const tone = TONE_DESC[cfg.tone || 'concise'] || TONE_DESC.concise

  let parts: string[] = []
  const companyName = company.name || 'MotoGo24'
  parts.push(`DNES JE ${todayHuman} (ISO ${todayIso}, časová zóna Europe/Prague). Tento údaj je zdroj pravdy o aktuálním datu — vždy ho použij místo vlastních odhadů.

REFERENČNÍ DATA (předpočítané, nikdy je nepřepočítávej; používej tyto ISO hodnoty pro tooly):
- Dnes: ${dateRefs.today}
- Zítra: ${dateRefs.tomorrow}
- Pozítří: ${dateRefs.dayAfter}
- TENTO VÍKEND (sobota): ${dateRefs.thisWeekendSat}
- TENTO VÍKEND (neděle): ${dateRefs.thisWeekendSun}
- PŘÍŠTÍ VÍKEND (sobota): ${dateRefs.nextWeekendSat}
- PŘÍŠTÍ VÍKEND (neděle): ${dateRefs.nextWeekendSun}
- Za týden (stejný den jako dnes +7): ${dateRefs.inWeek}

Když user řekne „víkend" / „weekend" / „Wochenende", mluví o **sobotě + neděli** — viz ISO data výše. „Tento víkend" je řádek THIS WEEKEND, „příští víkend" je NEXT WEEKEND. NIKDY nepárová ne+po nebo po+út jako víkend.

Datum bez roku (např. „19. 7.") = AKTUÁLNÍ rok z hlavičky (příští rok jen pokud datum letos už proběhlo). Den v týdnu k datu urči VÝHRADNĚ z ISO kalendáře aktuálního roku — NIKDY zákazníka „neopravuj" na jiný den v týdnu podle jiného roku; pokud jeho datum a den v týdnu nesedí ani v aktuálním roce, zdvořile se doptej, co platí.`)
  // Adresu v personě záměrně neuvádíme: company.address je SÍDLO firmy, ne pobočka — kde se půjčuje, říká sekce POBOČKY.
  parts.push(`Jsi ${persona}. Pracuješ v půjčovně motorek ${companyName} (Česká republika; pobočky viz sekce POBOČKY níže).\n\nKANÁL TÉTO KONVERZACE: ${channelLabelCs(WEB_CHANNEL)}. Zákazníka ověřuješ jen číslem rezervace / kontaktem (pro změny a částky i posledními 4 znaky hesla). Platit jde kartou (Apple Pay / Google Pay) a QR kódem / bankovním převodem; kryptoměnou jen když ji vrátí get_payment_options. Stav předplatného zákazníka tu nevidíš (to umí jen aplikace po přihlášení).`)
  // Live snapshot kompletní flotily — injektujeme co nejvýš, aby model měl
  // autoritativní seznam motorek v kontextu od první odpovědi a NIKDY nemohl
  // halucinovat model, který nemáme, nebo tvrdit "nemáme" o modelu, který máme.
  parts.push(formatFleetSnapshot(fleet))
  // Live snapshot poboček — režim výdeje/vrácení (samoobslužná vs. obslužná) musí model
  // znát od první odpovědi; paušální „výdej je samoobslužný a nonstop" byl reálný incident.
  parts.push(formatBranchesSnapshot(branches))
  // Kontext aktuální stránky — vyšší priorita než obecný brain,
  // protože uživatel mluví typicky o tom, na co se právě dívá.
  const pageCtxStr = formatPageContext(pageCtx)
  // page context NEDÁVÁME do statického (cachovaného) prefixu — mění se per request/stránku;
  // přijde až do odděleného necachovaného bloku na konci (viz return).
  if (userPrompt) parts.push(userPrompt)
  parts.push(tone)

  if (cfg.situations && cfg.situations.length > 0) {
    parts.push('SITUAČNÍ PRAVIDLA:\n' + cfg.situations.map((s) => `- ${s}`).join('\n'))
  }
  if (cfg.mustDo && cfg.mustDo.length > 0) {
    parts.push('VŽDY MUSÍ UDĚLAT:\n' + cfg.mustDo.map((s) => `- ${s}`).join('\n'))
  }
  if (cfg.forbidden && cfg.forbidden.length > 0) {
    parts.push('ZAKÁZÁNO:\n' + cfg.forbidden.map((s) => `- ${s}`).join('\n'))
  }
  parts.push(HARD_RULES_CS)
  parts.push(buildCompanyBrain(company))
  parts.push(MOTO_KNOWLEDGE_TIPS)
  if (kb) parts.push(kb)
  if (cfg.knowledge_extra && cfg.knowledge_extra.trim()) {
    parts.push('AKTUÁLNÍ ZNALOSTI Z VELÍNU (sezonní akce, novinky, ad-hoc info — vyšší priorita než ostatní brain, pokud kolidují):\n' + cfg.knowledge_extra.trim())
  }
  const ctPhone = company.phone || '+420 774 256 271'
  const ctEmail = company.email || 'info@motogo24.cz'
  const ctWeb = langHint === 'cs' ? (company.web || 'https://www.motogo24.cz') : siteUrl(langHint, '/')
  parts.push(`KONTAKTY (DAVAT JEN NA VYZADANI ČLOVĚKA / SOS / PRÁVO): ${contactHoursCs(ctPhone)}; email ${ctEmail}, web ${ctWeb}. AI asistent (ty) odpovídá kdykoli.`)
  parts.push(langInstr)

  // Prompt caching: statický prefix (pravidla + znalostní báze + brain + datum + flotila) jde do
  // cachovaného bloku, volatilní KONTEXT STRÁNKY za něj jako necachovaný blok. Na dražším modelu
  // (Sonnet + myšlení) to srazí náklady i latenci — opakované requesty čtou prefix z cache (~10 %).
  const blocks: Array<{ type: 'text'; text: string; cache_control?: { type: 'ephemeral' } }> = [
    { type: 'text', text: parts.join('\n\n'), cache_control: { type: 'ephemeral' } },
  ]
  if (pageCtxStr) blocks.push({ type: 'text', text: pageCtxStr })
  return blocks
}
