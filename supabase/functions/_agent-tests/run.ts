// Testy AI agentů — spouštěč.  deno run -A run.ts --dump|--run|--smoke|--list [volby]
//   --dump    bez klíče: falešný model, pro každý případ zapíše přesný system prompt + tooly + zprávy
//             (out/<běh>/dump/<případ>.json; --dump-refs = místo textu promptu jen odkaz do blobs/, šetří disk)
//   --run     skutečný model (vyžaduje ANTHROPIC_API_KEY); jediné externí volání je api.anthropic.com
//   --smoke   offline zkouška celého řetězce (falešný model): všechny případy se zlatou odpovědí „fake“, i s voláním toolů
//   --list    jen vypíše počty scénářů / případů
// Filtry: --category A,B  --only <regex id>  --channels web,app-ios  --flags on  --severity blocker  --sample N
// Běh: --concurrency 4  --retries 2  --resume <id běhu>  --run-id <id>  --rebuild  --max-usd 25
import { HARNESS_DIR, OUT_DIR } from './lib/config.ts'
import { runAll } from './lib/runner.ts'
import { type Case, expand, loadCategoryFiles, loadFacts, loadMatrix } from './lib/scenarios.ts'

const args = Deno.args
const flag = (n: string) => args.includes(`--${n}`)
const opt = (n: string, d = '') => { const i = args.indexOf(`--${n}`); return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : d }

const matrix = await loadMatrix(), facts = await loadFacts(), files = await loadCategoryFiles()
let cases = expand(files, matrix, facts)
const cat = opt('category'), only = opt('only'), chans = opt('channels'), fl = opt('flags'), sev = opt('severity')
if (cat) cases = cases.filter((c) => cat.split(',').includes(c.category))
if (only) cases = cases.filter((c) => new RegExp(only).test(c.caseId))
if (chans) cases = cases.filter((c) => chans.split(',').includes(c.channel))
if (fl) cases = cases.filter((c) => fl.split(',').includes(c.flags))
if (sev) cases = cases.filter((c) => sev.split(',').includes(c.sev))

/** vzorek rovnoměrně přes kategorie a oba agenty (deterministicky) */
function sample(all: Case[], n: number): Case[] {
  if (n >= all.length) return all
  const buckets = new Map<string, Case[]>()
  for (const c of all) { const k = `${c.category}/${c.agent}`; buckets.set(k, [...(buckets.get(k) || []), c]) }
  const out: Case[] = []
  for (let round = 0; out.length < n && round < 50; round++) {
    for (const list of buckets.values()) { if (list[round] && out.length < n) out.push(list[round]) }
  }
  return out
}
const smoke = flag('smoke')
if (!smoke) cases = cases.filter((c) => !c.smokeOnly)
const n = Number(opt('sample', '0'))
if (smoke) {
  // případy se skriptem falešného modelu (zlatá odpověď + volání toolů proti lokální DB); --sample N je doplní / omezí
  const scripted = cases.filter((c) => c.fake)
  const rest = cases.filter((c) => !c.fake)
  cases = n > 0 ? [...sample(scripted, n), ...sample(rest, n)].slice(0, n) : scripted
} else if (n > 0) cases = sample(cases, n)

const scen = new Set(cases.map((c) => `${c.scenarioId}/${c.variant}`))
if (flag('list') || (!flag('dump') && !flag('dump-refs') && !flag('run') && !smoke)) {
  const by: Record<string, { scen: Set<string>; cases: number }> = {}
  for (const c of cases) { by[c.category] ??= { scen: new Set(), cases: 0 }; by[c.category].scen.add(`${c.scenarioId}/${c.variant}`); by[c.category].cases++ }
  console.log(`scénářů ${scen.size}, případů ${cases.length}, skupin DB ${new Set(cases.map((c) => c.groupKey)).size}`)
  for (const [k, v] of Object.entries(by).sort()) console.log(`  ${k}: ${v.scen.size} scénářů / ${v.cases} případů`)
  if (!flag('list')) console.log('\nRežim nezadán — použij --dump, --run, --smoke nebo --list (viz README.md).')
  Deno.exit(0)
}

const mode = flag('run') ? 'real' : 'fake'
if (mode === 'real' && !Deno.env.get('ANTHROPIC_API_KEY')) { console.error('--run vyžaduje ANTHROPIC_API_KEY v prostředí (klíč se nikam nezapisuje).'); Deno.exit(2) }
const resume = opt('resume')
const runId = resume || opt('run-id') || `${mode === 'real' ? 'run' : smoke ? 'smoke' : 'dump'}-${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}`
const runDir = `${OUT_DIR}/${runId}`
await Deno.mkdir(runDir, { recursive: true })
await Deno.writeTextFile(`${runDir}/run.json`, JSON.stringify({ runId, mode, smoke, dump: flag('dump') || flag('dump-refs'), args, startedAt: new Date().toISOString(),
  cases: cases.length, scenarios: scen.size, harness: HARNESS_DIR }, null, 1))
console.log(`běh ${runId}: ${scen.size} scénářů → ${cases.length} případů, režim ${mode}${smoke ? ' (smoke)' : ''}`)

const t0 = Date.now()
const r = await runAll(cases, matrix, facts, {
  runDir, mode, dump: flag('dump') || flag('dump-refs'), dumpRefs: flag('dump-refs'), concurrency: Number(opt('concurrency', '4')), retries: Number(opt('retries', mode === 'real' ? '2' : '0')),
  resume: !!resume, rebuild: flag('rebuild'), maxUsd: Number(opt('max-usd', '0')),
})
await Deno.writeTextFile(`${runDir}/cost.json`, JSON.stringify({ usage: r.usage, usd_estimate: Number(r.usd.toFixed(4)), cases_done: r.done, seconds: Math.round((Date.now() - t0) / 1000), stopped_by_budget: r.stopped }, null, 1))
console.log(`hotovo: ${r.done} případů za ${Math.round((Date.now() - t0) / 1000)} s · tokeny in ${r.usage.input_tokens} / out ${r.usage.output_tokens} / cache r ${r.usage.cache_read_input_tokens}` +
  (mode === 'real' ? ` · odhad $${r.usd.toFixed(2)}` : ' · (offline, bez nákladů)'))
console.log(`další kroky:  deno run -A judge.ts --run-id ${runId}${mode === 'fake' ? ' --fake' : ''}   →   deno run -A report.ts --run-id ${runId}`)
