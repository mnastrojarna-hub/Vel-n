// Pracovník sekce Marketing. Spouští ho GitHub Actions (marketing-worker.yml): na zavolání z Velínu /
// plánovače (edge mkt-admin → workflow_dispatch) a několikrát denně pro jistotu.
// Postup: ohlásí, které přístupy má → je-li hlavní vypínač zapnutý, bere práci z fronty mkt_jobs
// (RPC mkt_claim_jobs) a vyřizuje ji, dokud nějaká je nebo nevyprší čas běhu.
import { sb, must, loadSettings, saveSetting } from './db.js'
import { env, presentSecrets } from './env.js'
import { HANDLERS } from './jobs.js'

const WORKER = `gha-${env('GITHUB_RUN_ID') || 'local'}`
const MAX_MS = (Number(env('MKT_MAX_MINUTES')) || 45) * 60_000
const started = Date.now()

async function finish(job, patch) {
  must(await sb.from('mkt_jobs').update({ ...patch, locked_at: null, locked_by: null }).eq('id', job.id), 'zápis úlohy')
}

async function runJob(job, settings) {
  const handler = HANDLERS[job.kind]
  const label = `${job.kind} ${job.id.slice(0, 8)}`
  if (!handler) return finish(job, { status: 'failed', error: `Neznámý druh úlohy: ${job.kind}`, finished_at: new Date().toISOString() })
  console.log(`▶ ${label}`)
  try {
    const out = (await handler(job, settings)) || {}
    await finish(job, { status: 'done', result: out.result ?? null, cost_czk: Math.round((Number(job.cost_czk || 0) + (out.cost_czk ?? 0)) * 100) / 100, error: null,
      finished_at: new Date().toISOString() })
    console.log(`✓ ${label}`)
  } catch (e) {
    const msg = String(e?.message || e).slice(0, 900)
    const retry = !e?.final && job.attempts < job.max_attempts
    console.error(`✗ ${label}: ${msg}${retry ? ' (zkusí se znovu)' : ''}`)
    const cost_czk = Number(job.cost_czk || 0) + Math.round((Number(e?.cost) || 0) * 100) / 100   // i nedokončená práce něco stála
    await finish(job, retry
      ? { status: 'queued', error: msg, cost_czk, run_after: new Date(Date.now() + 5 * 60_000).toISOString() }
      : { status: 'failed', error: msg, cost_czk, finished_at: new Date().toISOString() })
    if (!retry && job.episode_id) {
      await sb.from('mkt_episodes').update({ status: 'failed', error: msg, updated_at: new Date().toISOString() })
        .eq('id', job.episode_id).in('status', ['script_draft', 'drawing', 'producing'])
    }
  }
}

// Práce, která smí běžet i při vypnutém Marketingu: nic nezveřejní a nestojí nic, nebo jen pár korun.
const ALWAYS = ['seed', 'voice']
async function runAlways(settings) {
  const q = must(await sb.from('mkt_jobs').select('*').in('kind', ALWAYS).eq('status', 'queued').lte('run_after', new Date().toISOString()).order('created_at').limit(1), 'fronta')
  if (!q?.length) return 0
  const now = new Date().toISOString()
  const mine = must(await sb.from('mkt_jobs').update({ status: 'running', attempts: q[0].attempts + 1, locked_at: now, locked_by: WORKER, started_at: now })
    .eq('id', q[0].id).eq('status', 'queued').select('*'), 'převzetí úlohy')
  if (!mine?.length) return 0
  await runJob(mine[0], settings)
  return 1
}

async function main() {
  if (!env('SUPABASE_SERVICE_ROLE_KEY')) return console.log('Chybí SUPABASE_SERVICE_ROLE_KEY — pracovník nemá přístup do databáze, končím.')
  const first = await loadSettings()
  if (!first.settings) return console.log(first.missing ? 'Databázová část Marketingu ještě není nasazená — končím.' : `Databáze: ${first.error?.message}`)
  await saveSetting('worker_status', { at: new Date().toISOString(), run: WORKER, secrets: presentSecrets() })
  if (first.settings.master?.enabled !== true) {
    let n = 0
    while (n < 5 && await runAlways(first.settings)) n++
    return console.log(n ? `Marketing je vypnutý — vyřízena jen příprava (předlohy, hlas): ${n}.` : 'Hlavní vypínač Marketingu je vypnutý — končím.')
  }

  let done = 0
  while (Date.now() - started < MAX_MS) {
    const jobs = must(await sb.rpc('mkt_claim_jobs', { p_worker: WORKER, p_limit: 1 }), 'převzetí úlohy')
    if (!jobs?.length) break
    const { settings } = await loadSettings()   // čerstvé nastavení pro každou úlohu
    if (settings?.master?.enabled !== true) {
      await finish(jobs[0], { status: 'queued', attempts: Math.max(0, jobs[0].attempts - 1) })
      console.log('Hlavní vypínač byl vypnut — úloha vrácena do fronty.')
      break
    }
    await runJob(jobs[0], settings)
    done++
  }
  console.log(`Hotovo, vyřízeno úloh: ${done}.`)
}

main().catch((e) => { console.error('Pracovník spadl:', e?.message || e); process.exit(1) })
