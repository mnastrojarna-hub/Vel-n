// ─── Výchozí hardwarová mapa (šablona Brno: 8 zón (7 kójí + šatna) + venek) + popisy polí editoru ───
// Program v jednotce je univerzální — každá pobočka má vlastní mapu v DB; tato šablona je jen start.
// Šablona = SKUTEČNÉ zapojení Brno (2026-09-25): Relay (B) zámky + kontakty, 16CH světla (R9 venek), bez Shelly a audio relé;
// raspberry/motogo-box/config/brno-9zone.yaml je obecnější lokální záloha jednotky (stejný tvar, plná výbava vč. Shelly).
// `branch_kiosk_config.hardware` = BRNO_DEFAULT_HARDWARE (bez `zones`, včetně `outdoor` = venek),
// `branch_doors.hw` = jedna položka BRNO_DEFAULT_ZONES (zóna = box_number).
// Venek (zóna 9, bez dveří): sekce `hardware.outdoor` — helpery v BranchRpiOutdoorHelpers.js.

export const DEVICE_TYPES = [
  { value: 'wav645', label: 'WAV645 (16 relé)' },
  { value: 'wav617', label: 'WAV617 (8 relé + 8 vstupů)' },
  { value: 'shelly_rgbww', label: 'Shelly Pro RGBWW PM' },
]

// Venek = zóna 9 šablony: venkovní osvětlení 16CH R9 (coil 8); svítí podle otevření pobočky (branches.is_open)
export const BRNO_DEFAULT_OUTDOOR = { zone: 9, light: { dev: 'wav645', coil: 8 }, light_mode: 'branch' }

export const BRNO_DEFAULT_HARDWARE = {
  version: 1,
  devices: {
    // Zapojení Brno (2026-09-25): Relay (B) = zámky + kontakty, 16CH = světla; Shelly zatím nezapojeny
    wav617a: { type: 'wav617', host: '192.168.50.21', port: 502, unit_id: 1 },
    wav645: { type: 'wav645', host: '192.168.50.20', port: 502, unit_id: 1 },
  },
  timings: {
    lock_pulse_ms: 800,
    lock_hold_until_open: true,  // 2026-09-26: zámek pod napětím od kódu do otevření dveří (max. timeout otevření)
    lock_hold_min_s: 60,         // 2026-10-06: držený zámek (magnet) aspoň 60 s od kódu, i když se dveře otevřou dřív
    door_open_timeout_s: 30,
    door_close_debounce_ms: 1000,
    light_after_close_s: 0,      // kóje: světlo zhasne hned zavřením dveří (2026-09-25)
    music_after_close_s: 10,
    music_return_after_min: 180, // od 1. otevření rezervace: dřív uvítací skladba (1.), potom návrat (2.)
    maximum_session_s: 600,
    forced_open_debounce_ms: 500,
    pin_entry_timeout_s: 20,
    overtime_alert_minutes: [10, 20, 30],
    handover_idle_s: 600,        // 2026-09-29: protokol po zavření šatny 10 min (zadání majitele)
    handover_lock_s: 600,        // zámek přejímky ≥ doba protokolu (jinak by po 5 min zadal kód další zákazník)
    odometer_grace_min: 60,      // 2026-09-29: stav tachometru při vrácení — opakovaný kód motorky do 60 min se na km neptá
    odometer_idle_s: 120,        // obrazovka „Stav tachometru“ bez dotyku se po 2 min zavře (dveře zůstanou zavřené)
  },
  polling: {
    door_input_poll_ms: 100,
    software_debounce_ms: 300,
    modbus_timeout_ms: 500,
    retry_delays_ms: [100, 250, 500],
    device_offline_after_failures: 3,
  },
  contacts: { closed_level: 1 },
  security: {
    maximum_failed_attempts: 5,
    attempt_window_minutes: 5,
    lockout_minutes: 15,
    service_token_minutes: 10,
  },
  audio: {
    volume: 70,
    fade_in_ms: 1500,
    fade_out_ms: 500,
    selector_settle_ms: 200,
    selector_on_ms: 100,
    shuffle: true,
    // Dnešní zapojení (2026-09-28): 1 USB→jack adaptér → zesilovač → reproduktor v šatně. Kóje bez výstupu = bez reproduktoru.
    // 9 kanálů později = jen další výstupy (out1–out7, out9) a výběr u dveří. `device: null` sem NEPATŘÍ (přebil by kartu jednotky).
    mode: 'multi',
    outputs: { out8: { device: 'auto', mono: true } },
  },
  signal: { brightness: 100, blink_ms: 500, pulse_ms: 1500, transition_s: 0.2 },
  outdoor: BRNO_DEFAULT_OUTDOOR,
}

const z = (zone, extra = {}) => ({
  zone,
  lock: { dev: 'wav617a', coil: zone - 1 },      // Relay (B) R1–R8 = zámky
  contact: { dev: 'wav617a', input: zone - 1 },  // Relay (B) DI1–DI8 = dveřní kontakty
  light: { dev: 'wav645', coil: zone - 1 },      // 16CH R1–R8 = světla (R9 = venek); audio relé / Shelly (red, green) se doplní ve Velíně, až budou zapojeny
  ...extra,
})

