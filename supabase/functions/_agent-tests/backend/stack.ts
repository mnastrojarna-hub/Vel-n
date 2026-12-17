// Správa lokálních procesů: PostgREST, brána, falešný Anthropic, workery obou edge funkcí.
// Každá „skupina“ scénářů (profil přepínačů + změny „ve Velínu“) dostane čistou kopii DB ze šablony.
import { AGENTS, CACHE_DIR, FAKE_ANTHROPIC_URL, GATEWAY_URL, HARNESS_DIR, JWT_SECRET, PG, PORTS, POSTGREST_VERSION, psql, signJwt, sleep, waitHttp } from '../lib/config.ts'

type Proc = { name: string; child: Deno.ChildProcess }
const procs: Proc[] = []
const dec = new TextDecoder()

function spawn(name: string, cmd: string, args: string[], env: Record<string, string>, logFile: string, clearEnv = true): Proc {
  const base: Record<string, string> = {}
  for (const k of ['PATH', 'HOME', 'DENO_DIR', 'LANG', 'TZ']) { const v = Deno.env.get(k); if (v) base[k] = v }
  const log = Deno.openSync(logFile, { create: true, append: true, write: true })
  const child = new Deno.Command(cmd, { args, env: { ...base, ...env }, clearEnv, stdout: 'piped', stderr: 'piped' }).spawn()
  const pump = async (s: ReadableStream<Uint8Array>) => { for await (const c of s) { try { log.writeSync(c) } catch { /* log zavřen */ } } }
  void pump(child.stdout); void pump(child.stderr)
  void child.status.then(() => { try { log.close() } catch { /* už zavřen */ } })
  const p = { name, child }
  procs.push(p)
  return p
}

async function kill(match: (n: string) => boolean) {
  for (let i = procs.length - 1; i >= 0; i--) {
    if (!match(procs[i].name)) continue
    try { procs[i].child.kill('SIGTERM') } catch { /* už skončil */ }
    await Promise.race([procs[i].child.status, sleep(3000)])
    procs.splice(i, 1)
  }
}
export const stopAll = () => kill(() => true)

export async function ensurePostgrest(): Promise<string> {
  const bin = Deno.env.get('AGENT_T_POSTGREST_BIN') || `${CACHE_DIR}/postgrest`
  try { await Deno.stat(bin); return bin } catch { /* stáhneme */ }
  await Deno.mkdir(CACHE_DIR, { recursive: true })
  const url = `https://github.com/PostgREST/postgrest/releases/download/${POSTGREST_VERSION}/postgrest-${POSTGREST_VERSION}-linux-static-x64.tar.xz`
  console.log(`· stahuji PostgREST ${POSTGREST_VERSION}`)
  const sh = `set -e; cd '${CACHE_DIR}'; curl -fsSL -o pgrst.tar.xz '${url}'; tar -xJf pgrst.tar.xz; rm -f pgrst.tar.xz; chmod +x postgrest`
  const r = await new Deno.Command('bash', { args: ['-c', sh], stdout: 'inherit', stderr: 'inherit' }).output()
  if (!r.success) throw new Error('PostgREST se nepodařilo stáhnout — nastav AGENT_T_POSTGREST_BIN na existující binárku')
  return bin
}

export async function buildTemplate(force: boolean) {
  let fresh = false
  try {
    const built = await psql(PG.template, `select value = agent_fx.d(0)::text from agent_fx.meta where key = 'built_on'`)
    fresh = built === 't'
  } catch { /* šablona neexistuje */ }
  if (fresh && !force) return
  const r = await new Deno.Command('bash', { args: [`${HARNESS_DIR}/backend/build-db.sh`], stdout: 'inherit', stderr: 'piped' }).output()
  if (!r.success) throw new Error('build-db.sh selhal: ' + dec.decode(r.stderr).split('\n').filter((l) => !/NOTICE/.test(l)).slice(-6).join('\n'))
}

/** Čistá kopie DB pro skupinu + profil přepínačů + SQL změny „z Velína“; restart PostgREST. */
export async function resetRunDb(sqlStatements: string[], runDir: string) {
  await kill((n) => n === 'postgrest')
  await psql('postgres', `select pg_terminate_backend(pid) from pg_stat_activity where datname in ('${PG.run}', '${PG.template}') and pid <> pg_backend_pid()`)
  await psql('postgres', `drop database if exists ${PG.run}`)
  await psql('postgres', `create database ${PG.run} template ${PG.template}`)
  for (const s of sqlStatements) await psql(PG.run, s)
  await psql(PG.run, `update app_settings set value = to_jsonb(extract(epoch from clock_timestamp())::text) where key = 'ai_kb_version'`)
  const conf = `${runDir}/postgrest.conf`
  await Deno.writeTextFile(conf, [
    `db-uri = "postgres://agent_t_rest@/${PG.run}?host=${PG.host}&port=${PG.port}"`,
    'db-schemas = "public"', 'db-anon-role = "anon"', `jwt-secret = "${JWT_SECRET}"`,
    'server-host = "127.0.0.1"', `server-port = ${PORTS.postgrest}`, 'db-pool = 20', '',
  ].join('\n'))
  spawn('postgrest', await ensurePostgrest(), [conf], {}, `${runDir}/logs/postgrest.log`)
  if (!await waitHttp(`http://127.0.0.1:${PORTS.postgrest}/`, 20000)) throw new Error('PostgREST nenaběhl (viz logs/postgrest.log)')
}

