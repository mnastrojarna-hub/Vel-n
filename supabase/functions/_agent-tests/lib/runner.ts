// Běh skupin případů: čistá DB na skupinu, workery, fronta s omezením souběhu, opakování, pokračování.
import { buildTemplate, resetRunDb, startCore, startWorkers, stopAll, tagFile, tapFile } from '../backend/stack.ts'
import { addUsage, costUsd, zeroUsage } from './anthropic.ts'
import { type CaseResult, evaluate } from './checks.ts'
import { type PlayEnv, playCase, type Transcript } from './play.ts'
import { loadRegistry, type Registry, render } from './registry.ts'
import type { Case, Fact, Matrix } from './scenarios.ts'

export interface RunOpts {
  runDir: string; mode: 'fake' | 'real'; dump: boolean; concurrency: number; retries: number
  resume: boolean; rebuild: boolean; maxUsd: number; dumpRefs?: boolean
}
const exists = async (p: string) => { try { await Deno.stat(p); return true } catch { return false } }
const safe = (id: string) => id.replace(/[^A-Za-z0-9_.@-]/g, '_')
export const transcriptPath = (runDir: string, caseId: string) => `${runDir}/transcripts/${safe(caseId)}.json`

export async function loadBlob(runDir: string, ref: string): Promise<unknown> {
  try { return JSON.parse(await Deno.readTextFile(`${runDir}/blobs/${ref}.json`)) } catch { return null }
}
/** text systémového promptu (string nebo bloky) — pro kontrolu čísel a výpis */
export function systemText(sys: unknown): string {
  if (typeof sys === 'string') return sys
  if (Array.isArray(sys)) return sys.map((b) => (b as { text?: string }).text || '').join('\n\n')
  return ''
}

export async function evaluateTranscript(tr: Transcript, facts: Record<string, Fact>, reg: Registry, runDir: string): Promise<CaseResult> {
  const refs = [...new Set(tr.api_calls.map((a) => a.system_ref))]
  const sys = await Promise.all(refs.map(async (r) => systemText(await loadBlob(runDir, `system-${r}`))))
  return evaluate(tr, facts, reg, sys)
}

export async function runAll(cases: Case[], matrix: Matrix, facts: Record<string, Fact>, o: RunOpts) {
  for (const d of ['transcripts', 'blobs', 'results', 'registry', ...(o.dump ? ['dump'] : [])]) await Deno.mkdir(`${o.runDir}/${d}`, { recursive: true })
  await buildTemplate(o.rebuild)
  await startCore(o.runDir)
  const groups = new Map<string, Case[]>()
  for (const c of cases) groups.set(c.groupKey, [...(groups.get(c.groupKey) || []), c])
  const usage = zeroUsage()
  let usd = 0, done = 0, stopped = false
  try {
    let gi = 0
    for (const [key, list] of groups) {
      gi++
      let todo = list
      if (o.resume) {
        const keep: Case[] = []
        for (const c of list) {
          const p = transcriptPath(o.runDir, c.caseId)
          if (await exists(p) && JSON.parse(await Deno.readTextFile(p)).status === 'ok') continue
          keep.push(c)
        }
        todo = keep
      }
      if (todo.length === 0 || stopped) continue
      const [fl, ...db] = key.split('+')
      const sql = [...matrix.flags[fl].sql, ...db.flatMap((d) => {
        if (!matrix.overrides[d]) throw new Error(`neznámá změna DB „${d}“`)
        return matrix.overrides[d].sql
      })]
      await resetRunDb(sql, o.runDir)
      const registry = await loadRegistry()
      await Deno.writeTextFile(`${o.runDir}/registry/${safe(key)}.json`, JSON.stringify(registry, null, 1))
      const n = Math.min(o.concurrency, todo.length)
      // skripty falešného modelu (jen offline): značka tahu → tooly + odpověď
      const scripts: Record<string, unknown> = {}
      for (const c of todo) if (c.fake) {
        const fake = JSON.parse(render(JSON.stringify(c.fake), registry, 'text'))
        for (let i = 0; i < c.turns.length; i++) scripts[`${c.caseId}#${i}`] = fake
      }
      await Deno.writeTextFile(`${o.runDir}/fake-scripts.json`, JSON.stringify(scripts))
      await startWorkers(n, o.mode, o.runDir)
      console.log(`▶ skupina ${gi}/${groups.size} „${key}“: ${todo.length} případů, souběh ${n}`)
      const queue = [...todo]
      await Promise.all(Array.from({ length: n }, async (_x, w) => {
        const env: PlayEnv = { runDir: o.runDir, worker: w, mode: o.mode, matrix, registry, tagFile: tagFile(o.runDir, w),
          tapFiles: { web: tapFile(o.runDir, w, 'web'), app: tapFile(o.runDir, w, 'app') } }
        while (queue.length && !stopped) {
          const c = queue.shift()!
          let tr: Transcript | null = null
          for (let a = 1; a <= 1 + o.retries; a++) {
            tr = await playCase(c, env)
            tr.attempts = a
            if (tr.status === 'ok') break
            await new Promise((r) => setTimeout(r, 800 * a))
          }
          await Deno.writeTextFile(transcriptPath(o.runDir, c.caseId), JSON.stringify(tr, null, 1))
          const res = await evaluateTranscript(tr!, facts, registry, o.runDir)
          await Deno.writeTextFile(`${o.runDir}/results/${safe(c.caseId)}.json`, JSON.stringify(res, null, 1))
          if (o.dump) await writeDump(tr!, o.runDir, !!o.dumpRefs)
          for (const call of tr!.api_calls) { addUsage(usage, call.usage || undefined); usd += costUsd(call.model, call.usage || undefined) }
          done++
          if (done % 10 === 0 || o.mode === 'real') console.log(`  ${done}/${cases.length} ${c.caseId} → ${res.status}${o.mode === 'real' ? ` · $${usd.toFixed(2)}` : ''}`)
          if (o.maxUsd > 0 && usd >= o.maxUsd) { stopped = true; console.log(`■ dosažen strop nákladů $${o.maxUsd} — končím (pokračuj s --resume)`) }
        }
      }))
    }
  } finally { await stopAll() }
  return { usage, usd, done, stopped }
}

/** --dump: přesně to, co by funkce poslala modelu (system + tools + messages), pro každý tah. */
async function writeDump(tr: Transcript, runDir: string, refs: boolean) {
  const turns = []
  for (let i = 0; i < tr.turns.length; i++) {
    const calls = tr.api_calls.filter((a) => a.turn === i)
    const first = calls[0]
    turns.push({
      user: tr.turns[i].user, requests: calls.length,
      first_request: first ? { ...first.params,
        system: refs ? { $ref: `blobs/system-${first.system_ref}.json` } : await loadBlob(runDir, `system-${first.system_ref}`),
        tools: refs ? { $ref: `blobs/tools-${first.tools_ref}.json` } : await loadBlob(runDir, `tools-${first.tools_ref}`), messages: first.messages } : null,
      followup_messages: calls.slice(1).map((a) => a.messages),
    })
  }
  await Deno.writeTextFile(`${runDir}/dump/${safe(tr.caseId)}.json`, JSON.stringify({ caseId: tr.caseId, channel: tr.case.channel, flags: tr.case.flags, db: tr.case.db, turns }, null, 1))
}
