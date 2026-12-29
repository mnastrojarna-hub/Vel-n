import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { ask, tell } from '../lib/ask'
import { plural } from '../lib/format'
import { staffErr } from '../lib/staffError'
import { Empty, LoadError } from '../components/ui/States'
import Group from './pobocky/Group'
import CmdStatus from './pobocky/CmdStatus'
import { isOnline } from './pobocky/deviceOnline'
import { Btn, Chip, HintChip, ErrorBoundary, formatAge, ageSeconds, txt, num, arr, isRpiDevice } from './BranchRpiUi'
import { HintList } from './BranchRpiTouchHint'
import { NetworkDetail, obj } from './BranchRpiDiagNetwork'
import { ProtocolView } from './BranchRpiDiagProtocol'

// ─── Kompletní diagnostika pobočky — řídicí jednotka (Raspberry) ─────────────
// Spuštění: příkaz `diagnostics` (kiosk_commands) s params {mode: 'full'|'network', cameras, reason}. RPi provede
// síť (rozhraní, LTE, internet, Velín, moduly, LAN, ARP) a v režimu full navíc software, konfiguraci, HW test zón
// (světlo/zelená/tón — jen v prázdných kójích, zámek se NIKDY nespíná), napájení (FV) a kamery; report + `protocol`
// uloží přes RPC kiosk_report_diagnostics → tabulka kiosk_diagnostics. Stejný protokol se zobrazí i na displeji.
// Report je JSON ze zařízení — každá hodnota se vykresluje přes txt()/num()/arr() (nevěřit tvaru).
// Staré reporty (bez `protocol`) se zobrazí jako dřív: jen technický detail sítě (BranchRpiDiagNetwork).

const WAIT_MAX_MS = 300 * 1000   // full běh trvá 1–4 min (limit na jednotce 240 s) + doručení reportu
const POLL_MS = 5000
// 2026-09-28 (rozhodnutí majitele): Velín ukazuje JEN poslední report každé jednotky; DB drží jen poslední
// (RPC kiosk_report_diagnostics LIMIT 1 — 20260928_kiosk_diag_latest_only.sql). Žádná historie, žádné mazání, žádný export.
const COLS = 'id, device_id, report_id, source, ok, problems, summary, app_version, started_at, finished_at, created_at'
// `source` ukládá jednotka: velin (příkaz z Velína), service_panel, ui / diag_ui (kód zadaný na displeji —
// hlavní klávesnice / setup obrazovka), local_code, service_code (dokumentovaný enum)
const SOURCE_CZ = {
  local_code: 'kód na displeji', service_code: 'servisní heslo', service_panel: 'servisní panel', velin: 'Velín',
  ui: 'kód na displeji', diag_ui: 'kód na displeji (setup)',
}
const MODE_CZ = { full: 'kompletní', network: 'jen síť' }

// Kamery pro test na jednotce (kontrakt §1): jen názvy/URL, nic dalšího (control_url je akce — netestuje se)
const camerasParam = cameras => arr(cameras).map(c => {
  const cam = obj(c)
  return { name: txt(cam.name), kind: txt(cam.kind), snapshot_url: cam.snapshot_url ? String(cam.snapshot_url) : null, stream_url: cam.stream_url ? String(cam.stream_url) : null }
})

// Průběh běhu z kiosk_devices.status.diagnostics ({running, step_title, done[], steps[]}) — status se hlásí á 30 s;
// `diag` = čerstvě načtený status.diagnostics (prop `devices` se během čekání neobnovuje)
function progressText(diag) {
  const d = obj(diag)
  if (d.running !== true) return null
  const total = arr(d.steps).length, done = arr(d.done).length
  const step = txt(d.step_title ?? d.step)   // mezi kroky je step null → „?“
  return `krok ${step === '—' || step === '' ? '?' : step}${total ? ` (${Math.min(done + 1, total)}/${total})` : ''}`
}

