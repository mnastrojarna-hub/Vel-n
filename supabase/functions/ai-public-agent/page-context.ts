// ===== ai-public-agent/page-context.ts =====
// Kontext stránky, na které zákazník chat otevřel (URL, typ stránky, motorka, filtry katalogu, označený text).
// Vyčleněno z index.ts (2026-12-17) beze změny obsahu. Čisté funkce bez DB a bez sítě.

import { canonicalPath } from '../_shared/agent-knowledge/site-url.ts'

// ============================================================================
// Page context (kde uživatel zrovna je na webu)
// ============================================================================
export type PageContext = {
  url?: string
  path?: string
  type?: string  // home, moto_detail, katalog, shop, shop_detail, blog, blog_detail, faq, kontakt, ...
  title?: string
  h1?: string
  moto_id?: string | null
  slug?: string | null
  selection?: string  // text, který má uživatel označený v okně
  extra?: Record<string, unknown> | null  // co stránka sama vystaví (window.MOTOGO_PAGE_CTX)
  canonical_path?: string  // česká (kanonická) cesta — widget ji odvodí z lokalizovaného slugu
  currency?: { code?: string; rate?: number } | null  // zobrazená měna webu (EUR/PLN) + kurz ČNB (Kč za 1 jednotku)
}

// Typ stránky z kanonické (české) cesty — pojistka pro starší widget, který typ poznal jen
// z českých adres (na motogo24.com /catalog, /contact… → 'other', audit i18n AI-12).
function pageTypeFromPath(path: string): string {
  const p = canonicalPath(path)
  if (/^\/katalog\/[0-9a-f-]{36}$/i.test(p)) return 'moto_detail'
  if (p === '/katalog' || p.startsWith('/katalog/')) return 'katalog'
  if (p === '/') return 'home'
  if (p === '/eshop') return 'shop'
  if (p.startsWith('/eshop/')) return 'shop_detail'
  if (p === '/blog') return 'blog'
  if (p.startsWith('/blog/')) return 'blog_detail'
  if (p === '/jak-pujcit/faq') return 'faq'
  if (p.startsWith('/jak-pujcit')) return 'jak_pujcit'
  const map: Record<string, string> = {
    '/kontakt': 'kontakt', '/pujcovna-motorek': 'pujcovna', '/partneri': 'partneri', '/poukazy': 'poukazy',
    '/koupit-darkovy-poukaz': 'poukazy_objednat', '/rezervace': 'rezervace', '/potvrzeni': 'potvrzeni',
    '/upravit-rezervaci': 'upravit_rezervaci', '/pobocky': 'pobocky', '/pujceni-obleceni': 'pujceni_obleceni',
  }
  return map[p] || (p.startsWith('/pobocky/') ? 'pobocka_detail' : p.startsWith('/dokumenty/') ? 'dokument' : 'other')
}

function trimStr(v: unknown, max: number): string {
  if (typeof v !== 'string') return ''
  return v.replace(/\s+/g, ' ').trim().slice(0, max)
}