export const BRNO_DEFAULT_ZONES = [
  z(1), z(2), z(3), z(4), z(5), z(6), z(7),
  z(8, { light_until_moto_code: true, audio: { out: 'out8' } }),   // šatna: světlo do kódu motorky; hudba přes out8
]
// rezerva: wav645 coil 9–15 (R10–R16)

// Režim audia (`hardware.audio.mode`): chybí = selector (stávající instalace beze změny chování).
export const AUDIO_MODES = [
  { value: 'selector', label: 'selector — 1 zesilovač + relé (hraje vždy jen jedna zóna, venek nelze)' },
  { value: 'multi', label: 'multi — každá místnost vlastní zvukový výstup + mpv (hrají současně, venek)' },
]

// Vzor 9 výstupů pro Brno (7 kójí, šatna, venek). Výchozí šablona má jen out8 (šatna) — 9 výstupů vyplní tlačítko
// „Vzor 9 výstupů“ v editoru; USB porty adaptérů pak zvolte u každého výstupu (jednotka je hlásí sama).
// Výstup venku (`outdoor.audio.out`) se nastavuje v bloku Venek — BRNO_AUDIO_OUTDOOR_EXAMPLE je jen nápověda.
export const BRNO_AUDIO_OUTPUTS_EXAMPLE = {
  ...Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`out${i + 1}`, { device: i === 7 ? 'auto' : '', mono: true }])),
}
export const BRNO_AUDIO_OUTDOOR_EXAMPLE = { out: 'out9' }

// Role kanálů v `branch_doors.hw`: klíč indexu + druh kanálu (pro detekci duplicit).
// `types` = povolené typy zařízení 1:1 s validate_hardware() v jednotce (config.py):
// zámek jen relé Waveshare s HW flash-on (WAV645 i WAV617 = Relay (B) — nezůstane pod napětím ani při pádu procesu),
// kontakt jen vstup WAV617.
export const ZONE_REFS = [
  { key: 'lock', label: 'Zámek', idx: 'coil', kind: 'coil', types: ['wav645', 'wav617'],
    hint: 'Elektrický zámek těchto dveří: na kterém modulu Waveshare (WAV645 nebo WAV617 = Relay (B)) a na kterém relé je zapojený (číslo relé R1–R8 / R1–R16 tak, jak je na modulu natištěné). Jednotka sem po zadání kódu pošle krátký impulz. POVINNÉ — bez toho se dveře neotevřou.' },
  { key: 'contact', label: 'Kontakt', idx: 'input', kind: 'input', types: ['wav617'],
    hint: 'Dveřní čidlo, podle kterého jednotka pozná, jestli jsou dveře otevřené: na kterém modulu WAV617 a na kterém vstupu je zapojené (číslo vstupu DI1–DI8 tak, jak je na modulu natištěné). POVINNÉ — bez něj by relace nikdy neskončila.' },
  { key: 'light', label: 'Světlo', idx: 'coil', kind: 'coil', types: ['wav645', 'wav617'],
    hint: 'Bílé světlo v této kóji / šatně: modul a relé, které ho spíná. Rozsvítí se po zadání kódu a zhasne po doběhu (skupina „Časování“, nebo vlastní čas této zóny).' },
  { key: 'audio', label: 'Zvuk', idx: 'coil', kind: 'coil', types: ['wav645', 'wav617'],
    hint: 'Ozvučení této místnosti. V režimu „selector“ je to relé audio přepínače (modul + relé). V režimu „multi“ se místo něj vybírá vlastní zvukový výstup a relé je jen nepovinné „zapnutí“ zesilovače.' },
  { key: 'red', label: 'Červená', idx: 'light', kind: 'light', types: ['shelly_rgbww'],
    hint: 'Červené signalizační světlo u těchto dveří (svítí, když je kóje zamčená): které Shelly a které jeho světlo (id 0–4).' },
  { key: 'green', label: 'Zelená', idx: 'light', kind: 'light', types: ['shelly_rgbww'],
    hint: 'Zelené signalizační světlo u těchto dveří (svítí během relace, bliká při překročeném čase): které Shelly a které jeho světlo (id 0–4).' },
]

