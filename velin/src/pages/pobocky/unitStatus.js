import { txt, num, arr, ageSeconds, ACCESSORIES_LABEL, boxLabel, isGeneratedZoneLabel } from '../BranchRpiUi'
import { parseHandover } from '../BranchRpiHandover'
import { deviceState } from './deviceOnline'

// ─── Snímek stavu jednotky (kiosk_devices.status) → hodnoty pro obrazovku. JSON z jednotky nesmí shodit stránku. ───
const STALE_S = 90
const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {})

export const STATE_CZ = { SECURED: 'Zavřeno a zajištěno', WAITING_FOR_OPEN: 'Odemčeno, čeká na otevření', DOOR_OPEN: 'Dveře otevřené', CLOSED_CONFIRMATION: 'Zavírá se', FAULT: 'Porucha' }
export const STATE_BG = { SECURED: '#f1faf7', WAITING_FOR_OPEN: '#fef3c7', DOOR_OPEN: '#dcfce7', CLOSED_CONFIRMATION: '#dbeafe', FAULT: '#fee2e2' }
export const FAULT_CZ = { io_offline: 'modul zámku neodpovídá', forced_open: 'dveře otevřeny bez kódu', open_at_startup: 'dveře byly otevřené při startu jednotky', lock_failed: 'zámek nereagoval' }
export const SIGNALS = [
  { value: 'red', label: 'Červená' }, { value: 'green', label: 'Zelená' }, { value: 'off', label: 'Vypnuto' },
  { value: 'green_pulse', label: 'Zelená pulzuje' }, { value: 'red_blink', label: 'Červená bliká' }, { value: 'both_blink', label: 'Obě blikají' },
]
export const SIGNAL_CZ = Object.fromEntries(SIGNALS.map(s => [s.value, s.label]))

// Síť k modulům (eth0, status.health.lan): bez toho je vidět jen „moduly červené“ a nejde poznat, že nejde celá cesta k nim
const LAN_PROBLEM = {
  no_link: { text: 'Kabel k modulům: bez spojení', title: 'Raspberry nemá na ethernetu (eth0) spojení — moduly Waveshare a Shelly jsou proto nedostupné všechny naráz. Zkontrolujte kabel z Raspberry do switche a napájení switche; závada není v modulech ani v programu.' },
  no_address: { text: 'Kabel k modulům: bez adresy', title: 'Ethernet má spojení, ale nemá IP adresu (profil motogo-lan nenaskočil). Jednotka se ho sama pokouší nahodit; když to nepomůže, na Raspberry: sudo nmcli con up motogo-lan.' },
  missing: { text: 'Kabel k modulům: port chybí', title: 'Rozhraní eth0 v systému vůbec není (mrtvý ethernetový port). Bez něj se pobočka neovládá — je potřeba servisní zásah.' },
}

/** Řádek „Aktualizace: …“ (status.update); klid = null. */
function updateLineOf(u) {
  const upd = obj(u)
  const kind = upd.kind === 'system' ? 'systém' : upd.kind === 'reboot' ? 'restart' : 'program'
  const since = upd.since ? ` od ${new Date(txt(upd.since)).toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' })}` : ''
  switch (txt(upd.state ?? 'idle')) {
    case 'waiting': return { text: `čeká na klid (${kind}${since}) — provede se, až u jednotky nikdo nebude`, bg: '#fef3c7', color: '#b45309' }
    case 'running': return { text: `probíhá (${kind}${since})`, bg: '#dbeafe', color: '#2563eb' }
    case 'rebooting': return { text: 'jednotka se restartuje', bg: '#fef3c7', color: '#b45309' }
    case 'failed': return { text: `selhala (${kind}) — ${txt(upd.error ?? 'neznámá chyba')}`, bg: '#fee2e2', color: '#dc2626' }
    case 'done': return { text: `hotovo (${kind})`, bg: '#dcfce7', color: '#1a8a18' }
    default: return null
  }
}

/** Všechno, co karta jednotky ukazuje, na jednom místě. */
export function readUnit(dev, now, branchName) {
  const st = obj(dev.status)
  const health = obj(st.health), lte = obj(health.lte), lan = obj(health.lan), sys = obj(health.sys), shell = obj(st.shell)
  const conn = deviceState(dev, now)
  const age = ageSeconds(dev.status_at, now)
  const shownName = st.branch_name == null ? '' : String(st.branch_name)
  const locked = st.pin_locked_until ? new Date(String(st.pin_locked_until)) : null
  const via = obj(health.net).internet_via
  const outdoor = obj(st.outdoor)
  return {
    st, lte, lan, sys, conn, age, online: conn.key === 'online', neverSeen: !dev.last_seen_at,
    hasStatus: Object.keys(st).length > 0, stale: age == null || age > STALE_S,
    zones: arr(st.zones).filter(z => z && typeof z === 'object').sort((a, b) => (num(a.zone) ?? 0) - (num(b.zone) ?? 0)),
    outdoor: outdoor.configured === true ? outdoor : null,   // venek = zóna bez dveří
    modules: Object.entries(obj(st.modules)), problems: arr(st.config_problems),
    lanBad: lan.ok === false ? (LAN_PROBLEM[txt(lan.problem)] || LAN_PROBLEM.no_link) : null,
    internet: { ok: !!st.internet, via: via && !/^(wwan|usb|ppp)/.test(String(via)) ? String(via) : null, lteOk: lte.healthy !== false },
    update: updateLineOf(st.update), handover: parseHandover(st),
    // Název na displeji bere jednotka výhradně z Velína; po přejmenování se propíše do 30 s
    shownName, nameMismatch: !!(shownName && branchName && shownName !== String(branchName)),
    pinLockedUntil: locked && !isNaN(locked) && locked.getTime() > now ? locked : null,
    shellFree: shell.free === true, shellMin: shell.free === true ? Math.max(1, Math.ceil((num(shell.free_s) ?? 0) / 60)) : 0,
    playingZone: num(obj(st.audio).playing_zone),
  }
}

/** Název zóny: vlastní popis šatny, jinak „Šatna“ / „Kóje N“ — stejné pravidlo má displej pobočky (ui/i18n.js). */
export function zoneName(z, door) {
  const meta = { kind: z.kind ?? door?.door_kind, boxNumber: num(z.box_number) ?? door?.box_number ?? null, zone: z.zone }
  if (meta.kind !== 'accessories' && meta.boxNumber != null) return boxLabel(meta.boxNumber)   // kóje motorky = vždy číslo
  const custom = [z.label, door?.label].find(l => l != null && l !== '' && !isGeneratedZoneLabel(l, meta))
  if (custom) return txt(custom)
  if (meta.kind === 'accessories') return ACCESSORIES_LABEL
  return meta.boxNumber != null ? boxLabel(meta.boxNumber) : `Zóna ${txt(z.zone)}`
}

/** Co říct v potvrzení, když jednotka není připojená (příkaz na ni čeká, TTL 10 minut). */
export const offlineNote = unit => (unit.online ? '' : '\nPozor: jednotka teď není připojená. Příkaz na ni bude 10 minut čekat a provede se, jakmile se ozve; pak propadne.')
