// ─── Příkazy jednotce slovy: jak se příkaz jmenuje, kam patří a co jednotka odpověděla ───
// Zdroj odpovědí: raspberry/motogo-box/motogo_box/commands.py (kiosk_commands.status + result).

const SIGNALS = { red: 'červená', green: 'zelená', off: 'vypnuto', green_pulse: 'zelená pulzuje', red_blink: 'červená bliká', both_blink: 'obě blikají' }

/** Krátký název příkazu do řádku s výsledkem. */
export function commandLabel(command, p = {}) {
  switch (command) {
    case 'open_door': return `Otevřít: ${p.label || `zóna ${p.zone}`}`
    case 'light_on': return 'Rozsvítit'
    case 'light_off': return 'Zhasnout'
    case 'music_on': return 'Pustit hudbu'
    case 'music_off': return 'Vypnout hudbu'
    case 'set_signal': return `Signalizace: ${SIGNALS[p.signal] || p.signal}`
    case 'zone_test': return 'Test zóny'
    case 'contact_test': return 'Test dveřního kontaktu'
    case 'all_off': return 'Vše vypnout'
    case 'restart': return 'Restart programu'
    case 'reboot': return p.wait_idle ? 'Restart jednotky' : 'Restart jednotky hned'
    case 'sync_config': return 'Načíst nastavení'
    case 'identify': return 'Ukázat se na displeji'
    case 'update_software': return 'Aktualizace programu'
    case 'update_system': return 'Aktualizace systému'
    case 'shell_unlock': return p.minutes ? 'Povolit terminál na displeji' : 'Zamknout terminál'
    case 'pin_unlock': return 'Zrušit blokaci zadávání'
    case 'lte_mode': return `Modem → ${String(p.mode || '').toUpperCase()}`
    case 'diagnostics': return p.mode === 'network' ? 'Diagnostika sítě' : 'Kompletní diagnostika'
    case 'camera_control': return 'Akce kamery'
    case 'audio_test': return `Test výstupu ${p.out}`
    case 'screen_mirror': return 'Obrazovka'
    default: return command
  }
}

/** Kam výsledek patří: 'zone:3' u dlaždice zóny, jinak vlastní oblast bloku nebo 'unit' (karta jednotky). */
export function commandTarget(command, p = {}) {
  if (p.zone != null) return `zone:${p.zone}`
  if (command === 'diagnostics') return 'diag'
  if (command === 'camera_control') return 'camera'
  if (command === 'audio_test') return 'audio'
  return 'unit'
}

// Příkazy, které mají vlastní zobrazení nebo jich chodí mnoho — výsledek se nesleduje
export const UNTRACKED = new Set(['screen_mirror', 'screen_input'])

const ERRORS = {
  expired: 'jednotka si příkaz do 10 minut nevyzvedla, propadl — nic se nestalo',
  not_confirmed: 'jednotka výsledek nepotvrdila',
  not_ready: 'jednotka ještě startuje, zkuste to za chvíli',
  update_in_progress: 'na jednotce teď běží aktualizace',
  unknown_command: 'program jednotky tento příkaz nezná (je potřeba aktualizace)',
  zone_not_found: 'jednotka tuto zónu nezná (chybí v zapojení)',
  timeout: 'jednotka to nestihla včas',
  outdoor_requires_multi: 'venek nemá vlastní reproduktor',
  outdoor_no_light: 'venek nemá v zapojení světlo',
  light_failed: 'relé světla neodpovědělo',
  busy: 'v kóji teď někdo je',
  not_configured: 'není nastavené v zapojení',
  output_not_found: 'takový zvukový výstup jednotka nemá',
  busy_or_dead: 'výstup nehraje (obsazený nebo odpojený)',
  no_speaker: 'zóna nemá reproduktor',
  invalid_signal: 'neplatná signalizace', invalid_mode: 'neplatný režim', invalid_url: 'neplatná adresa',
  already_running: 'diagnostika už běží',
  sync_failed: 'nastavení se nepodařilo stáhnout',
  config_invalid: 'nastavení má chybu, jednotka jede dál podle předchozího',
  cancelled: 'zrušeno',
}
// open_door: důvod, proč se zámek neotevřel
const OPEN_REASONS = {
  io_offline: 'modul s relé neodpovídá', lock_offline: 'modul zámku neodpovídá', lock_failed: 'zámek nereagoval',
  fault: 'kóje je v poruše', busy: 'v kóji teď někdo je', door_open: 'dveře už jsou otevřené', not_configured: 'zámek není v zapojení',
}
const CONTACT = {
  ok: 'kontakt funguje a polarita sedí', polarity: 'kontakt funguje, ale obráceně — použijte „Otočit polaritu“',
  stuck_0: 'vstup se nezměnil (stále 0) — zkontrolujte zapojení', stuck_1: 'vstup se nezměnil (stále 1) — zkontrolujte zapojení',
  offline: 'modul kontaktu neodpovídá', not_configured: 'kontakt není v zapojení',
}
const errText = r => ERRORS[r?.error] || r?.message || (r?.error ? String(r.error).slice(0, 160) : 'jednotka příkaz odmítla')
const okText = v => (v === true ? 'v pořádku' : v === false ? 'nefunguje' : 'netestováno')
const mins = s => Math.max(1, Math.round((Number(s) || 0) / 60))

