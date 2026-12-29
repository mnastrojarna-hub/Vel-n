import { Component, useState } from 'react'
import { useTouchHint, HintRow } from './BranchRpiTouchHint'

// ─── Sdílené UI prvky pro bloky Raspberry řídicí jednotky (Samoobsluha) ─────
// Stejný vizuální jazyk jako pobocky/PartTechnik.jsx (inline styly + Tailwind utility).

// ── Typ zařízení (kiosk_devices.platform) ───────────────────────────────────
// Řídicí jednotka hlásí 'rpi' až prvním heartbeatem; hned po založení ve Velíně je platform NULL.
// Tablet (stará appka) hlásil 'android'. Proto: tablet = jen známá tabletová hodnota, vše ostatní
// (rpi / prázdné / neznámé) = řídicí jednotka (Raspberry).
const TABLET_PLATFORMS = new Set(['android', 'ios', 'flutter', 'tablet'])
const platformOf = dev => String(dev?.platform ?? '').trim().toLowerCase()
function isTabletDevice(dev) { return TABLET_PLATFORMS.has(platformOf(dev)) }
function isRpiDevice(dev) { return !!dev && !isTabletDevice(dev) }
// Popisek platformy pro UI ('' = zatím se neozvalo)
function platformLabel(dev) {
  const p = platformOf(dev)
  if (p === 'rpi') return 'Raspberry'
  if (TABLET_PLATFORMS.has(p)) return `Tablet (${p})`
  return p ? `Neznámá platforma (${p})` : ''
}

// ── Jednotné pojmenování zón (2026-09-14) ───────────────────────────────────
// Samoobslužná pobočka: zóny 1–7 = kóje na motorku, zóna 8 = ŠATNA (dveře `door_kind='accessories'`),
// zóna 9 = VENEK (nemá dveře — sekce hardware.outdoor). Stejné názvy musí být ve Velíně i na displeji
// pobočky (motogo_box/models.py Zone.display_name, ui/i18n.js). `door_kind` v DB zůstává 'accessories' —
// páruje se podle něj kód k výbavě, takže se mění VÝHRADNĚ zobrazovaný text.
const ACCESSORIES_LABEL = 'Šatna'
const OUTDOOR_LABEL = 'Venek'
const isAccessoriesDoor = d => d?.door_kind === 'accessories'
// Název kóje podle čísla boxu ('Kóje 3'); bez čísla jen 'Kóje'
function boxLabel(n) { return n == null || n === '' ? 'Kóje' : `Kóje ${n}` }
// Název typu dveří BEZ vlastního popisu — pro chipy a potvrzovací dialogy ('Šatna' / 'Kóje 3')
function doorKindLabel(door) { return isAccessoriesDoor(door) ? ACCESSORIES_LABEL : boxLabel(door?.box_number) }
// Název dveří pro seznamy a log: vlastní popis z Velína má přednost, jinak 'Šatna' / 'Kóje 3'
// Kóje motorky = vždy „Kóje N“ (2026-10-05): popis dveří mohl nést model motorky, která v kóji stála dřív
// (motorky se mezi kójemi přesouvají) — displej pobočky ho u kójí také ignoruje. Vlastní popis jen u šatny.
function doorLabel(door) {
  if (!door) return '—'
  if (!isAccessoriesDoor(door) && door.box_number != null) return boxLabel(door.box_number)
  return door.label || doorKindLabel(door)
}

