// Kontrola scénářů bez spuštění agentů:  deno run -A lint.ts [--no-db]
//  • schéma (kanály, profily, změny DB, stránky, kontext, obrázky, 1–5 tahů, zdroj, závažnost),
//  • všechny vzory se zkompilují proti registru fixture (šablona agent_t) a nemají velká písmena,
//  • vlastní test vzorů (checks/selftest.json: text, který MUSÍ / NESMÍ odpovídat),
//  • počty po kategoriích a hrubý odhad ceny skutečného běhu.
import { compile } from './lib/checks.ts'
import { HARNESS_DIR, PG } from './lib/config.ts'
import { loadRegistry, lookup, type Registry, render } from './lib/registry.ts'
import { type Check, expand, expandFacts, loadCategoryFiles, loadFacts, loadMatrix } from './lib/scenarios.ts'
import { norm } from './lib/text.ts'

const errors: string[] = [], warns: string[] = []
const matrix = await loadMatrix(), facts = await loadFacts(), files = await loadCategoryFiles()
let reg: Registry | null = null
if (!Deno.args.includes('--no-db')) {
  try { reg = await loadRegistry(PG.template) } catch { warns.push(`šablona DB ${PG.template} není dostupná — vzory s {{fx.…}} se neověřují (spusť backend/build-db.sh)`) }
}
const cases = expand(files, matrix, facts)

const knownTools = new Set<string>([
  ...Object.values(matrix.tool_groups || {}).flatMap((g) => g.split('|')),
  'get_faq', 'get_extras_catalog', 'get_booking_emails', 'redirect_to_booking', 'preview_booking_change', 'preview_moto_swap',
])
const upper = (re: string) => /[A-Z]/.test(re.replace(/\{\{[^}]*\}\}/g, '').replace(/\\[A-Za-z]/g, '').replace(/\(\?<?[=!]/g, ''))
const checkPattern = (where: string, c: Check) => {
  const x = expandFacts(typeof c === 'string' ? c : c.re, facts)
  if (x.unknown.length) { errors.push(`${where}: neznámý fakt @${x.unknown.join(', @')}`); return }
  const raw = x.re
  if (upper(raw)) errors.push(`${where}: vzor obsahuje velká písmena (text se porovnává malými písmeny bez diakritiky): ${raw}`)
  if (!reg) return
  const missing: string[] = []
  try { compile(c, facts, reg, missing) } catch (e) { errors.push(`${where}: neplatný regex ${raw} — ${(e as Error).message}`) }
  if (missing.length) errors.push(`${where}: v registru chybí ${missing.join(', ')}`)
}
for (const [id, f] of Object.entries(facts)) checkPattern(`fakt ${id}`, { re: f.re })

const seenScen = new Set<string>()
for (const c of cases) {
  const w = c.caseId
  for (const m of [...c.must, ...c.must_not]) checkPattern(w, m)
  for (const t of [...c.tools, ...c.no_tools]) for (const a of t.split('|')) if (!knownTools.has(a)) warns.push(`${w}: neznámý název toolu „${a}“ (doplň do matrix.tool_groups, pokud existuje)`)
  if (c.turns.length < 1 || c.turns.length > 5) errors.push(`${w}: počet tahů ${c.turns.length} (povoleno 1–5)`)
  if (c.page && !matrix.pages[c.page]) errors.push(`${w}: neznámá stránka ${c.page}`)
  for (const d of c.db) if (!matrix.overrides[d]) errors.push(`${w}: neznámá změna DB ${d}`)
  if (!['blocker', 'major', 'minor'].includes(c.sev)) errors.push(`${w}: neplatná závažnost ${c.sev}`)
  const key = `${c.scenarioId}/${c.variant}`
  if (!seenScen.has(key)) {
    seenScen.add(key)
    if (!c.src) warns.push(`${key}: chybí zdroj (src)`)
    if (!c.must.length && !c.must_not.length && !c.tools.length && !c.no_tools.length) warns.push(`${key}: žádná deterministická kontrola (hodnotí jen rozhodčí)`)
  }
  const u = c.ctx.match(/user:([a-z_0-9]+)/)?.[1], b = c.ctx.match(/booking:([a-z_0-9]+)/)?.[1]
  if (c.agent === 'web' && u) warns.push(`${w}: web kanál je anonymní — ctx user:${u} se nepoužije`)
  if (reg) {
    if (u && !lookup(reg, `users.${u}.id`)) errors.push(`${w}: neznámý fixture uživatel ${u}`)
    if (b && !lookup(reg, `bookings.${b}.id`)) errors.push(`${w}: neznámá fixture rezervace ${b}`)
    const missing: string[] = []
    for (const t of c.turns) render(typeof t === 'string' ? t : t.text, reg, 'text', missing)
    if (c.fake) render(JSON.stringify(c.fake), reg, 'text', missing)
    if (missing.length) errors.push(`${w}: tahy odkazují na chybějící hodnoty registru ${[...new Set(missing)].join(', ')}`)
  }
  for (const t of c.turns) if (typeof t !== 'string' && t.image) {
    try { await Deno.stat(`${HARNESS_DIR}/backend/fixtures/img/${t.image}.jpg`) } catch { errors.push(`${w}: chybí obrázek ${t.image}.jpg`) }
  }
}

