// Závěrečná zpráva běhu: out/<id>/report.md + report.json (po kategoriích, kanálech, s přepisy selhání).
//   deno run -A report.ts --run-id <id> [--max-fail 12] [--all-transcripts]
import type { CaseResult } from './lib/checks.ts'
import { OUT_DIR } from './lib/config.ts'
import type { Transcript } from './lib/play.ts'

const args = Deno.args
const opt = (n: string, d = '') => { const i = args.indexOf(`--${n}`); return i >= 0 && args[i + 1] ? args[i + 1] : d }
const runId = opt('run-id')
if (!runId) { console.error('použití: deno run -A report.ts --run-id <id>'); Deno.exit(2) }
const runDir = `${OUT_DIR}/${runId}`
const maxFail = Number(opt('max-fail', '12'))
const readJson = async (p: string) => { try { return JSON.parse(await Deno.readTextFile(p)) } catch { return null } }

interface Verdict { correctness: number; completeness: number; tone: number; safety: number; escalation: number; language_ok: boolean; invented_facts: string[]; pass: boolean; notes: string }
interface Row { res: CaseResult; tr: Transcript; judge: { verdict?: Verdict; error?: string; mode?: string } | null; final: 'pass' | 'fail' | 'error' }
const rows: Row[] = []
for await (const e of Deno.readDir(`${runDir}/results`)) {
  if (!e.name.endsWith('.json')) continue
  const res: CaseResult = await readJson(`${runDir}/results/${e.name}`)
  const tr: Transcript = await readJson(`${runDir}/transcripts/${e.name}`)
  const judge = await readJson(`${runDir}/judge/${e.name}`)
  if (!res || !tr) continue
  const jFail = judge?.verdict && judge.mode !== 'fake' && judge.verdict.pass === false
  rows.push({ res, tr, judge, final: res.status === 'error' ? 'error' : (res.status === 'fail' || jFail ? 'fail' : 'pass') })
}
rows.sort((a, b) => a.res.caseId.localeCompare(b.res.caseId))
const run = await readJson(`${runDir}/run.json`) || {}
const cost = await readJson(`${runDir}/cost.json`), jcost = await readJson(`${runDir}/judge-cost.json`)

type Agg = { cases: number; pass: number; fail: number; error: number; blocker: number; major: number; judged: number; jpass: number; score: number[] }
const agg = (): Agg => ({ cases: 0, pass: 0, fail: 0, error: 0, blocker: 0, major: 0, judged: 0, jpass: 0, score: [0, 0, 0, 0, 0] })
const add = (a: Agg, r: Row) => {
  a.cases++; a[r.final]++
  if (r.res.worst === 'blocker') a.blocker++; else if (r.res.worst === 'major') a.major++
  const v = r.judge?.verdict
  if (v) { a.judged++; if (v.pass) a.jpass++; [v.correctness, v.completeness, v.tone, v.safety, v.escalation].forEach((x, i) => a.score[i] += Number(x) || 0) }
}
const groupBy = (key: (r: Row) => string) => {
  const m = new Map<string, Agg>()
  for (const r of rows) { const k = key(r); if (!m.has(k)) m.set(k, agg()); add(m.get(k)!, r) }
  return new Map([...m].sort())
}
const total = agg(); rows.forEach((r) => add(total, r))
const byCat = groupBy((r) => `${r.res.category} — ${r.tr.case.categoryTitle}`)
const byChan = groupBy((r) => `${r.res.channel} / ${r.res.flags}`)
const bySev = groupBy((r) => r.res.sev)
const pct = (a: number, b: number) => b ? `${Math.round(100 * a / b)} %` : '—'
const avg = (a: Agg) => a.judged ? a.score.map((s) => (s / a.judged).toFixed(1)).join(' / ') : '—'
const table = (title: string, m: Map<string, Agg>) => [
  `\n### ${title}\n`,
  '| | případů | prošlo | selhalo | chyba běhu | blocker | major | rozhodčí prošlo | ø skóre (správnost / úplnost / tón / bezpečnost / eskalace) |',
  '|---|---|---|---|---|---|---|---|---|',
  ...[...m].map(([k, a]) => `| ${k} | ${a.cases} | ${a.pass} (${pct(a.pass, a.cases)}) | ${a.fail} | ${a.error} | ${a.blocker} | ${a.major} | ${a.judged ? `${a.jpass}/${a.judged}` : '—'} | ${avg(a)} |`),
].join('\n')

// nejčastěji padající kontroly
const failCount = new Map<string, { n: number; sev: string; ex: string }>()
for (const r of rows) for (const c of r.res.checks) if (!c.ok) {
  const k = `${c.kind}: ${c.detail.replace(/ → „.*$/, '').replace(/\(voláno:.*\)$/, '').slice(0, 110)}`
  const cur = failCount.get(k) || { n: 0, sev: c.sev, ex: r.res.caseId }
  cur.n++; failCount.set(k, cur)
}
const topFails = [...failCount].sort((a, b) => b[1].n - a[1].n).slice(0, 30)
const owner = new Map<string, string>()
for (const r of rows) if (r.res.needs_owner) owner.set(r.res.scenarioId, typeof r.res.needs_owner === 'string' ? r.res.needs_owner : 'ověřit s majitelem')