// Je popis dveří jen automaticky složený český název, ne vlastní text od obsluhy?
// Velín historicky zakládal dveřím popisy „Garáž #3 — Honda CB500“ a „Skříň oblečení“ — ty neodpovídají
// jednotnému názvosloví (kóje 1–7 / šatna / venek) a na displeji by navíc zůstaly česky ve všech jazycích.
// Stejné pravidlo má displej pobočky (motogo_box/ui/i18n.js `isGeneratedLabel`), aby Velín i displej
// ukazovaly totéž. Vlastní popis („U vjezdu vlevo“) se nikdy nepřepisuje.
const ACCESSORIES_GENERATED = ['Šatna', 'Satna', 'Oblečení', 'Obleceni', 'Skříň oblečení', 'Skrin obleceni']
function isGeneratedZoneLabel(label, { kind, boxNumber, zone } = {}) {
  const text = String(label ?? '').trim()
  if (!text) return true
  if (kind === 'accessories') return ACCESSORIES_GENERATED.includes(text)
  if (zone != null && text === `Zóna ${zone}`) return true
  if (boxNumber == null) return false
  // „Kóje 3“ / „Koje 3“ / „Garáž #3“ / „Garáž 3“ — volitelně s doplňkem za pomlčkou (model motorky)
  return new RegExp(`^(?:K[óo]je|Gar[áa][žz])\\s*#?\\s*${boxNumber}(?:\\s*[—–-]\\s*.*)?$`, 'i').test(text)
}

// ── Události z jednotky (branch_door_events.detail.event, kontrakt §15) ─────────────────────────
// Jednotka loguje přes kiosk_log_open i událost, která NENÍ otevřením: `PROTOCOL_SHOWN` = na displeji
// se zákazníkovi zobrazil předávací protokol (kind = kód, kterým k němu došel). V logu se proto popisuje
// slovy — jinak by řádek vypadal jako úspěšné otevření kóje. Podpis na displeji (PROTOCOL_SIGNED) a selhání
// odeslání jdou přes kiosk_log_event do kiosk_logs (zdroj protocol) — do branch_door_events se NEzapisují.
const DOOR_EVENT_CZ = {
  ACCESS_GRANTED: 'kód přijat — odemčeno',
  ACCESS_DENIED: 'přístup odmítnut',
  DOOR_OPENED: 'dveře otevřeny',
  DOOR_CLOSED: 'dveře zavřeny',
  SESSION_COMPLETED: 'relace dokončena',
  OPEN_TIMEOUT: 'dveře neotevřeny včas',
  FORCED_OPEN: 'násilné otevření',
  PIN_INVALID: 'neplatný kód',
  PROTOCOL_SHOWN: 'zobrazen předávací protokol',
}
const PROTOCOL_EVENTS = new Set(['PROTOCOL_SHOWN'])
// Název události z řádku branch_door_events ('' = jednotka událost do detailu nezapsala — starý software)
function doorEventName(e) {
  const d = e?.detail
  return d && typeof d === 'object' && !Array.isArray(d) ? String(d.event ?? '').toUpperCase() : ''
}
// Důvod z detail.reason má přednost před názvem události — `pickup_too_early` (2026-10-01h):
// kód je platný, ale rezervace se slevou za vyzvednutí od 12:00 se vydává až od 12:00 (CONTRACT §31)
const DOOR_REASON_CZ = {
  pickup_too_early: 'kód přijat — výdej až od 12:00 (sleva za pozdní vyzvednutí)',
}
function doorEventReason(e) {
  const d = e?.detail
  return d && typeof d === 'object' && !Array.isArray(d) ? String(d.reason ?? '') : ''
}
function doorEventLabel(e) {
  const r = DOOR_REASON_CZ[doorEventReason(e)]
  if (r) return r
  const n = doorEventName(e); return n ? (DOOR_EVENT_CZ[n] || n) : ''
}
// Událost protokolu — není to otevření kóje (nepočítat do otevření, jiný chip v logu)
function isProtocolEvent(e) { return PROTOCOL_EVENTS.has(doorEventName(e)) }
// Odmítnutí „až od 12:00“ není útok ani porucha — v logu jantarově, bez „neúspěch“
export const isInfoDenied = e => doorEventReason(e) === 'pickup_too_early'

// ── Defenzivní vykreslení hodnot ze zařízení (status/report jsou JSON z jednotky — nevěřit tvaru) ──
// txt: null → '—', objekt/pole → JSON, jinak text; num: konečné číslo nebo null; arr: pole nebo []
const txt = v => (v == null ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v))
const num = v => { const n = typeof v === 'boolean' ? NaN : Number(v); return v == null || v === '' || !Number.isFinite(n) ? null : n }
const arr = v => (Array.isArray(v) ? v : [])

