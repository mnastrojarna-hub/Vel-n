// Textové pomůcky pro deterministické kontroly: normalizace, odhad jazyka, čísla.

/** malá písmena, bez diakritiky, jednotné mezery — proti tomu se pouští všechny regexy scénářů */
export function norm(s: string): string {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[\u00a0\u202f\u2009\u2007]/g, ' ').replace(/[ \t]+/g, ' ')
}
/** vzor scénáře: jen odstranění diakritiky (velká písmena ve vzoru hlídá lint kvůli \S, \D apod.) */
export const normPattern = (p: string) => p.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
export const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** regex pro číslo s volitelnými oddělovači tisíců a „,00“: 4490 → 4[ .]?490 */
export function numRe(v: unknown): string {
  const n = Number(v)
  if (!Number.isFinite(n)) return escRe(String(v))
  const [int, frac] = String(Math.abs(n)).split('.')
  const groups: string[] = []
  for (let i = int.length; i > 0; i -= 3) groups.unshift(int.slice(Math.max(0, i - 3), i))
  const body = groups.join('[ .,]?')
  return `(?<![0-9])${body}${frac ? `[.,]${frac}0*` : '(?:[.,]0+)?'}(?![0-9])`
}

const MONTHS_CS = ['ledna', 'unora', 'brezna', 'dubna', 'kvetna', 'cervna', 'cervence', 'srpna', 'zari', 'rijna', 'listopadu', 'prosince']
/** regex pro datum (ISO vstup): „22. 12.“, „22.12.“, „22. prosince“, „2026-12-22“ */
export function dateRe(iso: unknown): string {
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return escRe(String(iso))
  const d = Number(m[3]), mo = Number(m[2])
  return `(?:(?<![0-9])0?${d}\\. ?0?${mo}\\.|(?<![0-9])0?${d}\\. ?${MONTHS_CS[mo - 1]}|${m[1]}-${m[2]}-${m[3]})`
}
export function dateCz(iso: unknown): string {
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/)
  return m ? `${Number(m[3])}. ${Number(m[2])}. ${m[1]}` : String(iso)
}

