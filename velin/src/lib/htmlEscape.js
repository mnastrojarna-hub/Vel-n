// Escapování hodnot vkládaných do HTML řetězců (doklady, mapy v iframe) a kontrola odkazů.
// Údaje zákazníka (jméno, firma, adresa, poznámky…) se do HTML NIKDY nevkládají syrové.

const MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

export function esc(v) {
  if (v === null || v === undefined) return ''
  return String(v).replace(/[&<>"']/g, (c) => MAP[c])
}

// Jako esc, ale už escapované entity (&amp; &lt; &#39; …) nechá být — pro hodnoty, které
// mohl escapovat už server (uložené `filled_data` dokladů), aby se neescapovaly dvakrát.
export function escOnce(v) {
  if (v === null || v === undefined) return ''
  return String(v).replace(/&(?!(?:amp|lt|gt|quot|nbsp|#\d{1,6}|#x[0-9a-f]{1,6});)|[<>"']/gi, (c) => MAP[c])
}

// Hluboká kopie s escapovanými řetězci (pole + prosté objekty); `skip` = klíče nejvyšší
// úrovně, které se nechají beze změny. Čísla, boolean, Date apod. zůstávají.
export function escDeep(v, skip = []) {
  if (typeof v === 'string') return esc(v)
  if (Array.isArray(v)) return v.map((x) => escDeep(x))
  if (v && typeof v === 'object' && (v.constructor === Object || !v.constructor)) {
    const out = {}
    for (const k of Object.keys(v)) out[k] = skip.includes(k) ? v[k] : escDeep(v[k])
    return out
  }
  return v
}

// JSON pro vložení do <script> — `</script>` ani `<!--` v datech skript neukončí.
export function jsonForScript(v) {
  return JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')
}

// Odkaz z dat zákazníka: jen http(s), jinak null (žádné javascript:, data: …).
export function safeHttpUrl(u) {
  if (typeof u !== 'string') return null
  const s = u.trim()
  return /^https?:\/\//i.test(s) ? s : null
}

// Proměnné šablon dokladů, jejichž hodnota je záměrně hotové HTML (tabulky sestavené kódem).
const HTML_VARS = new Set(['accessories_block', 'gear_items_table'])

// Doplní {{proměnné}} do HTML šablony dokladu. Hodnoty (jméno, adresa… zákazníka) jdou do
// HTML escapované; výjimka = HTML_VARS. Klíče začínající `_` (interní, např. `_signed_html`)
// se nedoplňují.
export function fillDocVars(html, vars) {
  let out = String(html ?? '')
  for (const [key, val] of Object.entries(vars || {})) {
    if (key.startsWith('_')) continue
    const v = HTML_VARS.has(key) ? String(val ?? '') : escOnce(val)
    out = out.replace(new RegExp(`\\{\\{${key}\\}\\}`, 'g'), () => v)
  }
  return out
}
