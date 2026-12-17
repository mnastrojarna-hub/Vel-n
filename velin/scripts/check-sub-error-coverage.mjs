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
const NOT_A_CODE = new Set(['code', 'by', 'params', 'error', 'reason', 'message', 'success', 'status'])
const INTERNAL = new Set(['already_settled', 'not_running', 'not_linked', 'renewable_again', 'card_lost', 'account_deleted',
  'renewal_paid', 'renewal_settled', 'delivery_paid', 'subscription_late_payment', 'edit_shortening', 'gear_edit', 'moto_swap', 'shortening'])

function sqlCodes(sql) {
  const out = new Set()
  const add = (c) => { if (c && !NOT_A_CODE.has(c)) out.add(c) }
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
const lists = existsSync(plan) ? readdirSync(plan).filter(f => /(kody|kódy|codes)/i.test(f) && /\.(md|json|txt)$/.test(f)) : []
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

const all = Object.keys(sources).sort()
const missing = all.filter(c => !known.has(c))
const by = (w) => all.filter(c => sources[c].has(w)).length
console.log(`Zdroje: ${sqlFiles.length} SQL souborů, ${tsFiles.length} souborů edge${lists.length ? `, seznam kódů: ${lists.join(', ')}` : ', seznam kódů v plánu zatím není'}`)
console.log(`Kódy odmítnutí: ${all.length} (SQL ${by('sql')}, edge ${by('edge')}${lists.length ? `, seznam ${by('seznam')}` : ''}) · texty ve Velínu: ${known.size}`)
console.log(`Pokryto: ${all.length - missing.length}/${all.length}`)
if (process.argv.includes('--list')) for (const c of all) console.log(`  ${known.has(c) ? 'ok ' : 'CHYBÍ'} ${c}  [${[...sources[c]].join(', ')}]`)
if (missing.length) {
  console.error(`CHYBÍ český text pro ${missing.length} kódů:`)
  for (const c of missing) console.error(`  ${c}  [${[...sources[c]].join(', ')}]`)
  process.exit(1)
}
console.log('OK — každý kód odmítnutí má českou větu pro obsluhu.')