// Chybová hranice pro jeden blok — vadný payload ze zařízení nesmí shodit celou stránku Pobočky
class ErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { error: null } }
  static getDerivedStateFromError(error) { return { error } }
  componentDidCatch(error) { console.error('[Samoobsluha] blok selhal:', this.props.title, error) }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="p-3 rounded-card text-[12px]" style={{ background: '#fee2e2', border: '1px solid #fca5a5', color: '#dc2626' }}>
        <div className="font-bold">{this.props.title || 'Blok'} — zobrazení selhalo (neplatná data ze zařízení).</div>
        <div className="mt-1" style={{ color: '#b45309' }}>{String(this.state.error?.message || this.state.error)}</div>
        <button type="button" onClick={() => this.setState({ error: null })}
          className="rounded-btn text-[11px] font-bold cursor-pointer border-none mt-2 max-lg:min-h-[36px]" style={{ padding: '4px 8px', background: '#fff', color: '#dc2626' }}>Zkusit znovu</button>
      </div>
    )
  }
}

const TONES = {
  dark: { background: '#1a2e22', color: '#74FB71' },
  blue: { background: '#dbeafe', color: '#2563eb' },
  green: { background: '#dcfce7', color: '#1a8a18' },
  red: { background: '#fee2e2', color: '#dc2626' },
  amber: { background: '#fef3c7', color: '#b45309' },
  gray: { background: '#eef6f2', color: '#1a2e22' },
}

// Sekce záložky. `collapsible` (2026-09-28, zjednodušení Samoobsluhy): hlavička je tlačítko ▸/▾ s `summary`
// (čipy viditelné i zavřené — vzor FleetUpdates.jsx), tělo se vykreslí jen při `open`; `action` stojí mimo tlačítko
// (vnořené <button> nejsou platné HTML).
function RpiSection({ title, hint, children, action, collapsible = false, open = true, onToggle, summary }) {
  if (!collapsible) {
    return (
      <div>
        <div className="flex items-center justify-between mb-2 gap-2 flex-wrap">
          <div>
            <div className="text-sm font-extrabold uppercase tracking-wide" style={{ color: '#1a2e22' }}>{title}</div>
            {hint && <div className="text-[12px]" style={{ color: '#6b8c7a' }}>{hint}</div>}
          </div>
          {action}
        </div>
        {children}
      </div>
    )
  }
  return (
    <div className="rounded-card" style={{ border: '1px solid #d4e8e0', background: '#fff' }}>
      <div className="flex items-center gap-2 flex-wrap" style={{ padding: '10px 14px' }}>
        <button type="button" onClick={onToggle}
          className="flex items-center gap-3 flex-wrap text-left cursor-pointer border-none bg-transparent flex-1 max-lg:min-h-[36px]" style={{ padding: 0 }}>
          <span style={{ color: '#1a2e22', fontSize: 14 }}>{open ? '▾' : '▸'}</span>
          <span className="text-sm font-extrabold uppercase tracking-wide" style={{ color: '#1a2e22' }}>{title}</span>
          {summary}
        </button>
        {action}
      </div>
      {open && (
        <div className="space-y-5" style={{ padding: '0 14px 14px', borderTop: '1px solid #d4e8e0', paddingTop: 12 }}>
          {hint && <div className="text-[12px]" style={{ color: '#6b8c7a' }}>{hint}</div>}
          {children}
        </div>
      )}
    </div>
  )
}

// Přepínač uložený v prohlížeči (localStorage) — např. „Servisní režim“ záložky Samoobsluha. Chybějící/blokované
// úložiště nesmí stránku shodit (try/catch), výchozí hodnota `def`.
function usePersistentFlag(key, def = false) {
  const [v, setV] = useState(() => {
    try { const raw = localStorage.getItem(key); return raw == null ? def : raw === '1' } catch { return def }
  })
  const set = next => {
    const val = typeof next === 'function' ? next(v) : next
    setV(!!val)
    try { localStorage.setItem(key, val ? '1' : '0') } catch { /* plné/blokované úložiště */ }
  }
  return [v, set]
}