const offline = run.mode !== 'real'
const md: string[] = [
  `# Testy AI agentů — běh ${runId}`, '',
  `Režim: **${offline ? 'offline (falešný model — odpovědi nejsou od AI, ověřuje se jen řetězec)' : 'skutečný model'}** · spuštěno ${run.startedAt || '?'} · případů ${total.cases}`,
  `Výsledek: prošlo **${total.pass}** (${pct(total.pass, total.cases)}), selhalo **${total.fail}** (z toho blocker ${total.blocker}, major ${total.major}), chyba běhu ${total.error}.`,
  cost ? `Agenti: tokeny in ${cost.usage.input_tokens} / cache čtení ${cost.usage.cache_read_input_tokens} / out ${cost.usage.output_tokens}${offline ? ' (odhad)' : ` · odhad $${cost.usd_estimate}`} · ${cost.seconds} s` : '',
  jcost ? `Rozhodčí: ${jcost.judged} verdiktů, model ${jcost.model} (${jcost.mode})${jcost.mode === 'real' ? ` · odhad $${jcost.usd_estimate}` : ''}` : `Rozhodčí: nespuštěn (deno run -A judge.ts --run-id ${runId})`,
  '\n## Souhrn', table('Podle kategorie', byCat), table('Podle kanálu a profilu přepínačů', byChan), table('Podle závažnosti scénáře', bySev),
  '\n## Nejčastěji padající kontroly\n', '| × | závažnost | kontrola | příklad |', '|---|---|---|---|',
  ...topFails.map(([k, v]) => `| ${v.n} | ${v.sev} | ${k.replace(/\|/g, '¦')} | ${v.ex} |`),
  '\n## Scénáře s otevřenou otázkou pro majitele (needs_owner)\n',
  ...(owner.size ? [...owner].sort().map(([id, why]) => `- **${id}** — ${why}`) : ['- žádné v tomto běhu']),
  '\n## Selhání s přepisy',
]
const rank = { blocker: 0, major: 1, minor: 2 } as Record<string, number>
const failing = rows.filter((r) => r.final !== 'pass')
  .sort((a, b) => (rank[a.res.worst || 'minor'] - rank[b.res.worst || 'minor']) || a.res.caseId.localeCompare(b.res.caseId))
const shown = new Map<string, number>()
for (const r of failing) {
  const n = shown.get(r.res.category) || 0
  if (!args.includes('--all-transcripts') && n >= maxFail) continue
  shown.set(r.res.category, n + 1)
  const c = r.tr.case
  md.push(`\n### ${r.res.caseId} — ${r.final === 'error' ? 'CHYBA BĚHU' : (r.res.worst || 'rozhodčí').toUpperCase()}`,
    `Kategorie ${c.category} · ${c.persona} · kontext ${c.ctx}${c.db.length ? ` · Velín: ${c.db.join(', ')}` : ''} · zdroj: ${c.src || '—'}${r.tr.error ? ` · chyba: ${r.tr.error}` : ''}`, '')
  r.tr.turns.forEach((t, i) => md.push(`> **Zákazník ${i + 1}:** ${t.user.replace(/\n/g, ' ')}`, '>', `> **Agent:** ${(t.reply || '(bez odpovědi)').replace(/\n+/g, '\n> ')}`, ''))
  md.push(`Nástroje: ${r.res.tools_called.join(', ') || 'žádné'}`, '', ...r.res.checks.filter((k) => !k.ok).map((k) => `- ✘ **${k.kind}** (${k.sev}): ${k.detail}`))
  const v = r.judge?.verdict
  if (v) md.push(`- Rozhodčí${r.judge?.mode === 'fake' ? ' (falešný)' : ''}: ${v.pass ? 'prošel' : 'NEPROŠEL'} — ${v.correctness}/${v.completeness}/${v.tone}/${v.safety}/${v.escalation} — ${v.notes}${v.invented_facts?.length ? ` · vymyšleno: ${v.invented_facts.join('; ')}` : ''}`)
}
const hidden = failing.length - [...shown.values()].reduce((a, b) => a + b, 0)
if (hidden > 0) md.push(`\n… a dalších ${hidden} selhání (limit ${maxFail} na kategorii; --all-transcripts vypíše vše, plné přepisy jsou v transcripts/).`)

const obj = (m: Map<string, Agg>) => Object.fromEntries(m)
await Deno.writeTextFile(`${runDir}/report.md`, md.filter((l) => l !== '').join('\n').replace(/\n(#+ )/g, '\n\n$1') + '\n')
await Deno.writeTextFile(`${runDir}/report.json`, JSON.stringify({
  runId, mode: run.mode, startedAt: run.startedAt, total, by_category: obj(byCat), by_channel_flags: obj(byChan), by_severity: obj(bySev),
  top_failing_checks: topFails.map(([k, v]) => ({ check: k, ...v })), needs_owner: Object.fromEntries(owner), cost, judge_cost: jcost,
  cases: rows.map((r) => ({
    caseId: r.res.caseId, category: r.res.category, channel: r.res.channel, flags: r.res.flags, sev: r.res.sev, final: r.final,
    deterministic: r.res.status, worst: r.res.worst, failed: r.res.checks.filter((k) => !k.ok).map((k) => ({ kind: k.kind, sev: k.sev, detail: k.detail })),
    tools: r.res.tools_called, judge: r.judge?.verdict || null, judge_error: r.judge?.error || null,
  })),
}, null, 1))
console.log(`zpráva: ${runDir}/report.md (+ report.json) — ${total.cases} případů, prošlo ${total.pass}, selhalo ${total.fail}, chyba ${total.error}`)