// Trvání běhu v sekundách (started_at/finished_at řádku) — null = neznámé
function durationOf(r) {
  const a = new Date(r.started_at).getTime(), b = new Date(r.finished_at).getTime()
  return Number.isFinite(a) && Number.isFinite(b) && b >= a ? Math.round((b - a) / 1000) : null
}

// Načte celý report (sloupec `report` se v seznamu nečte — může mít stovky KiB) a vybere zobrazení
function ReportView({ row, deviceName }) {
  const [r, setR] = useState(null)
  const [err, setErr] = useState(null)
  useEffect(() => {
    let alive = true
    supabase.from('kiosk_diagnostics').select('report').eq('id', row.id).single()
      .then(({ data, error }) => { if (!alive) return; if (error) setErr(staffErr(error, 'Protokol se nepodařilo načíst.')); else setR(obj(data?.report)) })
    return () => { alive = false }
  }, [row.id])
  if (err) return <div className="text-[12px]" style={{ color: '#dc2626' }}>{err}</div>
  if (!r) return <div className="text-[12px]" style={{ color: '#6b8c7a' }}>Načítám protokol…</div>
  if (arr(r.protocol).length > 0) return <ProtocolView r={r} row={row} deviceName={deviceName} />
  return (
    <div>
      <div className="text-[11px] mt-2" style={{ color: '#6b8c7a' }}>Starší výsledek bez protokolu — vidíte jen technický detail sítě.</div>
      <NetworkDetail r={r} />
    </div>
  )
}

const NETWORK_ONLY_TITLE = 'Jen síťové kroky (rozhraní, LTE, internet, Velín, moduly, LAN, ARP) — bez testu zón, 10–60 s'

function RunRow({ r, deviceName, now, open, onToggle, onDelete }) {
  const s = obj(r.summary), problems = arr(r.problems), warnings = arr(s.warnings)
  const age = ageSeconds(r.created_at, now)
  const devOk = num(s.devices_ok), devTotal = num(s.devices_total)
  const zOk = num(s.zones_ok), zTotal = num(s.zones_total)
  const mode = MODE_CZ[txt(s.mode)] || (s.checks ? 'kompletní' : 'jen síť')
  const dur = durationOf(r)
  const hasProtocol = !!s.checks   // summary.checks vyplňuje jen nová jednotka (report s `protocol`)
  return (
    <div className="p-2 rounded-lg" style={{ background: r.ok ? '#f8fcfa' : '#fff7f7', border: `1px solid ${r.ok ? '#d4e8e0' : '#fca5a5'}` }}>
      <div className="flex items-center gap-2 flex-wrap text-sm" style={{ color: '#1a2e22' }}>
        <Chip tone={r.ok ? 'green' : 'red'}>{r.ok ? 'V pořádku' : plural(problems.length, 'problém', 'problémy', 'problémů')}</Chip>
        {warnings.length > 0 && <Chip tone="amber">{warnings.length} varování</Chip>}
        <span className="font-bold">{new Date(r.created_at).toLocaleString('cs-CZ')}</span>
        <span className="text-[11px]" style={{ color: '#6b8c7a' }}>({formatAge(age)})</span>
        <span className="text-[12px]">{deviceName} · {SOURCE_CZ[r.source] || txt(r.source)} · v{txt(r.app_version ?? '?')}</span>
        <Chip tone={mode === 'kompletní' ? 'blue' : 'gray'}>{mode}</Chip>
        {mode === 'kompletní' && zTotal != null && <HintChip tone={zTotal > 0 && zOk === zTotal ? 'green' : 'amber'} title="Zóny bez problému / celkem (0 = nespárováno / bez zapojení)">zóny {zOk ?? '?'}/{zTotal}</HintChip>}
        <Chip tone={s.internet ? 'green' : 'red'}>{s.internet ? 'internet OK' : 'bez internetu'}</Chip>
        {s.lte != null && <Chip tone={s.lte === 'connected' ? 'blue' : 'amber'}>LTE {s.lte === 'connected' ? 'připojené' : txt(s.lte)}</Chip>}
        <Chip tone={devOk != null && devOk === devTotal ? 'green' : 'amber'}>moduly {devOk ?? '?'}/{devTotal ?? '?'}</Chip>
        {num(s.hosts) != null && <Chip tone="gray">na síti zařízení: {num(s.hosts)}</Chip>}
        {dur != null && <Chip tone="gray">{dur} s</Chip>}
        <span className="ml-auto inline-flex items-center gap-1">
          <Btn tone="blue" small onClick={onToggle}>{open ? 'Skrýt' : hasProtocol ? 'Protokol' : 'Detail'}</Btn>
          <Btn tone="red" small onClick={onDelete} title="Smaže tento protokol (nevratné) — další vznikne při příští diagnostice">Smazat</Btn>
        </span>
      </div>
      {problems.length > 0 && (
        <ul className="text-[12px] mt-1 ml-4" style={{ color: '#dc2626', listStyle: 'disc' }}>{problems.map((p, i) => <li key={i}>{txt(p)}</li>)}</ul>
      )}
      {open && <ReportView row={r} deviceName={deviceName} />}
    </div>
  )
}