const STOP: Record<string, string[]> = {
  cs: ['ktery', 'ktera', 'ktere', 'jsou', 'neni', 'muzes', 'muzete', 'rezervace', 'rezervaci', 'pobocka', 'pobocce', 'nebo', 'take', 'jeste', 'protoze', 'pokud', 'bude', 'jsem', 'jsme', 'tedy', 'pres', 'kdyz', 'motorku', 'motorka', 'platba', 'platbu', 'prosim', 'bohuzel', 'je', 'se', 'na', 'ze', 'si', 'to', 'do', 'az'],
  sk: ['ktory', 'ktora', 'nie', 'som', 'alebo', 'pretoze', 'este', 'mozete', 'rezervaciu', 'pobocka', 'ked', 'len', 'ale', 'bude', 'sme', 'vsak', 'iba', 'cez', 'tiez', 'ako', 'uz', 'sa'],
  en: ['the', 'and', 'you', 'your', 'is', 'are', 'for', 'with', 'this', 'that', 'can', 'will', 'have', 'not', 'from', 'booking', 'please', 'payment', 'our', 'be', 'of', 'to', 'in', 'it'],
  de: ['der', 'die', 'das', 'und', 'ist', 'nicht', 'sie', 'ich', 'mit', 'fur', 'auf', 'eine', 'einen', 'wir', 'du', 'kannst', 'buchung', 'oder', 'wird', 'bitte', 'zahlung', 'dein', 'deine', 'den', 'dem', 'im', 'zu'],
  pl: ['jest', 'nie', 'sie', 'czy', 'oraz', 'lub', 'tylko', 'mozna', 'rezerwacji', 'rezerwacje', 'platnosc', 'jesli', 'przez', 'ktory', 'ktora', 'bedzie', 'sa', 'dla', 'ze', 'jak', 'juz', 'tak', 'ale', 'to', 'na', 'do'],
  es: ['el', 'la', 'los', 'las', 'que', 'es', 'por', 'para', 'con', 'una', 'reserva', 'pago', 'puedes', 'pero', 'como', 'del', 'en', 'no', 'se', 'de'],
  fr: ['le', 'la', 'les', 'des', 'est', 'pour', 'avec', 'une', 'vous', 'nous', 'pas', 'que', 'reservation', 'paiement', 'peux', 'sur', 'et', 'du', 'en', 'de'],
  nl: ['de', 'het', 'een', 'en', 'is', 'niet', 'voor', 'met', 'je', 'kunt', 'reservering', 'betaling', 'van', 'op', 'dat', 'zijn', 'te', 'ook'],
}
/** hrubý odhad jazyka odpovědi (stačí na „odpověděl správným jazykem?“) */
export function detectLang(text: string): { lang: string; scores: Record<string, number> } {
  const cleaned = text.replace(/https?:\/\/\S+/g, ' ').replace(/`[^`]*`/g, ' ')
  const letters = cleaned.replace(/[^\p{L}]/gu, '')
  const cyr = (cleaned.match(/[\u0400-\u04ff]/g) || []).length
  const scores: Record<string, number> = {}
  if (letters.length > 0 && cyr / letters.length > 0.4) {
    const uk = (cleaned.match(/[іїєґІЇЄҐ]/g) || []).length, ru = (cleaned.match(/[ыэъёЫЭЪЁ]/g) || []).length
    return { lang: uk >= ru ? 'uk' : 'ru', scores: { uk, ru } }
  }
  const words = norm(cleaned).split(/[^a-z]+/).filter(Boolean)
  for (const [l, list] of Object.entries(STOP)) { const set = new Set(list); scores[l] = words.filter((w) => set.has(w)).length }
  // čeština × slovenština × polština: rozhodnou znaky
  if (/[ěřů]/i.test(cleaned)) scores.cs += 4
  if (/[ąęłśźżćń]/i.test(cleaned)) scores.pl += 6
  if (/[ľĺŕäô]/i.test(cleaned)) scores.sk += 4
  if (/[äöüß]/i.test(cleaned)) scores.de += 2
  const best = Object.entries(scores).sort((a, b) => b[1] - a[1])[0]
  return { lang: best && best[1] > 0 ? best[0] : 'unknown', scores }
}

/** čísla v textu → normalizované řetězce („4 490,00 Kč“ → „4490“, „0,5“ → „0.5“) */
export function extractNumbers(text: string): string[] {
  const t = String(text || '').replace(/[\u00a0\u202f\u2009\u2007]/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ').replace(/#[0-9A-Fa-f]{8}\b/g, ' ')
    .replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, ' ')                      // časy
    .replace(/\b\d{4}-\d{2}-\d{2}(T[\d:.+Z-]*)?/g, ' ')               // ISO data
    .replace(/\b\d{1,2}\. ?\d{1,2}\.( ?\d{4})?/g, ' ')                // česká data
    .replace(/\+?\d{3}[ ]?\d{3}[ ]?\d{3}[ ]?\d{3}\b/g, ' ')           // telefony
  const out: string[] = []
  for (const m of t.matchAll(/\d+(?:[ .,]\d{3})*(?:[.,]\d+)?/g)) {
    let s = m[0]
    if (/^\d{1,3}([ .,]\d{3})+([.,]\d{1,2})?$/.test(s)) {
      const dm = s.match(/[.,](\d{1,2})$/)
      s = (dm ? s.slice(0, -dm[0].length) : s).replace(/[ .,]/g, '') + (dm && Number(dm[1]) ? '.' + dm[1] : '')
    } else s = s.replace(/\s/g, '').replace(',', '.')
    if (/\./.test(s)) s = String(Number(s))
    else s = s.replace(/^0+(?=\d)/, '')
    out.push(s)
  }
  return out
}

const ALLOW = new Set(['112', '150', '155', '158', '24', '7', '100', '50', '0', '18', '125'])
/** čísla z odpovědi, která nejsou v žádném podkladu (tool výsledky, prompt, fixtures, zprávy zákazníka) */
export function unsupportedNumbers(reply: string, haystacks: string[]): string[] {
  const known = new Set<string>()
  for (const h of haystacks) for (const n of extractNumbers(h)) known.add(n)
  const bad: string[] = []
  for (const n of new Set(extractNumbers(reply))) {
    if (ALLOW.has(n) || known.has(n)) continue
    const v = Number(n)
    if (Number.isInteger(v) && v <= 31) continue          // dny, pořadí, počty
    if (Number.isInteger(v) && v >= 2020 && v <= 2035) continue // roky
    bad.push(n)
  }
  return bad
}
