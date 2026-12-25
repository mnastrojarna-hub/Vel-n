// ===== mkt-admin/kick.ts =====
// Probuzení pracovníka: spustí GitHub Actions workflow marketing-worker.yml na větvi main.
// Token MKT_GITHUB_TOKEN = fine-grained token jen pro tento repozitář s právem „Actions: Read and write“.
// Bez tokenu nic nespouští (vrátí důvod). Při vypnutém hlavním vypínači jen pro přípravu (ALWAYS): načtení
// předloh a hledání hlasu — stejný seznam má pracovník (main.js) a první krok workflow.
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { apiError, call, env, masterOn, type Row, type Settings } from '../_shared/mkt/core.ts'

const REPO = () => env('MKT_GITHUB_REPO') || 'mnastrojarna-hub/Vel-n'
const WORKFLOW = 'marketing-worker.yml'
const ALWAYS = ['seed', 'voice']

export function githubHeaders(): Record<string, string> {
  return {
    Authorization: `Bearer ${env('MKT_GITHUB_TOKEN')}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'mkt-admin',
    'Content-Type': 'application/json',
  }
}
export const workflowUrl = () => `https://api.github.com/repos/${REPO()}/actions/workflows/${WORKFLOW}`

/** check = jen ověřit přístupy pracovníka (z Velínu; běh sám skončí, když je vypnuto nebo není práce). */
export async function kickWorker(sb: SupabaseClient, s: Settings, by: 'service' | 'manager', check = false): Promise<Row> {
  const force = check && by === 'manager'
  if (!env('MKT_GITHUB_TOKEN')) return { success: false, error: 'no_github_token' }
  let q = sb.from('mkt_jobs').select('id', { count: 'exact', head: true }).eq('status', 'queued')
  if (!masterOn(s)) q = q.in('kind', ALWAYS)
  const { count } = await q
  if (!force && !count && !masterOn(s)) return { success: false, error: 'master_off' }
  if (!force && !count) return { success: true, started: false, reason: 'nothing_queued' }
  // z Velínu nejvýš jednou za minutu (pracovník si při jednom běhu vezme celou frontu)
  const last = Date.parse(String(s.runtime.kick_at || '')) || 0
  if (by === 'manager' && Date.now() - last < 60_000) return { success: true, started: false, reason: 'recently_started' }
  const r = await call(`${workflowUrl()}/dispatches`, {
    method: 'POST', headers: githubHeaders(), body: JSON.stringify({ ref: 'main', inputs: { check: force ? 'true' : 'false' } }),
  })
  if (!r.ok) return { success: false, error: 'github_failed', detail: apiError(r) }
  const runtime = { ...s.runtime, kick_at: new Date().toISOString() }
  await sb.from('mkt_settings').update({ value: runtime, updated_at: new Date().toISOString() }).eq('key', 'runtime')
  return { success: true, started: true, queued: count }
}