function RpiDiagnosticsBlock(props) {
  return (
    <ErrorBoundary title="Kompletní diagnostika pobočky">
      <RpiDiagnosticsInner {...props} />
    </ErrorBoundary>
  )
}

function RpiDiagnosticsInner({ branchId, devices, cameras, now, onCommand, servis = false, refreshKey = 0, command }) {
  const rpis = arr(devices).filter(isRpiDevice)
  const [waiting, setWaiting] = useState(null)   // { deviceId, since, mode }
  const [open, setOpen] = useState(null)
  const [rows, setRows] = useState([])
  const [prog, setProg] = useState(null)   // kiosk_devices.status.diagnostics jednotky, na kterou se čeká
  const [loadErr, setLoadErr] = useState(null)
  const devMap = Object.fromEntries(arr(devices).map(d => [d.id, d]))

  // Poslední report každé jednotky pobočky (bez sloupce report — ten se načítá až v detailu); volá se na mount,
  // při „Obnovit“ záložky (refreshKey) a při čekání na nový report
  const fetchRows = useCallback(async () => {
    const { data, error } = await supabase.from('kiosk_diagnostics').select(COLS).eq('branch_id', branchId)
      .order('created_at', { ascending: false }).limit(20)
    setLoadErr(error || null)
    if (error) return
    const latest = new Map()
    for (const r of arr(data)) if (r && r.device_id && !latest.has(r.device_id)) latest.set(r.device_id, r)
    setRows([...latest.values()])
  }, [branchId])
  useEffect(() => { fetchRows() }, [fetchRows, refreshKey])
  // Nový report s problémy se otevře sám — protokol je to, co obsluha chce vidět
  useEffect(() => {
    const first = rows[0]
    if (first && first.ok === false && open == null) setOpen(first.id)
  }, [rows])   // eslint-disable-line react-hooks/exhaustive-deps

  // Průběh (krok X (n/m)) — status jednotky se čte zvlášť, `devices` z nadřazené záložky se během čekání nemění
  const fetchProgress = useCallback(async deviceId => {
    const { data, error } = await supabase.from('kiosk_devices').select('status').eq('id', deviceId).maybeSingle()
    if (!error) setProg(obj(obj(data?.status).diagnostics))
  }, [])

  useEffect(() => {
    if (!waiting) { setProg(null); return undefined }
    const arrived = rows.some(r => r.device_id === waiting.deviceId && new Date(r.created_at).getTime() > waiting.since)
    if (arrived || Date.now() - waiting.since > WAIT_MAX_MS) { setWaiting(null); return undefined }
    const t = setTimeout(() => { fetchRows(); fetchProgress(waiting.deviceId) }, POLL_MS)
    return () => clearTimeout(t)
  }, [waiting, rows, fetchRows, fetchProgress])

  if (rpis.length === 0) return null
  async function run(dev, mode) {
    const params = mode === 'network' ? { mode: 'network', reason: 'velin' } : { mode: 'full', cameras: camerasParam(cameras), reason: 'velin' }
    const ok = await onCommand(dev, 'diagnostics', params)
    if (ok) setWaiting({ deviceId: dev.id, since: Date.now(), mode })   // příkaz se nezařadil → nečekat na report
  }
  // Smazání aktuálního protokolu (RLS kiosk_diagnostics_admin FOR ALL is_admin(); zařízení zapisuje jen přes RPC)
  async function remove(r) {
    if (!(await ask(`Smazat protokol z ${new Date(r.created_at).toLocaleString('cs-CZ')}?\nNejde vrátit — další vznikne při příští diagnostice.`, { title: 'Smazat protokol', danger: true, confirmLabel: 'Smazat protokol' }))) return
    const { error } = await supabase.from('kiosk_diagnostics').delete().eq('id', r.id)
    if (error) { tell(staffErr(error, 'Protokol se nepodařilo smazat.'), { danger: true }); return }
    if (open === r.id) setOpen(null)
    setRows(rs => rs.filter(x => x.id !== r.id))
  }
  const progress = waiting ? progressText(prog) : null
  return (
    <Group title="Kompletní diagnostika pobočky"
      hint="Jedním tlačítkem prověří celou pobočku (jednotka, síť, mobilní internet, Velín, moduly, kóje, elektrárna, kamery) a dá protokol „kde je problém a co s tím“. Test kójí běží jen v prázdných kójích a zámky se nikdy nespínají. Totéž jde spustit na displeji pobočky servisním heslem s účelem „jen diagnostika“.">
      <div className="flex items-center gap-2 flex-wrap mb-2">
        {rpis.map(dev => {
          const online = isOnline(dev, now)
          const busy = !!(waiting && waiting.deviceId === dev.id)
          const title = online ? 'Spustí kompletní diagnostiku na řídicí jednotce (trvá 1–4 min; zámky se nespínají)'
            : dev.last_seen_at ? 'Jednotka teď není připojená' : 'Jednotka se ještě neozvala — spárujte ji (ID + token) na displeji'
          return (
            <span key={dev.id} className="inline-flex items-center gap-1 max-lg:flex-wrap">
              <Btn tone="dark" disabled={!online || busy} onClick={() => run(dev, 'full')} title={title}>
                🔍 Spustit kompletní diagnostiku{rpis.length > 1 ? ` — ${txt(dev.name || 'Raspberry')}` : ''}
              </Btn>
              {servis && <Btn tone="gray" small disabled={!online || busy} onClick={() => run(dev, 'network')} title={NETWORK_ONLY_TITLE}>jen síť</Btn>}
              {/* Dotyk: proč je tlačítko vypnuté / co dělá „jen síť“ (na PC bublina) */}
              <HintList items={[['Kompletní diagnostika', title], servis && ['jen síť', NETWORK_ONLY_TITLE]]} />
            </span>
          )
        })}
        {waiting && (
          <span className="text-[12px] font-bold" style={{ color: '#b45309' }}>
            ⏳ {waiting.mode === 'network' ? 'Diagnostika sítě běží' : 'Kompletní diagnostika běží (1–4 min)'}, čekám na protokol… ({Math.round((now - waiting.since) / 1000)} s){progress ? ` · ${progress}` : ''}
          </span>
        )}
      </div>
      <LoadError error={loadErr} what="protokoly diagnostiky" onRetry={fetchRows} />
      {rows.length === 0 ? !loadErr && <Empty compact>Zatím žádný protokol. Spusťte diagnostiku tlačítkem výše (jednotka musí být připojená) nebo na displeji pobočky.</Empty> : (
        <div className="space-y-1">
          {rows.map(r => (
            <RunRow key={r.id} r={r} now={now} deviceName={txt(devMap[r.device_id]?.name || 'Raspberry')}
              open={open === r.id} onToggle={() => setOpen(open === r.id ? null : r.id)} onDelete={() => remove(r)} />
          ))}
        </div>
      )}
      <CmdStatus command={command} />
    </Group>
  )
}

export { RpiDiagnosticsBlock }