export async function startCore(runDir: string) {
  await Deno.mkdir(`${runDir}/logs`, { recursive: true })
  await Deno.mkdir(`${runDir}/tap`, { recursive: true })
  spawn('gateway', 'deno', ['run', '-A', `${HARNESS_DIR}/backend/gateway.ts`], { AGENT_T_STUB_LOG: `${runDir}/tap/stubs.jsonl` }, `${runDir}/logs/gateway.log`)
  await startFake(runDir)
  if (!await waitHttp(`${GATEWAY_URL}/__health`)) throw new Error('brána nenaběhla (viz logs/gateway.log)')
}
/** Falešné Anthropic API (offline režimy; používá ho i rozhodčí s --fake). Plný záznam požadavků jen s AGENT_T_DEBUG=1. */
export async function startFake(runDir: string) {
  await Deno.mkdir(`${runDir}/logs`, { recursive: true })
  await Deno.mkdir(`${runDir}/tap`, { recursive: true })
  spawn('fake', 'deno', ['run', '-A', `${HARNESS_DIR}/backend/fake-anthropic.ts`],
    { ...(Deno.env.get('AGENT_T_DEBUG') ? { AGENT_T_FAKE_LOG: `${runDir}/tap/fake-requests.jsonl` } : {}), AGENT_T_FAKE_SCRIPTS: `${runDir}/fake-scripts.json` }, `${runDir}/logs/fake-anthropic.log`)
  if (!await waitHttp(`${FAKE_ANTHROPIC_URL}/__health`)) throw new Error('falešný Anthropic nenaběhl')
}

export const tapFile = (runDir: string, w: number, agent: string) => `${runDir}/tap/w${w}-${agent}.jsonl`
export const tagFile = (runDir: string, w: number) => `${runDir}/tap/w${w}.tag`

/** (Re)start workerů: N párů procesů (web + app). mode real = skutečné api.anthropic.com s klíčem z env. */
export async function startWorkers(n: number, mode: 'fake' | 'real', runDir: string) {
  await kill((x) => x.startsWith('worker'))
  const service = await signJwt({ role: 'service_role' })
  const apiKey = mode === 'real' ? (Deno.env.get('ANTHROPIC_API_KEY') || '') : 'fake-key-offline'
  if (mode === 'real' && !apiKey) throw new Error('--run vyžaduje ANTHROPIC_API_KEY v prostředí')
  const net: Record<string, string> = {}
  if (mode === 'real') for (const k of ['HTTPS_PROXY', 'https_proxy', 'NO_PROXY', 'no_proxy', 'DENO_CERT', 'DENO_TLS_CA_STORE', 'SSL_CERT_FILE']) { const v = Deno.env.get(k); if (v) net[k] = v }
  for (let w = 0; w < n; w++) {
    for (const [key, a] of Object.entries(AGENTS)) {
      const port = PORTS.workers + w * 2 + (key === 'web' ? 0 : 1)
      spawn(`worker${w}-${key}`, 'deno', ['run', '-A', '--no-check', `${HARNESS_DIR}/backend/launcher.ts`, a.entry], {
        ...net, SUPABASE_URL: GATEWAY_URL, SUPABASE_SERVICE_ROLE_KEY: service, SUPABASE_ANON_KEY: await signJwt({ role: 'anon' }),
        ANTHROPIC_API_KEY: apiKey, AGENT_T_PORT: String(port), AGENT_T_MODE: mode, AGENT_T_FAKE_URL: FAKE_ANTHROPIC_URL,
        AGENT_T_TAP_FILE: tapFile(runDir, w, key), AGENT_T_TAG_FILE: tagFile(runDir, w), AGENT_T_BLOB_DIR: `${runDir}/blobs`,
      }, `${runDir}/logs/worker${w}-${key}.log`)
    }
  }
  for (let w = 0; w < n; w++) for (const off of [0, 1]) {
    if (!await waitHttp(`http://127.0.0.1:${PORTS.workers + w * 2 + off}/`, 60000)) throw new Error(`worker ${w}/${off} nenaběhl (viz logs/)`)
  }
}