function doneText({ command, params, result: r }) {
  if (command === 'contact_test' && r?.verdict) return CONTACT[r.verdict] || r.verdict
  if (command === 'zone_test') return [['světlo', 'light'], ['signalizace', 'signal'], ['zvuk', 'audio']].filter(([, k]) => r && k in r).map(([n, k]) => `${n} ${okText(r[k])}`).join(', ') || 'provedeno'
  if (command === 'restart') return 'jednotka příkaz přijala, program se za pár sekund spustí znovu'
  if (command === 'reboot' && params?.wait_idle) return `naplánováno — počká, až u jednotky nikdo nebude (nejdéle ${mins(r?.wait_idle_s ?? params.wait_idle_s)} min)`
  if (command === 'reboot') return 'jednotka se restartuje, asi minutu nebude dostupná'
  if (r?.scheduled) return `naplánováno — provede se, až u jednotky nikdo nebude (nejdéle za ${mins(r.wait_idle_s)} min)`
  if (command === 'sync_config' && r?.deferred) return 'staženo; změna zapojení se použije, až v kójích nikdo nebude'
  if (command === 'sync_config') return r?.changed === false ? 'staženo, nic se nezměnilo' : 'nové nastavení je v jednotce'
  if (command === 'open_door') return 'odemčeno'
  if (command === 'diagnostics') return 'kontrola běží, protokol se ukáže níže'
  if (command === 'lte_mode') return 'modem se přepíná, internet asi 2 minuty vypadne'
  if (command === 'pin_unlock') return r?.cleared === false ? 'blokace už neběžela' : 'zákazníci mohou zase zadávat kódy'
  return 'provedeno'
}

/** Výsledek sledovaného příkazu → { tone, text }. `now` jen kvůli čekajícím. */
export function commandOutcome(c, now = Date.now()) {
  if (c.status === 'done') return { tone: 'green', text: doneText(c) }
  if (c.status === 'expired') return { tone: 'red', text: ERRORS.expired }
  if (c.status === 'failed') {
    if (c.command === 'contact_test' && c.result?.verdict) return { tone: 'amber', text: CONTACT[c.result.verdict] || c.result.verdict }
    if (c.command === 'zone_test' && !c.result?.error) return { tone: 'red', text: doneText(c) }
    // Světlo a hudba bez uvedeného důvodu = relé / reproduktor nezareagovaly
    if (!c.result?.error && /^light_/.test(c.command)) return { tone: 'red', text: `nejde: ${ERRORS.light_failed}` }
    if (!c.result?.error && c.command === 'music_on') return { tone: 'red', text: 'nejde: hudba se nespustila (zóna nemá reproduktor nebo v ní nejsou skladby)' }
    const why = c.command === 'open_door' && !c.result?.error ? OPEN_REASONS[c.result?.reason] || c.result?.reason || 'zámek se neotevřel' : errText(c.result)
    return { tone: 'red', text: `nejde: ${why}` }
  }
  if (c.offline) return { tone: 'amber', text: 'jednotka teď není připojená — příkaz na ni čeká 10 minut, pak propadne' }
  if (now - c.ts > 60000) return { tone: 'amber', text: 'jednotka zatím neodpověděla — příkaz propadne 10 minut po odeslání' }
  return { tone: 'blue', text: 'odesláno, čekám na jednotku…' }
}