// Popisy polí editoru (sekce → pole). type: int | float | bool | list | text; volitelně min / max (rozsah int/float)
// `hint` = vysvětlivka pro obsluhu Velína (bublina po najetí myší): CO to znamená, K ČEMU to slouží
// a jaká je typická hodnota. Píše se lidsky, bez žargonu — nastavuje to i netechnický člověk.
// Chování odpovídá jednotce: časování → zone.py / zone_access.py, polling → modbus.py a io_devices.py,
// kontakty → io_devices.py, bezpečnost → controller_codes.py, audio → audio.py / audio_multi.py,
// signalizace → shelly.py. Výchozí hodnoty jsou v BRNO_DEFAULT_HARDWARE výše (šablona Brno).
export const HW_SECTIONS = [
  { key: 'timings', title: 'Časování',
    hint: 'Kdy se co stane od zadání kódu po zavření dveří. Platí pro všechny kóje i šatnu; venkovní prostor má vlastní režim ve skupině „Venek“.',
    fields: [
    { key: 'lock_pulse_ms', label: 'Pulz zámku', unit: 'ms', type: 'int',
      hint: 'Jak dlouho dostane elektrický zámek proud, aby odjistil dveře. Je to krátký impulz — zámek pak zůstane odjištěný mechanicky, dokud zákazník neotevře. Příliš krátký pulz dveře neotevře, příliš dlouhý zbytečně hřeje cívku. Typicky 800 ms.' },
    { key: 'lock_hold_until_open', label: 'Držet zámek do otevření', type: 'bool',
      hint: 'Zapnuto: zámek dostává proud od zadání kódu, dokud dveřní kontakt nehlásí otevřeno — vždy ale aspoň „Minimální držení zámku po kódu“ (nejdéle větší z hodnot „Timeout otevření dveří“ a „Minimální držení zámku po kódu“) — zákazník má čas dojít ke dveřím. Pro zámky bez paměti (2026-09-26). Vypnuto: jen krátký impulz „Pulz zámku“ (zámek s pamětí, např. IBFM 9500).' },
    { key: 'lock_hold_min_s', label: 'Minimální držení zámku po kódu', unit: 's', type: 'int', min: 0, max: 600,
      hint: 'Platí jen pro „Držet zámek do otevření“: zámek (magnet) zůstane odjištěný aspoň tuto dobu od zadání kódu, i když se dveře mezitím otevřou. Čekání na otevření dveří = větší z hodnot „Timeout otevření dveří“ a tato. 0 = zámek se vypne hned otevřením dveří. Rozsah 0–600 s, typicky 60 s (2026-10-06).' },
    { key: 'door_open_timeout_s', label: 'Čas na otevření dveří', unit: 's', type: 'int',
      hint: 'Kolik sekund má zákazník na to, aby po zadání kódu opravdu otevřel dveře. Když je neotevře, relace se zruší, světlo a hudba zhasnou a stejný kód lze použít znovu. Se zapnutým „Držet zámek do otevření“ se čeká aspoň „Minimální držení zámku po kódu“. Typicky 30 s.' },
    { key: 'door_close_debounce_ms', label: 'Ustálení po zavření dveří', unit: 'ms', type: 'int',
      hint: 'Jak dlouho musí dveřní kontakt hlásit „zavřeno“ v kuse, aby to jednotka uznala. Brání tomu, aby zadrnčení dveří nebo zákmit kontaktu předčasně ukončily relaci. Typicky 1000 ms.' },
    { key: 'light_after_close_s', label: 'Světlo po zavření', unit: 's', type: 'int',
      hint: 'Za jak dlouho po zavření dveří zhasne světlo v kóji. Zákazník tak neodchází ze tmy. Typicky 30 s.' },
    { key: 'music_after_close_s', label: 'Hudba po zavření', unit: 's', type: 'int',
      hint: 'Za jak dlouho po zavření dveří ztichne hudba v kóji (pozvolna, ne rázem). Typicky 10 s.' },
    { key: 'music_return_after_min', label: 'Skladba pro vrácení až po', unit: 'min', type: 'int',
      hint: 'Kolik minut od PRVNÍHO otevření rezervace (šatna nebo kóje) se po kódu hraje uvítací skladba (1. v Hudbě pobočky). Potom — zákazník přijel vracet — hraje 2. skladba (návrat). Typicky 180 min.' },
    { key: 'maximum_session_s', label: 'Nejdéle otevřené dveře', unit: 's', type: 'int',
      hint: 'Jak dlouho smí být kóje otevřená, než to jednotka označí za překročený čas: hudba se vypne, zelená začne blikat, na displeji se objeví výzva k zavření a Velín dostane upozornění. Dveře se NEZAMKNOU. Typicky 600 s (10 min).' },
    { key: 'forced_open_debounce_ms', label: 'Ustálení násilného otevření', unit: 'ms', type: 'int',
      hint: 'Jak dlouho musí být dveře otevřené BEZ zadaného kódu, aby jednotka vyhlásila poruchu „násilné otevření“. Krátká prodleva odfiltruje falešné poplachy z otřesů a zákmitů. Typicky 500 ms.' },
    { key: 'pin_entry_timeout_s', label: 'Čas na zadání kódu', unit: 's', type: 'int',
      hint: 'Za jak dlouho se na displeji smaže rozepsaný kód, když zákazník přestane ťukat. Aby po odchozím zákazníkovi nezůstal na obrazovce půlka kódu. Typicky 20 s.' },
    { key: 'overtime_alert_minutes', label: 'Upozornění při překročení', unit: 'min, čárkami', type: 'list',
      hint: 'Po kolika minutách otevřených dveří se opakuje upozornění do Velína. Zadejte čísla oddělená čárkou, např. 10, 20, 30.' },
    { key: 'handover_idle_s', label: 'Protokol bez dotyku', unit: 's', type: 'int',
      hint: 'Jak dlouho zůstane předávací protokol na displeji, když se ho zákazník nedotkne. Pak se skryje, ať mohou ostatní zadávat kódy; protokol zůstává nevyřízený a znovu se ukáže kódem motorky té samé rezervace. Typicky 600 s (10 min).' },
    { key: 'odometer_grace_min', label: 'Tachometr — ochranná doba', unit: 'min', type: 'int',
      hint: 'Při VRÁCENÍ chce displej po kódu motorky aktuální stav tachometru (bez platné hodnoty se kóje neotevře). Když zákazník zadá kód motorky znovu do této doby od vyzvednutí nebo od vrácení (něco zapomněl), kóje se otevře bez ptaní — vrácení do této doby od vyzvednutí se proto na stav nezeptá. Při vyzvednutí se na stav nikdy neptá. Typicky 60 min.' },
    { key: 'odometer_idle_s', label: 'Tachometr bez dotyku', unit: 's', type: 'int',
      hint: 'Jak dlouho zůstane na displeji obrazovka „Stav tachometru“, když zákazník nic nezadává. Pak se zavře, kóje zůstane zamčená a zákazník zadá kód motorky znovu. Typicky 120 s.' },
  ] },
  { key: 'polling', title: 'Dotazování modulů (Modbus)',
    hint: 'Jak často a jak trpělivě se jednotka ptá relé modulů Waveshare po síti LAN. Měňte jen při problémech se sítí — výchozí hodnoty jsou ověřené.',
    fields: [
    { key: 'door_input_poll_ms', label: 'Čtení kontaktů', unit: 'ms', type: 'int',
      hint: 'Jak často jednotka čte stav dveřních kontaktů. Nižší číslo = rychlejší reakce na otevření, vyšší zátěž sítě. Typicky 100 ms.' },
    { key: 'software_debounce_ms', label: 'Ustálení vstupu (debounce)', unit: 'ms', type: 'int',
      hint: 'Jak dlouho musí být nová hodnota kontaktu stabilní, než ji jednotka vezme vážně. Filtruje zákmity mechanického kontaktu. Typicky 300 ms.' },
    { key: 'modbus_timeout_ms', label: 'Čekání na odpověď modulu', unit: 'ms', type: 'int',
      hint: 'Jak dlouho jednotka čeká na odpověď relé modulu, než pokus prohlásí za neúspěšný. Typicky 500 ms.' },
    { key: 'retry_delays_ms', label: 'Prodlevy opakování', unit: 'ms, čárkami', type: 'list',
      hint: 'Po jakých prodlevách se zopakuje neúspěšný dotaz na relé modul. Počet čísel = počet opakování. Typicky 100, 250, 500.' },
    { key: 'device_offline_after_failures', label: 'Nepřipojený po selháních', unit: '×', type: 'int',
      hint: 'Po kolika neúspěšných pokusech za sebou se modul označí za nedostupný. Zóny na něm pak hlásí poruchu „I/O modul nedostupný“ a nejde je otevřít. Typicky 3.' },
  ] },
  { key: 'contacts', title: 'Dveřní kontakty',
    hint: 'Jak jednotka pozná, že jsou dveře zavřené. Závisí na typu čidla (NC / NO) a na zapojení.',
    fields: [
    { key: 'closed_level', label: 'Úroveň vstupu při zavřených dveřích', unit: '0/1', type: 'int',
      hint: 'Jakou hodnotu hlásí vstup modulu, když jsou dveře ZAVŘENÉ. Pro běžný NC kontakt je to 1. Když je to nastavené obráceně, jednotka považuje otevřené dveře za zavřené — ověřte na prázdné kóji (Technik → Test zóny / Test kontaktu).' },
  ] },
  { key: 'security', title: 'Bezpečnost (zadávání kódů)',
    hint: 'Ochrana proti hádání kódů na displeji a platnost servisního přístupu.',
    fields: [
    { key: 'maximum_failed_attempts', label: 'Nejvíc chybných pokusů', unit: '×', type: 'int',
      hint: 'Kolik špatných kódů po sobě smí kdokoli na displeji zadat, než se zadávání dočasně zablokuje. Typicky 5.' },
    { key: 'attempt_window_minutes', label: 'Pokusy se počítají za', unit: 'min', type: 'int',
      hint: 'Za jak dlouhou dobu se neúspěšné pokusy počítají dohromady. Po uplynutí se počítadlo nuluje. Typicky 5 min.' },
    { key: 'lockout_minutes', label: 'Blokace po překročení', unit: 'min', type: 'int',
      hint: 'Jak dlouho displej po překročení počtu pokusů odmítá další kódy. Zákazník uvidí, za kolik minut to může zkusit znovu. Typicky 15 min.' },
    { key: 'service_token_minutes', label: 'Platnost servisního přístupu', unit: 'min', type: 'int',
      hint: 'Jak dlouho zůstane po zadání servisního hesla otevřený servisní panel na displeji, než se sám zamkne. Typicky 10 min.' },
  ] },
  { key: 'audio', title: 'Zvuk',
    hint: 'Hlasitost a chování přehrávání. Skladby se nahrávají v části Nastavení → Hudba pobočky; výstupy a způsob ozvučení (selector / multi) nastavíte ve skupině „Zvuk“.',
    fields: [
    { key: 'volume', label: 'Hlasitost', unit: '%', type: 'int',
      hint: 'Hlasitost přehrávače na jednotce v procentech (0–100). Celkovou hlasitost dolaďte i na zesilovači. Typicky 70 %.' },
    { key: 'fade_in_ms', label: 'Náběh hlasitosti', unit: 'ms', type: 'int',
      hint: 'Jak dlouho hudba po zadání kódu plynule naběhne z ticha na nastavenou hlasitost, aby zákazníka nevylekala. Typicky 1500 ms.' },
    { key: 'fade_out_ms', label: 'Doběh hlasitosti', unit: 'ms', type: 'int',
      hint: 'Jak dlouho hudba na konci plynule ztichne místo rázového vypnutí. Typicky 500 ms.' },
    { key: 'selector_settle_ms', label: 'Prodleva po vypnutí relé', unit: 'ms', type: 'int',
      hint: 'Jen režim „selector“ (jeden zesilovač + přepínací relé): jak dlouho se počká po rozepnutí všech audio relé, než se sepne relé nové kóje. Zabrání lupnutí a sepnutí dvou reproduktorů naráz. Typicky 200 ms.' },
    { key: 'selector_on_ms', label: 'Prodleva po sepnutí relé', unit: 'ms', type: 'int',
      hint: 'Jen režim „selector“: jak dlouho se počká po sepnutí relé kóje, než se spustí přehrávání. Typicky 100 ms.' },
    { key: 'device', label: 'Zvukové zařízení (mpv)', unit: 'prázdné = výchozí', type: 'text',
      hint: 'Jen režim „selector“: jméno zvukové karty pro přehrávač, např. „alsa/plughw:CARD=Box1“. Seznam získáte na jednotce příkazem „aplay -L“. Prázdné = výchozí výstup systému (na Raspberry je to HDMI — pak z reproduktorů nic nehraje). V režimu „multi“ se zařízení nastavuje u každého výstupu zvlášť.' },
    { key: 'shuffle', label: 'Náhodné pořadí skladeb', type: 'bool',
      hint: 'Zapnuto = skladby se přehrávají zamíchaně, takže zákazník neslyší pořád stejnou písničku jako první. Vypnuto = hraje se v pořadí nastaveném v Nastavení → Hudba pobočky.' },
  ] },
  { key: 'signal', title: 'Signalizace (Shelly)',
    hint: 'Barevná světla u kójí (Shelly RGBWW): červená = zamčeno, zelená = otevřeno / probíhá relace, blikání = porucha nebo překročený čas.',
    fields: [
    { key: 'brightness', label: 'Jas', unit: '%', type: 'int',
      hint: 'Jas signalizačních světel v procentech (0–100). Ve tmavé hale stačí méně, na přímém světle dejte 100 %.' },
    { key: 'blink_ms', label: 'Perioda blikání', unit: 'ms', type: 'int',
      hint: 'Jak rychle bliká výstražná signalizace (porucha, obě barvy). Nižší číslo = rychlejší blikání. Typicky 500 ms.' },
    { key: 'pulse_ms', label: 'Perioda pulzování', unit: 'ms', type: 'int',
      hint: 'Jak rychle pulzuje zelená při překročeném čase otevření (plynulé zesilování a zeslabování). Typicky 1500 ms.' },
    { key: 'transition_s', label: 'Přechod', unit: 's', type: 'float',
      hint: 'Jak dlouho trvá plynulý přechod mezi barvami, aby světlo neskákalo skokově. Typicky 0,2 s.' },
  ] },
]

