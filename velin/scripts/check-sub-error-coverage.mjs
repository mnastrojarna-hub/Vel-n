#!/usr/bin/env node
// Kontrola pokrytí: KAŽDÝ kód odmítnutí, který může server u předplatného vrátit, musí mít ve Velínu českou větu
// pro obsluhu (pages/subscriptions/subscriptionErrors.js + subscriptionErrorsBooking.js). Spuštění:
//     node velin/scripts/check-sub-error-coverage.mjs          (z kořene repa i z velin/)
// Skončí chybou (exit 1), když některý kód text nemá — neznámý kód by obsluha viděla jen jako obecnou větu.
// Zdroje kódů: SQL migrace předplatného (supabase/migrations/20261215a*.sql + pozdější *_sub_*.sql), edge funkce
// předplatného (subscription-checkout, subscription-cron, _shared/subscription) a — pokud existuje — seznam kódů
// v .claude/plan-krypto-predplatne/ (soubor *kody*.md / *codes*.md / *.json s klíčem codes).
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = (p) => readFileSync(p, 'utf8')
const CODE = '[a-z][a-z0-9_]{2,}'

// Hodnoty, které nejsou kódem odmítnutí (názvy klíčů, interní značky), a interní důvody „ignorováno“ z webhooků,
// které se obsluze nikdy nevracejí (zapisují se jen do událostí / logu).
const NOT_A_CODE = new Set(['code', 'by', 'params', 'error', 'reason', 'message', 'success', 'status',
  'bad_code', 'kind', 'invalid'])   // klíče odpovědi u slevových kódů (20261218), ne kódy odmítnutí
// Výjimky, které funkce vyhazuje jen sama sobě (zachytí je vlastním EXCEPTION blokem a vrátí běžný kód).
const INTERNAL_MSG = new Set(['SUBREJECT', 'SUBAPPLY'])
// České hlášky bez diakritiky (obsluha je vidí tak, jak jsou).
const CZECH_PLAIN = new Set(['Motorka nenalezena', 'Rezervace nenalezena'])
// Kódy a důvody ŘÁDKŮ ROZPISU ceny (get_subscription_booking_breakdown) — nejsou odmítnutí; kódy řádků se kontrolují
// zvlášť proti popiskům LINE v SubPriceExplain.jsx.
const BREAKDOWN = new Set(['rent', 'gear', 'extra_days', 'extra_days_waived', 'delivery', 'rounding',
  'subscription', 'paid', 'over_limit', 'waived_by_staff', 'tariff_rate', 'standard_rate', 'card_rounding'])
const INTERNAL = new Set(['already_settled', 'not_running', 'not_linked', 'renewable_again', 'card_lost', 'account_deleted',
  'renewal_paid', 'renewal_settled', 'delivery_paid', 'subscription_late_payment', 'edit_shortening', 'gear_edit', 'moto_swap', 'shortening'])