// Na dotyku (< 1024 px) větší cíl prstu: běžné 40 px, malé 36 px (desktop beze změny)
function Btn({ children, tone = 'gray', onClick, disabled, title, small, style }) {
  const t = TONES[tone] || TONES.gray
  return (
    <button type="button" onClick={onClick} disabled={disabled} title={title}
      className={`rounded-btn font-bold cursor-pointer border-none ${small ? 'text-[11px] max-lg:min-h-[36px]' : 'text-[12px] max-lg:min-h-[40px]'}`}
      style={{ padding: small ? '4px 8px' : '5px 10px', ...t, opacity: disabled ? 0.45 : 1, ...style }}>
      {children}
    </button>
  )
}

// Telefon/tablet: dlouhý text čipu (např. chyba z jednotky) se zalomí místo přetečení karty a písmo je 11 px
// jako u ostatních stavových čipů (desktop beze změny 9 px)
function Chip({ children, tone = 'gray', title }) {
  const t = TONES[tone] || TONES.gray
  return (
    <span title={title} className="inline-block rounded-btn text-[9px] max-lg:text-[11px] font-extrabold uppercase max-lg:max-w-full max-lg:!whitespace-normal max-lg:break-words"
      style={{ padding: '2px 6px', ...t, whiteSpace: 'nowrap' }}>
      {children}
    </span>
  )
}

// Čip s detailem v `title` — na dotyku (< 1024 px) navíc tlačítko „i“, které detail rozbalí na celý řádek
// pod čipem (rodič = flex-wrap řádek). `hint` = text jen pro dotyk (null = bez „i“, např. když jednotka detail
// nehlásí). Desktop: vykreslí se jen <Chip> beze změny.
function HintChip({ children, tone, title, hint }) {
  const h = useTouchHint(hint === undefined ? title : hint)
  const chip = <Chip tone={tone} title={title}>{children}</Chip>
  if (!h.toggle) return chip
  // Čip a jeho „i“ drží pohromadě (při zalomení řádku se od sebe neodtrhnou — jinak by „i“ vypadalo jako u sousedního čipu)
  return <><span className="inline-flex items-center gap-1 max-w-full">{chip}{h.toggle}</span><HintRow body={h.body} /></>
}

// Výběr zařízení v mapování (název volí obsluha): na dotyku šířka podle nejdelší volby (min. 96 px), ať při
// 16px písmu není název uříznutý („wav617a“ vs. „wav617b“); desktop drží pevnou šířku z `width`
const FIT_SELECT = 'max-lg:!w-auto max-lg:min-w-[96px]'

function Label({ children }) {
  return <span className="text-[11px] font-bold" style={{ color: '#6b8c7a' }}>{children}</span>
}

const inputStyle = (invalid, warn) => ({
  padding: '6px 8px',
  background: invalid ? '#fee2e2' : '#f1faf7',
  border: `1px solid ${invalid ? '#dc2626' : warn ? '#f59e0b' : '#d4e8e0'}`,
  color: '#0f1a14',
})

// Popisek pole + na dotyku tlačítko „i“ s vysvětlivkou (BranchRpiTouchHint.jsx; na desktopu jen popisek)
function FieldLabel({ label, hint }) {
  if (!label) return null
  if (!hint.toggle) return <Label>{label}</Label>
  return <span className="flex items-center gap-1.5"><Label>{label}</Label>{hint.toggle}</span>
}

// Textové / číselné pole s popiskem (řízené, hodnota se drží v rodiči).
// `disabled` = skutečně vypnuté pole (ani klávesnicí), zešedlé; `title` na obalu zůstává čitelný i při disabled.
// Telefon/tablet: pevná šířka nikdy nepřeteče kontejner (max-w-full); `className` = úprava šířky z volajícího.
// Rozbalená vysvětlivka (jen dotyk) roztáhne pole přes celý řádek (basis-full), ať se text nemačká do úzkého sloupce.
function Input({ label, value, onChange, type = 'text', width, placeholder, invalid, warn, title, min, step, disabled, className = '' }) {
  const hint = useTouchHint(title)
  return (
    <label className={`flex flex-col gap-0.5 max-lg:max-w-full ${className}${hint.body ? ' basis-full' : ''}`} style={{ width, opacity: disabled ? 0.5 : 1 }} title={title}>
      <FieldLabel label={label} hint={hint} />
      <input type={type} value={value ?? ''} placeholder={placeholder} min={min} step={step} disabled={disabled}
        onChange={e => onChange(e.target.value)}
        className="rounded-btn text-sm outline-none" style={inputStyle(invalid, warn)} />
      {hint.body}
    </label>
  )
}