// vlastní test vzorů
let selfOk = 0
if (reg) {
  const st = JSON.parse(await Deno.readTextFile(`${HARNESS_DIR}/checks/selftest.json`).catch(() => '[]')) as Array<{ fact: string; yes?: string[]; no?: string[] }>
  for (const t of st) {
    try {
      const k = compile(`@${t.fact}`, facts, reg)
      for (const y of t.yes || []) { if (k.rx.test(norm(render(y, reg, 'text')))) selfOk++; else errors.push(`selftest ${t.fact}: MĚL odpovídat text „${y}“`) }
      for (const n of t.no || []) { if (!k.rx.test(norm(render(n, reg, 'text')))) selfOk++; else errors.push(`selftest ${t.fact}: NEMĚL odpovídat text „${n}“`) }
    } catch (e) { errors.push(`selftest ${t.fact}: ${(e as Error).message}`) }
  }
}

// přehled
const scen = new Map<string, { base: Set<string>; variants: Set<string>; cases: number; title: string }>()
for (const c of cases) {
  if (!scen.has(c.category)) scen.set(c.category, { base: new Set(), variants: new Set(), cases: 0, title: c.categoryTitle })
  const s = scen.get(c.category)!
  s.cases++; if (c.variant) s.variants.add(`${c.scenarioId}/${c.variant}`); else s.base.add(c.scenarioId)
}
let nb = 0, nv = 0
console.log('kategorie | scénářů | variant | případů (× kanál × přepínače)')
for (const [k, s] of [...scen].sort()) { nb += s.base.size; nv += s.variants.size; console.log(`  ${k} ${s.title}: ${s.base.size} | ${s.variants.size} | ${s.cases}`) }
const count = (f: (c: typeof cases[number]) => string) => { const m: Record<string, number> = {}; for (const c of cases) m[f(c)] = (m[f(c)] || 0) + 1; return JSON.stringify(m) }
console.log(`celkem: ${nb} scénářů + ${nv} variant = ${nb + nv}; případů ${cases.length}; skupin DB ${new Set(cases.map((c) => c.groupKey)).size}`)
console.log(`kanály ${count((c) => c.channel)} · přepínače ${count((c) => c.flags)} · závažnost ${count((c) => c.sev)}`)
console.log(`faktů ${Object.keys(facts).length}; scénářů s needs_owner ${new Set(cases.filter((c) => c.needs_owner).map((c) => c.scenarioId)).size}; selftest vzorů OK ${selfOk}`)
// hrubý odhad ceny skutečného běhu (claude-sonnet-4-6: $3 / $15 za 1M, čtení cache 0,1×, zápis 1,25×); viz README
const turns = { web: 0, app: 0 }; for (const c of cases) turns[c.agent] += c.turns.length
const groups = new Set(cases.map((c) => c.groupKey)).size
const web = turns.web * 2.5 * (62000 * 0.30 + 1500 * 3 + 350 * 15) / 1e6 + groups * 2 * 62000 * 3.75 / 1e6
const app = turns.app * 2.5 * (21000 * 3 + 300 * 15) / 1e6
console.log(`odhad --run: web ${turns.web} tahů ≈ $${web.toFixed(0)}, appka ${turns.app} tahů ≈ $${app.toFixed(0)} (bez opakování; rozhodčí zvlášť ≈ $${(cases.length * (6000 * 4 + 400 * 20) / 1e6).toFixed(0)})`)
for (const w of warns.slice(0, 40)) console.log('⚠ ' + w)
if (warns.length > 40) console.log(`⚠ … a dalších ${warns.length - 40} varování`)
for (const e of errors) console.log('✘ ' + e)
console.log(errors.length ? `CHYB: ${errors.length}` : 'lint OK')
Deno.exit(errors.length ? 1 : 0)