function sqlCodes(sql) {
  const out = new Set()
  const add = (c) => { if (c && !NOT_A_CODE.has(c) && !BREAKDOWN.has(c)) out.add(c) }
  const body = sql.replace(/--[^\n]*/g, '')
  for (const m of body.matchAll(new RegExp(`'(?:error|code)'\\s*,\\s*'(${CODE})'`, 'g'))) add(m[1])
  // „předplatné se nepoužilo, protože…“ ({ applied:false, reason }) a důvody neplatného pole ({ field, reason })
  for (const m of body.matchAll(new RegExp(`'reason'\\s*,\\s*'(${CODE})'`, 'g'))) if (!INTERNAL.has(m[1])) add(m[1])
  for (const m of body.matchAll(new RegExp(`\\bv_(?:err|code|error)\\s*:=\\s*'(${CODE})'`, 'g'))) add(m[1])
  for (const m of body.matchAll(new RegExp(`\\bRETURN\\s+'(${CODE})'\\s*;`, 'g'))) add(m[1])
  for (const m of body.matchAll(new RegExp(`_sub_reject\\([^;]*?'(${CODE})'\\s*,\\s*(?:NULL|v_code)`, 'g'))) add(m[1])
  for (const m of body.matchAll(new RegExp(`RAISE\\s+EXCEPTION\\s+'(${CODE})'`, 'g'))) add(m[1])
  return out
}
function tsCodes(ts) {
  const out = new Set()
  const body = ts.replace(/\/\/[^\n]*/g, '')
  for (const m of body.matchAll(new RegExp(`\\b(?:error|code)\\s*:\\s*'(${CODE})'`, 'g'))) if (!NOT_A_CODE.has(m[1])) out.add(m[1])
  for (const m of body.matchAll(new RegExp(`\\b(?:fail|bad|deny|reject|err)\\(\\s*(?:\\d+\\s*,\\s*)?'(${CODE})'`, 'g'))) out.add(m[1])
  return out
}
function walk(dir, test, acc = []) {
  if (!existsSync(dir)) return acc
  for (const f of readdirSync(dir)) {
    const p = join(dir, f)
    if (statSync(p).isDirectory()) walk(p, test, acc); else if (test(p)) acc.push(p)
  }
  return acc
}

const sources = {}
const note = (code, where) => { (sources[code] || (sources[code] = new Set())).add(where) }
const mig = join(ROOT, 'supabase', 'migrations')
const sqlFiles = readdirSync(mig).filter(f => /^20261215a\d+_sub_.*\.sql$/.test(f) || (/_sub_|subscription/.test(f) && f > '20261215a')).sort()
for (const f of sqlFiles) for (const c of sqlCodes(read(join(mig, f)))) note(c, 'sql')
const fn = join(ROOT, 'supabase', 'functions')
const tsFiles = [...walk(join(fn, 'subscription-checkout'), p => p.endsWith('.ts')), ...walk(join(fn, 'subscription-cron'), p => p.endsWith('.ts')),
  ...walk(join(fn, '_shared', 'subscription'), p => p.endsWith('.ts') && !/texts-|contract-text/.test(p))]
for (const f of tsFiles) for (const c of tsCodes(read(f))) note(c, 'edge')
const plan = join(ROOT, '.claude', 'plan-krypto-predplatne')
// Úplný strojový seznam odmítnutí vygenerovaný z těl funkcí v databázi (odmitnuti_kody.json): pevné kódy musí mít
// větu v mapách; dynamický výraz se rozloží na kódy v uvozovkách (zbytek jen předává kód jiné funkce — ten je v seznamu
// sám); doslovná hláška, která není kódem, musí být česká věta (diakritika), nebo mít překlad v RAW_TEXT.
const jsonList = join(plan, 'odmitnuti_kody.json')
const literals = new Set()
let jsonStats = null
if (existsSync(jsonList)) {
  const j = JSON.parse(read(jsonList))
  jsonStats = { refusals: (j.refusals || []).length, functions: Object.keys(j.functions || {}).length, dynamic: 0, literal: 0 }
  const slug = new RegExp(`^${CODE}$`)
  for (const r of j.refusals || []) {
    const c = String(r.code || '')
    if (r.dynamic) {
      jsonStats.dynamic++
      for (const m of c.matchAll(new RegExp(`'(${CODE})'`, 'g'))) if (!NOT_A_CODE.has(m[1])) note(m[1], 'json')
    } else if (slug.test(c)) { if (!NOT_A_CODE.has(c)) note(c, 'json') }
    else if (!INTERNAL_MSG.has(c)) { jsonStats.literal++; literals.add(c) }
  }
}
// zadání pro appku (APP_SPEC_*.md) není seznam kódů — názvy polí a RPC v něm by se braly jako kódy odmítnutí
const lists = existsSync(plan) ? readdirSync(plan).filter(f => /(kody|kódy|codes)/i.test(f) && /\.(md|txt)$/.test(f) && !/^APP_SPEC/i.test(f)) : []
for (const f of lists) for (const m of read(join(plan, f)).matchAll(new RegExp('`(' + CODE + ')`', 'g'))) if (!NOT_A_CODE.has(m[1])) note(m[1], 'seznam')