function Select({ label, value, onChange, options, width, invalid, warn, title, disabled, className = '' }) {
  const hint = useTouchHint(title)
  return (
    <label className={`flex flex-col gap-0.5 max-lg:max-w-full ${className}${hint.body ? ' basis-full' : ''}`} style={{ width, opacity: disabled ? 0.5 : 1 }} title={title}>
      <FieldLabel label={label} hint={hint} />
      <select value={value ?? ''} onChange={e => onChange(e.target.value)} disabled={disabled}
        className="rounded-btn text-sm outline-none" style={{ ...inputStyle(invalid, warn), background: invalid ? '#fee2e2' : '#fff' }}>
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {hint.body}
    </label>
  )
}

function Checkbox({ label, checked, onChange, title }) {
  const hint = useTouchHint(title)
  const box = (
    <label className="flex items-center gap-1.5 text-sm cursor-pointer" style={{ color: '#1a2e22' }} title={title}>
      <input type="checkbox" checked={!!checked} onChange={e => onChange(e.target.checked)} />
      <span className="text-[12px] font-bold">{label}</span>
      {hint.toggle}
    </label>
  )
  if (!hint.toggle) return box
  return <span className={`flex flex-col gap-1 max-w-full${hint.body ? ' basis-full' : ''}`}>{box}{hint.body}</span>
}

// Buňka s vlastním obsahem (např. zařízení + číslo kanálu) a popiskem s vysvětlivkou v `title`.
// Desktop: totéž co <div title><Label/>…</div>; dotyk: „i“ u popisku, rozbalený text přes celý řádek.
// `hint` = text jen pro dotyk, když buňka na PC `title` nemá (bubliny jsou tam na jednotlivých polích).
function HintedCell({ title, hint, label, children }) {
  const h = useTouchHint(hint ?? title)
  return (
    <div className={`flex flex-col gap-0.5 max-lg:max-w-full${h.body ? ' basis-full' : ''}`} title={title}>
      <FieldLabel label={label} hint={h} />
      {children}
      {h.body}
    </div>
  )
}

// Formát doby běhu (sekundy → „2 d 3 h 5 min“)
function formatUptime(s) {
  const n = Number(s)
  if (!Number.isFinite(n) || n < 0) return '—'
  const d = Math.floor(n / 86400), h = Math.floor((n % 86400) / 3600), m = Math.floor((n % 3600) / 60)
  if (d > 0) return `${d} d ${h} h`
  if (h > 0) return `${h} h ${m} min`
  return `${m} min`
}

// Stáří časové značky v sekundách (null = neznámé)
function ageSeconds(ts, now) {
  if (!ts) return null
  const t = new Date(ts).getTime()
  if (!Number.isFinite(t)) return null
  return Math.max(0, Math.round((now - t) / 1000))
}

function formatAge(sec) {
  if (sec == null) return 'nikdy'
  if (sec < 60) return `před ${sec} s`
  if (sec < 3600) return `před ${Math.round(sec / 60)} min`
  return `před ${Math.round(sec / 3600)} h`
}

export {
  RpiSection, usePersistentFlag, Btn, Chip, HintChip, FIT_SELECT, Label, FieldLabel, HintedCell, Input, Select, Checkbox, TONES, formatUptime, ageSeconds, formatAge,
  ErrorBoundary, txt, num, arr, isRpiDevice, isTabletDevice, platformLabel,
  ACCESSORIES_LABEL, OUTDOOR_LABEL, isAccessoriesDoor, boxLabel, doorKindLabel, doorLabel, isGeneratedZoneLabel,
  DOOR_EVENT_CZ, doorEventName, doorEventLabel, isProtocolEvent,
}