// Hodnota pole → text pro input
export function fieldToText(field, value) {
  if (value == null) return ''
  if (field.type === 'list') return Array.isArray(value) ? value.join(', ') : String(value)
  return String(value)
}

// Text z inputu → hodnota pro JSON (null = neplatné / prázdné)
export function textToField(field, text) {
  const t = String(text ?? '').trim()
  if (field.type === 'text') return t === '' ? null : t
  if (field.type === 'list') {
    const items = t.split(/[,\s;]+/).filter(Boolean).map(x => parseInt(x, 10))
    return items.length && items.every(Number.isFinite) ? items : null
  }
  if (t === '') return null
  const n = field.type === 'float' ? parseFloat(t.replace(',', '.')) : parseInt(t, 10)
  if (!Number.isFinite(n)) return null
  if ((field.min != null && n < field.min) || (field.max != null && n > field.max)) return null
  return n
}

// Povolený rozsah pole pro chybovou hlášku: ' (0–600)' | ''
export function fieldRangeText(field) {
  return field.min != null && field.max != null ? ` (${field.min}–${field.max})` : ''
}

// Sekce hardware sloučená s výchozími hodnotami (aby editor ukazoval všechna pole)
export function sectionWithDefaults(hardware, key) {
  return { ...(BRNO_DEFAULT_HARDWARE[key] || {}), ...((hardware && hardware[key]) || {}) }
}