// Texty Velína: klíče objektů ERR / ERR_BOOKING / REVIVE_BLOCK / FIELD_REASON (jen řádky map, ne zbytek kódu).
const dir = join(ROOT, 'velin', 'src', 'pages', 'subscriptions')
const known = new Set()
for (const f of ['subscriptionErrors.js', 'subscriptionErrorsBooking.js', 'subscriptionErrorsEdge.js']) {
  const p = join(dir, f)
  if (!existsSync(p)) continue
  for (const block of read(p).matchAll(/(?:const|export const)\s+(?:ERR|ERR_BOOKING|ERR_EDGE|REVIVE_BLOCK|FIELD_REASON)\s*=\s*\{([\s\S]*?)\n\}/g)) {
    for (const m of block[1].matchAll(new RegExp(`(?:^|[,{\\s])(${CODE})\\s*:\\s*(?:['\`]|[A-Z_]+\\b)`, 'g'))) known.add(m[1])
  }
}

const errSrc = read(join(dir, 'subscriptionErrors.js'))
const rawBlock = (errSrc.match(/export const RAW_TEXT\s*=\s*\{([\s\S]*?)\n\}/) || [])[1] || ''
const rawKnown = new Set([...rawBlock.matchAll(/'([^']+)'\s*:/g)].map(m => m[1]))
const badLiterals = [...literals].filter(t => !rawKnown.has(t) && !CZECH_PLAIN.has(t) && !/[áčďéěíňóřšťúůýž]/i.test(t)).sort()
// řádky rozpisu: každý kód řádku ze seznamu serveru má ve Velínu záložní popisek (když by chyběl text_cs)
const texts = join(plan, 'predplatne_texty_kodu.json')
const lineCodes = existsSync(texts) ? Object.keys(JSON.parse(read(texts)).breakdown_line_codes || {}) : []
const lineSrc = (read(join(dir, 'SubPriceExplain.jsx')).match(/const LINE\s*=\s*\{([^}]*)\}/) || [])[1] || ''
const lineMissing = lineCodes.filter(c => !new RegExp(`\\b${c}\\s*:`).test(lineSrc))
// ── Obecné obrazovky (mimo Předplatné): RPC volaná ze souborů, které chybu z těla odpovědi překládají přes
// lib/staffError.js. Kódy z poslední definice každé takové funkce v migracích musí mít větu v mapách předplatného,
// v obecné mapě GENERAL, nebo v místní mapě / větvení té obrazovky (kód se v souboru vyskytuje jako klíč či hodnota).
const srcRoot = join(ROOT, 'velin', 'src')
const generalSrc = read(join(srcRoot, 'lib', 'staffError.js'))
const generalKnown = new Set([...((generalSrc.match(/export const GENERAL\s*=\s*\{([\s\S]*?)\n\}/) || [])[1] || '').matchAll(new RegExp(`(?:^|[,{\\s])(${CODE})\\s*:\\s*'`, 'g'))].map(m => m[1]))
const screens = walk(srcRoot, p => /\.(jsx?|mjs)$/.test(p) && !p.includes(join('pages', 'subscriptions'))).filter(p => /lib\/staffError'|from '\.\/staffError'/.test(read(p)))
const allMig = readdirSync(mig).filter(f => f.endsWith('.sql')).sort()
const migText = {}
function fnBody(name) {
  const re = new RegExp(`CREATE\\s+(?:OR\\s+REPLACE\\s+)?FUNCTION\\s+(?:public\\.)?${name}\\s*\\(`, 'i')
  for (let i = allMig.length - 1; i >= 0; i--) {
    const t = migText[allMig[i]] || (migText[allMig[i]] = read(join(mig, allMig[i])))
    const m = re.exec(t)
    if (!m) continue
    const rest = t.slice(m.index)
    const tag = (rest.match(/AS\s+(\$[a-z_]*\$)/i) || [])[1]
    if (!tag) return rest.slice(0, 20000)
    const start = rest.indexOf(tag) + tag.length
    const end = rest.indexOf(tag, start)
    return rest.slice(start, end < 0 ? start + 20000 : end)
  }
  return null
}
const general = { rpcs: 0, found: 0, codes: new Set(), missing: [] }
for (const f of screens) {
  const text = read(f)
  const local = new Set([...text.matchAll(new RegExp(`\\b(${CODE})\\b`, 'g'))].map(m => m[1]))
  for (const m of new Set([...text.matchAll(/\.rpc\(\s*'([a-z0-9_]+)'/g)].map(x => x[1]))) {
    general.rpcs++
    const body = fnBody(m)
    if (!body) continue
    general.found++
    for (const c of sqlCodes(body)) {
      general.codes.add(c)
      if (!known.has(c) && !generalKnown.has(c) && !local.has(c)) general.missing.push(`${c}  [${m} ← ${f.slice(srcRoot.length + 1)}]`)
    }
  }
}
const all = Object.keys(sources).sort()
const missing = all.filter(c => !known.has(c))
const by = (w) => all.filter(c => sources[c].has(w)).length
console.log(`Zdroje: ${sqlFiles.length} SQL souborů, ${tsFiles.length} souborů edge${jsonStats ? ', seznam kódů: odmitnuti_kody.json' : ', seznam kódů v plánu zatím není'}${lists.length ? `, ${lists.join(', ')}` : ''}`)
console.log(`Kódy odmítnutí: ${all.length} (SQL ${by('sql')}, edge ${by('edge')}${jsonStats ? `, seznam ${by('json')}` : ''}) · texty ve Velínu: ${known.size}`)
if (jsonStats) console.log(`odmitnuti_kody.json: ${jsonStats.refusals} odmítnutí ve ${jsonStats.functions} funkcích → pevných kódů ${by('json')}, dynamických výrazů ${jsonStats.dynamic}, doslovných hlášek ${literals.size} (česká věta ${literals.size - badLiterals.length - [...literals].filter(t => rawKnown.has(t)).length}, přeloženo ve Velínu ${[...literals].filter(t => rawKnown.has(t)).length})`)
console.log(`Pokryto: ${all.length - missing.length}/${all.length}${lineCodes.length ? ` · řádky rozpisu ceny: ${lineCodes.length - lineMissing.length}/${lineCodes.length}` : ''}`)
if (missing.length) process.exitCode = 1
if (process.argv.includes('--list')) for (const c of all) console.log(`  ${known.has(c) ? 'ok ' : 'CHYBÍ'} ${c}  [${[...sources[c]].join(', ')}]`)
if (badLiterals.length) {
  console.error(`Doslovná hláška serveru bez českého textu (doplňte do RAW_TEXT): ${badLiterals.length}`)
  for (const t of badLiterals) console.error(`  „${t}“`)
}
console.log(`Obecné obrazovky (lib/staffError.js): ${screens.length} souborů, ${general.rpcs} RPC (${general.found} s definicí v migracích), kódů ${general.codes.size}, bez věty ${general.missing.length}`)
if (general.missing.length) { console.error('Kód z obecné obrazovky bez české věty (doplňte do GENERAL v lib/staffError.js):'); for (const x of general.missing) console.error('  ' + x) }
if (lineMissing.length) console.error(`Řádek rozpisu bez popisku v SubPriceExplain.jsx (LINE): ${lineMissing.join(', ')}`)
if (missing.length || badLiterals.length || lineMissing.length || general.missing.length) {
  if (missing.length) console.error(`CHYBÍ český text pro ${missing.length} kódů:`)
  for (const c of missing) console.error(`  ${c}  [${[...sources[c]].join(', ')}]`)
  process.exit(1)
}
console.log('OK — každý kód odmítnutí má českou větu pro obsluhu.')