// Rozparsuje aktivní filtry z URL výpisu katalogu (/katalog?q=...&kategorie=...&ridicak=...&jezdci=...).
// Web tyhle filtry NEVYSTAVUJE přes window.MOTOGO_PAGE_CTX, posílá je jen v query stringu URL —
// bez tohoto parsování agent filtry „nevidí" a začne si domýšlet (např. že „nic nemáme" nebo
// dokonce halucinuje kategorii, kterou nenabízíme). Vrací human-readable řádky.
function describeKatalogFilters(url: string, path: string): string[] {
  const out: string[] = []
  try {
    const base = (url && /^https?:\/\//.test(url)) ? url : `https://www.motogo24.cz${path || ''}`
    const q = new URL(base).searchParams
    const katLabel: Record<string, string> = {
      cestovni: 'cestovní', naked: 'naked', supermoto: 'supermoto', detske: 'dětské',
      scootery: 'skútry', sportovni: 'sportovní', chopper: 'chopper', ostatni: 'ostatní',
    }
    const pairs: Array<[string, string]> = []
    const text = (q.get('q') || '').trim()
    if (text) pairs.push(['hledaný text', text])
    const kat = (q.get('kategorie') || '').trim()
    if (kat) pairs.push(['kategorie', katLabel[kat] || kat])
    const rid = (q.get('ridicak') || '').trim()
    if (rid) pairs.push(['skupina ŘP', rid])
    const jezdci = (q.get('jezdci') || '').trim()
    if (jezdci && jezdci !== '0') pairs.push(['počet jezdců', jezdci])
    for (const [k, v] of pairs) out.push(`  • ${k}: ${v}`)
  } catch { /* ignore — bez filtrů jen vynecháme blok */ }
  return out
}

export function formatPageContext(ctx: PageContext | null | undefined): string {
  if (!ctx || typeof ctx !== 'object') return ''
  const url = trimStr(ctx.url, 300)
  const path = trimStr(ctx.path, 200)
  const canon = trimStr(ctx.canonical_path, 200) || (path ? canonicalPath(path) : '')
  let type = trimStr(ctx.type, 40) || 'other'
  if (type === 'other' && (canon || path)) type = pageTypeFromPath(canon || path)
  const title = trimStr(ctx.title, 200)
  const h1 = trimStr(ctx.h1, 200)
  // Starší widget na .com (/catalog/<uuid>) moto_id nepozná — dopočti z kanonické cesty.
  const motoId = trimStr(ctx.moto_id, 100) || (type === 'moto_detail' ? (canon.match(/^\/katalog\/([0-9a-f-]{36})$/i)?.[1] || '') : '')
  const slug = trimStr(ctx.slug, 200)
  const selection = trimStr(ctx.selection, 500)
  const lines: string[] = []
  lines.push('KONTEXT AKTUÁLNÍ STRÁNKY (kde se uživatel právě teď dívá):')
  if (url) lines.push(`- URL: ${url}`)
  if (path) lines.push(`- Path: ${path}`)
  if (canon && canon !== path) lines.push(`- Kanonická (česká) cesta: ${canon}`)
  if (type) lines.push(`- Typ stránky: ${type}`)
  if (title) lines.push(`- <title>: ${title}`)
  if (h1) lines.push(`- <h1>: ${h1}`)
  if (motoId) lines.push(`- moto_id: ${motoId}  ← UŽIVATEL PROHLÍŽÍ TUTO MOTORKU`)
  if (slug) lines.push(`- slug: ${slug}`)
  if (selection) lines.push(`- Označený text: "${selection}"`)
  // Katalog: vytáhni aktivní filtry z URL, aby agent věděl, podle čeho si zákazník právě prohlíží výpis.
  const katFilters = (type === 'katalog') ? describeKatalogFilters(url, path) : []
  if (katFilters.length > 0) {
    lines.push('- AKTIVNÍ FILTRY KATALOGU (zákazník je má právě nastavené ve výpisu):')
    for (const f of katFilters) lines.push(f)
  }
  if (ctx.extra && typeof ctx.extra === 'object') {
    try {
      const raw = JSON.stringify(ctx.extra).slice(0, 1500)
      if (raw && raw !== '{}') lines.push(`- Extra (z window.MOTOGO_PAGE_CTX): ${raw}`)
    } catch { /* ignore */ }
  }
  const cur = ctx.currency && typeof ctx.currency === 'object' ? ctx.currency : null
  const curCode = trimStr(cur?.code, 3).toUpperCase()
  if (curCode && curCode !== 'CZK') {
    const rate = Number(cur?.rate)
    lines.push(`- MĚNA NA WEBU: zákazník má zobrazené ceny v ${curCode}. Účtuje se VŽDY v Kč — uváděj závaznou částku v Kč${rate > 0 ? ` a za ni orientačně ≈ ${curCode} (kurz ČNB 1 ${curCode} = ${rate} Kč, zaokrouhli; závazná je částka v Kč)` : ' (přepočet bez kurzu neuváděj)'}.`)
  }
  lines.push('')
  lines.push('JAK TO POUŽÍT:')
  lines.push('- Když user řekne "rezervuj mi tuhle/tuto motorku", "kolik stojí", "je volná na X", "tahle se mi líbí" — bez upřesnění modelu — VŽDYCKY použij moto_id výše. NEPTEJ se "kterou motorku?".')
  lines.push('- Když user řekne "co tu čtu / vysvětli mi to / jak je to s tímhle" — drž se obsahu této stránky (typ + h1 + označený text) a odpověz konkrétně, ne obecně.')
  lines.push('- Když je type=blog_detail / faq / jak_pujcit / pujcovna a user se ptá obecně, vycházej z aktuálního obsahu stránky a doplň relevantní fakta přes get_faq / get_policies (NIKDY z hlavy).')
  lines.push('- Pokud kontext stránky koliduje s něčím v konverzaci (např. user otevřel jinou motorku), zmiň to a doptej se: "vidím že koukáš na X, mluvíme o tomhle nebo o té předtím?".')
  lines.push('- Kontext je read-only; když user explicitně řekne "ne tuhle, jinou", přepni se a použij to, co řekl.')
  if (type === 'pujceni_obleceni') {
    lines.push('- PŮJČENÍ VÝBAVY BEZ MOTORKY: zákazník je na stránce samostatné výpůjčky výbavy (bod 45). Ceny, velikosti, pobočky a dostupnost ber z `get_gear_rental_offer`; objednává se přímo ve formuláři na této stránce (v chatu ji nezakládáš). Doklady jen doklad totožnosti (18+), ŘP ne.')
  }
  if (type === 'katalog') {
    lines.push('- KATALOG: Zákazník je ve výpisu motorek. Když napíše krátký dotaz ("125ccm", "něco menšího", "co tu máte", "na tohle") bez upřesnění, ber AKTIVNÍ FILTRY KATALOGU výše jako jeho zadání a ZAVOLEJ `search_motorcycles` s odpovídajícími filtry (license_group ze „skupina ŘP", category z „kategorie", kw/ccm/cena z „hledaný text"). Odpověz POUZE z toho, co tool vrátí — nikdy „od oka".')
    lines.push('- KATALOG zobrazuje aktuální flotilu. JESTLI MÁME daný typ stroje (skútr, naked, cestovní, supermoto, dětská…) NEHÁDEJ z hlavy — řiď se sekcí „KOMPLETNÍ FLOTILA" výše (pole „kat."; skútr = kategorie „scootery") a/nebo zavolej `search_motorcycles` s `category`. Když tam kategorie je, potvrď a nabídni; když není, řekni rovně, že tu kategorii teď nemáme. NIKDY netvrď paušálně „skútry nepronajímáme", pokud skútr v živé flotile je. A NIKDY si neprotiřeč: co potvrdíš, v další větě nepopři.')
    lines.push('- Když pod aktivními filtry žádná motorka není, neříkej jen „nic nemáme" — nabídni REÁLNOU alternativu z živé flotily (jiná skupina ŘP, jiná kategorie, vyšší/nižší výkon) a doptej se, co je pro zákazníka důležité. Žádnou kategorii ani typ stroje, který nemáme, si nevymýšlej.')
  }
  return lines.join('\n')
}