// Časování, které smí být nastavené ZVLÁŠŤ pro jednu zónu (`branch_doors.hw.timings`) — 1:1 s ZONE_TIMING_KEYS
// v raspberry/motogo-box/motogo_box/models.py. Kóje 1–7 mají stejné nastavení (globální sekce „Časování“),
// ale šatnu lze nastavit individuálně (zákazník se v ní převléká déle než parkuje motorku).
// Prázdné pole = použije se globální hodnota. Ostatní časování (pulz zámku, debounce, PIN) je vždy společné.
export const ZONE_TIMING_FIELDS = [
  { key: 'door_open_timeout_s', label: 'Čas na otevření', unit: 's',
    hint: 'Jen pro tuto zónu: kolik sekund má zákazník na otevření dveří po zadání kódu. Prázdné = společná hodnota ze skupiny „Časování“.' },
  { key: 'light_after_close_s', label: 'Světlo po zavření', unit: 's',
    hint: 'Jen pro tuto zónu: za jak dlouho po zavření zhasne světlo. U šatny se hodí delší doba než u kóje. Prázdné = společná hodnota.' },
  { key: 'music_after_close_s', label: 'Hudba po zavření', unit: 's',
    hint: 'Jen pro tuto zónu: za jak dlouho po zavření ztichne hudba. Prázdné = společná hodnota.' },
  { key: 'maximum_session_s', label: 'Nejdéle otevřené dveře', unit: 's',
    hint: 'Jen pro tuto zónu: po jaké době otevřených dveří se hlásí překročený čas (blikne zelená, upozornění do Velína). Dveře se nezamknou. Prázdné = společná hodnota.' },
]

// Přepínač hudby u jedné zóny (`branch_doors.hw.music_enabled`): prázdné = řídí se hlavním
// vypínačem pobočky (`hardware.audio.music_enabled`), jinak vlastní zapnuto/vypnuto.
// Světlo šatny (`branch_doors.hw.light_until_moto_code`): '' = jako kóje (zhasne doběhem po zavření),
// '1' = drží po zavření dveří a zhasne ho až kód motorky (pojistka = max. doba relace zóny)
export const ZONE_LIGHT_OPTIONS = [
  { value: '', label: 'Jako kóje — zhasne po zavření' },
  { value: '1', label: 'Šatna — svítí do kódu motorky' },
]
export const ZONE_MUSIC_OPTIONS = [
  { value: '', label: 'Podle pobočky' },
  { value: '1', label: 'Hraje po zadání kódu' },
  { value: '0', label: 'Nehraje' },
]

// Prázdná HW mapa zóny pro editor dveří
export function emptyZoneHw(zone) {
  const out = { zone: zone ?? '' }
  ZONE_REFS.forEach(r => { out[r.key] = { dev: '', [r.idx]: '' } })
  out.audio.out = ''   // režim multi: název výstupu z audio.outputs
  out.timings = {}     // individuální časování zóny (prázdné pole = globální hodnota)
  out.music_enabled = ''   // '' = dle pobočky, '1' = hraje, '0' = nehraje
  out.light_until_moto_code = ''   // '' = jako kóje, '1' = šatna (světlo drží do kódu motorky)
  return out
}

// Rozsahy kanálů modulů (1:1 s CHANNEL_LIMITS v jednotce, config.py): wav645 = 16 relé, wav617 = Relay (B) 8 relé + 8 vstupů,
// Shelly RGBWW = světla id 0–4. Editor kanály UKAZUJE fyzickými čísly z potisku modulu (R1…, DI1…), v mapě (`hw`) je index od 0.
export const CHANNEL_LIMITS = { wav645: { coil: 16 }, wav617: { coil: 8, input: 8 }, shelly_rgbww: { light: 5 } }

// Fyzické číslo kanálu pro obsluhu: coil 7 → 'R8', input 7 → 'DI8', světlo Shelly zůstává id 0–4
export function channelName(kind, idx) {
  const n = parseInt(idx, 10)
  if (!Number.isFinite(n)) return String(idx ?? '')
  return kind === 'coil' ? `R${n + 1}` : kind === 'input' ? `DI${n + 1}` : `světlo ${n}`
}
// Index v mapě → text do políčka editoru (relé/vstup +1, Shelly beze změny); '' zůstává ''
export function toPhysical(role, raw) {
  if (raw === '' || raw == null) return ''
  const n = parseInt(raw, 10)
  return role.kind === 'light' || !Number.isFinite(n) ? String(raw) : String(n + 1)
}
// Text z políčka editoru → index v mapě (inverze toPhysical)
export function fromPhysical(role, v) {
  if (v === '' || v == null) return ''
  const n = parseInt(v, 10)
  return role.kind === 'light' || !Number.isFinite(n) ? String(v) : String(n - 1)
}
// Klíč kanálu (`dev:kind:idx`) → čitelný text: 'wav645:coil:7' → 'wav645 R8'
export function channelLabel(key) {
  const [dev, kind, idx] = String(key ?? '').split(':')
  return dev && kind ? `${dev} ${channelName(kind, idx)}` : String(key ?? '')
}
// Chyba rozsahu kanálu pro roli na zařízení (jako v jednotce); null = OK / typ bez limitu
export function channelRangeError(zone, role, dev, idx, devices) {
  const limit = CHANNEL_LIMITS[devices?.[dev]?.type]?.[role.kind]
  if (idx < 0) return role.kind === 'light' ? `Zóna ${zone}: ${role.key} má záporný index ${idx}.` : `Zóna ${zone}: ${role.key} — číslo kanálu musí být od 1 (${role.kind === 'coil' ? 'R1' : 'DI1'}).`
  if (limit == null || idx < limit) return null
  return role.kind === 'light' ? `Zóna ${zone}: ${role.key} ${dev} světlo ${idx} je mimo rozsah (id 0–${limit - 1}).`
    : `Zóna ${zone}: ${role.key} ${dev} ${channelName(role.kind, idx)} je mimo rozsah modulu ${devices[dev].type} (${channelName(role.kind, 0)}–${channelName(role.kind, limit - 1)}).`
}

// Kanál (dev, druh, index) → klíč pro detekci duplicit; null když neúplný
export function channelKey(ref, role) {
  if (!ref || !ref.dev) return null
  const raw = ref[role.idx] ?? ref.idx
  if (raw === '' || raw == null) return null
  const n = parseInt(raw, 10)
  return Number.isFinite(n) ? `${ref.dev}:${role.kind}:${n}` : null
}

// Vrátí Set klíčů kanálů, které se objevují ve více než jedné roli/dveřích.
// `extraRefs` = [{ ref, role }] kanály mimo dveře (světlo / enable relé venku — outdoorRefs()), počítají se stejně.
export function findDuplicateChannels(hwByDoor, extraRefs = []) {
  const counts = new Map()
  const add = (ref, role) => { const k = channelKey(ref, role); if (k) counts.set(k, (counts.get(k) || 0) + 1) }
  Object.values(hwByDoor || {}).forEach(hw => ZONE_REFS.forEach(role => add(hw?.[role.key], role)))
  ;(extraRefs || []).forEach(x => add(x?.ref, x?.role))
  return new Set([...counts.entries()].filter(([, c]) => c > 1).map(([k]) => k))
}

// Chyba typu zařízení pro roli — stejné texty jako validate_hardware() v jednotce (config.py); null = OK
export function roleTypeError(zone, role, dev, devices) {
  if (!dev) return null
  const d = devices?.[dev]
  if (!d) return `Zóna ${zone}: ${role.key} odkazuje na neznámé zařízení '${dev}'.`
  if (role.types.includes(d.type)) return null
  if (role.key === 'lock') return `Zóna ${zone}: lock musí být relé Waveshare s HW flash-on (je ${d.type}).`
  if (role.key === 'contact') return `Zóna ${zone}: contact musí být vstup WAV617 (je ${d.type}).`
  if (role.kind === 'light') return `Zóna ${zone}: ${role.key} musí být na Shelly (je ${d.type}).`
  return `Zóna ${zone}: ${role.key} musí být relé Waveshare (je ${d.type}).`
}

// Názvy výstupů z `hardware.audio.outputs` (JSON z DB — nevěřit tvaru; prázdné názvy se přeskočí)
export function audioOutputNames(audio) {
  const outs = audio && typeof audio === 'object' && audio.outputs && typeof audio.outputs === 'object' ? audio.outputs : {}
  return Object.keys(outs).map(n => String(n).trim()).filter(Boolean)
}

// Normalizovaný režim audia ('selector' | 'multi'); neznámý/chybějící = selector (stejně jako jednotka)
export function audioMode(audio) {
  const m = String(audio?.mode ?? '').trim().toLowerCase()
  return m === 'multi' ? 'multi' : 'selector'
}

// Set názvů výstupů, které sdílí víc cílů (dveře mezi sebou nebo dveře + venek) — jednotka odmítá.
// `outdoor` = výstup venku (outdoorOutOf(hardware) z BranchRpiOutdoorHelpers.js) nebo ''.
export function findDuplicateOutputs(hwByDoor, outdoor) {
  const counts = new Map()
  const add = o => { const n = String(o ?? '').trim(); if (n) counts.set(n, (counts.get(n) || 0) + 1) }
  Object.values(hwByDoor || {}).forEach(hw => add(hw?.audio?.out))
  add(outdoor)
  return new Set([...counts.entries()].filter(([, c]) => c > 1).map(([n]) => n))
}

// Chyba výstupu zóny — stejný text jako validate_audio() v jednotce; null = OK (bez `audio` se existence nekontroluje)
export function audioOutError(zone, out, audio) {
  const o = String(out ?? '').trim()
  if (!o || !audio) return null
  return audioOutputNames(audio).includes(o) ? null : `Zóna ${zone}: audio výstup '${o}' není v audio.outputs.`
}

// Set čísel zón, která má víc než jedny dveře (jednotka odmítá: „Duplicitní čísla zón.“).
// `outdoorZone` (volitelné) = číslo zóny venku — koliduje-li s dveřmi, jednotka mapu odmítne („Venek: číslo zóny N koliduje s dveřmi“).
export function findDuplicateZones(hwByDoor, outdoorZone) {
  const counts = new Map()
  const add = v => { const n = parseInt(v, 10); if (Number.isFinite(n) && n >= 1) counts.set(n, (counts.get(n) || 0) + 1) }
  Object.values(hwByDoor || {}).forEach(hw => add(hw?.zone))
  add(outdoorZone)
  return new Set([...counts.entries()].filter(([, c]) => c > 1).map(([n]) => n))
}

// Šablona: číslo zóny pro dveře šatny = nejvyšší zóna šablony, kterou nezabírá žádná kóje (null = žádná volná)
export function pickAccessoriesZone(usedZones, template = BRNO_DEFAULT_ZONES) {
  const used = new Set([...usedZones].map(n => parseInt(n, 10)))
  const free = template.map(z => z.zone).filter(n => !used.has(n))
  return free.length ? Math.max(...free) : null
}

// Výchozí HW mapa dveří podle čísla kóje (zapojení Brno: zámek R{n} + kontakt DI{n} na Relay (B) `wav617a`, světlo R{n} na
// `wav645`): kóje = box_number 1–8, šatna = nejvyšší volná zóna šablony (světlo drží do kódu motorky). null = mimo šablonu
// (kóje 9+, Relay (B) má jen 8 kanálů). Používá se při zakládání dveří (ensureDoors) a jako předvyplnění editoru bez mapy.
export function defaultDoorHw(door, doors) {
  const kind = door?.door_kind
  if (kind === 'motorcycle') {
    const n = parseInt(door?.box_number, 10)
    return n >= 1 && n <= BRNO_DEFAULT_ZONES.length ? JSON.parse(JSON.stringify(BRNO_DEFAULT_ZONES[n - 1])) : null
  }
  if (kind !== 'accessories') return null
  const used = (doors || []).filter(d => d?.door_kind === 'motorcycle' && d.box_number != null).map(d => d.box_number)
  const zone = pickAccessoriesZone(used)
  return zone ? z(zone, { light_until_moto_code: true }) : null
}

// Editorový draft → čisté `hw` pro uložení (neúplné odkazy = null, prázdný zone = chyba).
// `devices` (hardware.devices) → kontrola typů zařízení jako v jednotce; bez něj se typy nekontrolují.
// `audio` (hardware.audio, volitelné) → v režimu multi kontrola, že výstup `audio.out` existuje v audio.outputs
// (v selectoru jednotka `out` ignoruje a editor ho neukazuje — stale hodnota nesmí blokovat uložení; zůstává zachována).
// Draft bez `audio.out` dává stejné `hw` jako dřív (selector: audio = {dev, coil} | null).
export function draftToHw(draft, devices, audio) {
  const zone = parseInt(draft?.zone, 10)
  if (!Number.isFinite(zone) || zone < 1) return { error: 'Zóna musí být kladné číslo.' }
  const hw = { zone }
  for (const role of ZONE_REFS) {
    const ref = draft[role.key]
    const idx = ref ? parseInt(ref[role.idx], 10) : NaN
    const full = !!(ref && ref.dev && Number.isFinite(idx))
    hw[role.key] = full ? { dev: ref.dev, [role.idx]: idx } : null
    const typeErr = devices && full ? roleTypeError(zone, role, ref.dev, devices) : null
    if (typeErr) return { error: typeErr, hw }
    const rangeErr = full ? channelRangeError(zone, role, ref.dev, idx, devices) : null
    if (rangeErr) return { error: rangeErr, hw }
  }
  const out = String(draft.audio?.out ?? '').trim()
  if (out) {
    hw.audio = { ...(hw.audio || {}), out }   // multi: {out} nebo {dev, coil, out} (výstup + enable relé)
    const outErr = audioMode(audio) === 'multi' ? audioOutError(zone, out, audio) : null
    if (outErr) return { error: outErr, hw }
  }
  if (!hw.lock || !hw.contact) return { error: 'Zámek a kontakt jsou povinné.', hw }
  const cl = String(draft.closed_level ?? '').trim()
  if (cl !== '') {
    const n = parseInt(cl, 10)
    if (n !== 0 && n !== 1) return { error: 'Úroveň zavřeno musí být 0 nebo 1.', hw }
    hw.closed_level = n
  }
  const timings = {}
  for (const f of ZONE_TIMING_FIELDS) {
    const raw = String(draft.timings?.[f.key] ?? '').trim()
    if (raw === '') continue                     // prázdné = globální hodnota (klíč se do mapy nezapíše)
    const n = parseInt(raw, 10)
    if (!Number.isFinite(n) || n < 0) return { error: `Zóna ${zone}: ${f.label} musí být celé nezáporné číslo sekund (prázdné = společná hodnota).`, hw }
    timings[f.key] = n
  }
  if (Object.keys(timings).length) hw.timings = timings
  const music = String(draft.music_enabled ?? '').trim()
  if (music === '1' || music === '0') hw.music_enabled = music === '1'   // prázdné = řídí hlavní vypínač pobočky
  if (String(draft.light_until_moto_code ?? '').trim() === '1') hw.light_until_moto_code = true
  return { hw }
}

// `hw` z DB → editorový draft (vždy má všechny role)
export function hwToDraft(hw, fallbackZone) {
  const d = emptyZoneHw(hw?.zone ?? fallbackZone ?? '')
  ZONE_REFS.forEach(role => {
    const ref = hw?.[role.key]
    if (ref && typeof ref === 'object') d[role.key] = { dev: ref.dev || '', [role.idx]: ref[role.idx] ?? ref.idx ?? '' }
  })
  d.audio.out = hw?.audio && typeof hw.audio === 'object' && hw.audio.out != null ? String(hw.audio.out).trim() : ''
  d.closed_level = hw?.closed_level == null ? '' : String(hw.closed_level)
  const t = hw?.timings && typeof hw.timings === 'object' ? hw.timings : {}
  d.timings = Object.fromEntries(ZONE_TIMING_FIELDS.map(f => [f.key, t[f.key] == null ? '' : String(t[f.key])]))
  d.music_enabled = hw?.music_enabled == null ? '' : (hw.music_enabled ? '1' : '0')
  d.light_until_moto_code = hw?.light_until_moto_code ? '1' : ''
  return d
}
