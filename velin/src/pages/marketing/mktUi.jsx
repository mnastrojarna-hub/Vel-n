import { useState, useRef, useEffect } from 'react'
import { Notice, inputCls as baseCls, inputStyle as baseStyle } from '../accounting/crypto/cryptoUi'
import { staffErr } from '../../lib/staffError'

// Sdílené kousky sekce Marketing: stavy, texty chyb, formátování, popisek pole, přepínač a pole s diktováním.
export { Notice, Spinner, Pill } from '../accounting/crypto/cryptoUi'
export { NETWORKS, PLATFORMS } from './mktCamp'
export const inputCls = baseCls
export const inputStyle = { ...baseStyle, borderRadius: 14 }   // víceřádková pole: menší zaoblení, ať roh neřeže text

const tone = (bg, color) => ({ bg, color })
const GREEN = tone('#dcfce7', '#166534'), AMBER = tone('#fef3c7', '#92400e'), BLUE = tone('#dbeafe', '#1e40af')
const GRAY = tone('#f3f4f6', '#4b5563'), RED = tone('#fee2e2', '#b91c1c'), VIOLET = tone('#ede9fe', '#5b21b6')

export const EP_STATUS = {
  idea: { label: 'Námět', ...GRAY }, script_draft: { label: 'Píše se scénář', ...BLUE },
  script_review: { label: 'Scénář ke schválení', ...AMBER }, drawing: { label: 'Kreslí se obrázky', ...BLUE },
  images_review: { label: 'Obrázky ke schválení', ...AMBER }, producing: { label: 'Vyrábí se video', ...BLUE },
  video_review: { label: 'Video ke schválení', ...AMBER }, approved: { label: 'Schváleno', ...GREEN },
  scheduled: { label: 'Naplánováno', ...VIOLET }, published: { label: 'Zveřejněno', ...GREEN },
  rejected: { label: 'Zahozeno', ...GRAY }, failed: { label: 'Chyba výroby', ...RED },
}
/** Díl, kterému selhaly sítě, zůstává v databázi „naplánovaný“ (nebo „zveřejněný“) — tady se ukáže pravda. */
export const EP_FAILED_ALL = { label: 'Chyba zveřejnění', ...RED }
export const EP_FAILED_SOME = { label: 'Na některé síti chyba', ...RED }
export const POST_STATUS = {
  scheduled: { label: 'Naplánováno', ...VIOLET }, publishing: { label: 'Zveřejňuje se', ...BLUE },
  published: { label: 'Zveřejněno', ...GREEN }, failed: { label: 'Chyba', ...RED }, canceled: { label: 'Zrušeno', ...GRAY },
}
export const PROPOSAL_STATUS = {
  proposed: { label: 'Čeká na rozhodnutí', ...AMBER }, blocked: { label: 'Zastaveno pojistkou', ...GRAY },
  approved: { label: 'Schváleno', ...BLUE }, rejected: { label: 'Zamítnuto', ...GRAY }, applying: { label: 'Provádí se', ...BLUE },
  applied: { label: 'Provedeno', ...GREEN }, failed: { label: 'Chyba', ...RED }, expired: { label: 'Propadlo', ...GRAY },
  rolled_back: { label: 'Vráceno zpět', ...GRAY },
}
export const JOB_STATUS = {
  queued: { label: 'Ve frontě', ...AMBER }, running: { label: 'Běží', ...BLUE }, done: { label: 'Hotovo', ...GREEN },
  failed: { label: 'Chyba', ...RED }, canceled: { label: 'Zrušeno', ...GRAY },
}
export const JOB_KIND = {
  seed: 'Načtení předloh', voice: 'Hledání hlasu', images: 'Obrázky scén', ideas: 'Návrh námětů', script: 'Scénář', revise: 'Přepsání scénáře', produce: 'Výroba videa',
  reshoot: 'Přetočení záběrů', ads_sync: 'Stažení stavu kampaní', ads_run: 'Vyhodnocení kampaní', ads_apply: 'Provedení změny kampaně',
  ads_rollback: 'Vrácení změny kampaně', measure: 'Denní měření',
}

const ERR = {
  forbidden: 'Na tuto akci nemáte oprávnění.', superadmin_only: 'Toto může změnit jen majitel (superadmin).',
  wrong_state: 'Díl je mezitím v jiném stavu — obnovte stránku.', not_found: 'Záznam nebyl nalezen.',
  comment_required: 'Napište (nebo nadiktujte) komentář, co se má změnit.', time_in_past: 'Čas zveřejnění je v minulosti.',
  invalid_networks: 'Vyberte aspoň jednu síť.', no_video: 'Díl ještě nemá hotové video.',
  already_publishing: 'Díl se už zveřejňuje nebo je zveřejněný.', already_running: 'Na tomto dílu se právě pracuje.',
  invalid_ads: 'Neplatné nastavení kampaní (režim, stropy nebo krok změny — krok nejvýš 50 %).',
  master_off: 'Marketing je vypnutý hlavním vypínačem (Nastavení).', sql_missing: 'Databázová část ještě není nasazená.',
  no_github_token: 'Zpracování na pozadí nejde spustit — chybí přístup ke GitHubu (Nastavení → Připojení služeb).', too_soon: 'Zpracování na pozadí se spustilo před chvílí — zkuste to za minutu.',
  network: 'Spojení se serverem selhalo — zkuste to znovu.', shot_not_found: 'Záběr nebyl nalezen.', images_missing: 'Některý obrázek ještě chybí — počkejte, až se dokreslí.', invalid_input: 'Neplatné zadání.', github_failed: 'Zpracování na pozadí se nepodařilo spustit — zkuste to za chvíli.',
}
export const errText = (r) => (r?.lost ? ERR.network : ERR[r?.code] || r?.data?.detail || (r?.code ? staffErr(r.code) : 'Akce se nepodařila.'))
/** Výsledek akce { bad?, warn?, t }: chyba červeně, upozornění žlutě. */
export const Msg = ({ m }) => (!m ? null : m.warn
  ? <div className="p-4 rounded-card" role="status" style={{ background: '#fef3c7', border: '1px solid #fcd34d', color: '#92400e', fontSize: 13 }}>{m.t}</div>
  : <div role="status"><Notice tone={m.bad ? 'bad' : undefined}>{m.t}</Notice></div>)

export const czk = (n) => `${Math.round(Number(n || 0)).toLocaleString('cs-CZ')} Kč`
export const num = (n, d = 0) => Number(n || 0).toLocaleString('cs-CZ', { maximumFractionDigits: d })
export const dt = (iso) => (iso ? new Date(iso).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—')
export const dayShort = (d) => { const [, m, day] = String(d).split('-'); return `${Number(day)}. ${Number(m)}.` }
export const isoDay = (date) => date.toISOString().slice(0, 10)
export const daysAgo = (n) => isoDay(new Date(Date.now() - n * 86400000))
/** Hodnota pro <input type="datetime-local"> v místním čase. */
export const localInput = (date) => { const d = new Date(date.getTime() - date.getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16) }

export const L = ({ children, hint }) => (
  <label className="block text-xs font-extrabold mb-1" style={{ color: '#1a2e22' }}>
    {children}{hint && <span className="font-normal" style={{ color: '#6b7280' }}> — {hint}</span>}
  </label>
)
export function Toggle({ checked, onChange, label, disabled }) {
  return (
    <label className={`inline-flex items-center gap-2 text-sm ${disabled ? 'opacity-50' : 'cursor-pointer'}`} style={{ color: '#1a2e22' }}>
      <input type="checkbox" checked={!!checked} disabled={disabled} onChange={e => onChange(e.target.checked)} className="accent-[#1a8a18]" style={{ width: 16, height: 16 }} />
      <span className="font-bold">{label}</span>
    </label>
  )
}
export const H = ({ children, right }) => (
  <div className="flex items-center justify-between gap-3 mb-3 flex-wrap">
    <h3 className="font-extrabold text-sm uppercase tracking-wide" style={{ color: '#1a2e22' }}>{children}</h3>
    {right}
  </div>
)
export const Muted = ({ children }) => <div className="text-sm" style={{ color: '#6b7280' }}>{children}</div>

/** Víceřádkové pole s tlačítkem diktování (rozpoznávání řeči prohlížeče, čeština). Bez podpory prohlížeče jen pole. */
export function Dictate({ value, onChange, rows = 3, placeholder }) {
  const Rec = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null
  const [on, setOn] = useState(false)
  const rec = useRef(null)
  const base = useRef('')
  useEffect(() => () => { try { rec.current?.stop() } catch { /* už stojí */ } }, [])
  function toggle() {
    if (on) { try { rec.current?.stop() } catch { /* už stojí */ } return }
    const r = new Rec()
    r.lang = 'cs-CZ'; r.continuous = true; r.interimResults = true
    base.current = value ? value.replace(/\s*$/, ' ') : ''
    r.onresult = (e) => {
      let text = ''
      for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript
      onChange(base.current + text)
    }
    r.onend = () => setOn(false)
    r.onerror = () => setOn(false)
    rec.current = r
    try { r.start(); setOn(true) } catch { setOn(false) }
  }
  return (
    <div className="relative">
      <textarea className={inputCls} style={{ ...inputStyle, paddingRight: Rec ? 46 : 12, resize: 'vertical' }} rows={rows} value={value}
        placeholder={placeholder} onChange={e => onChange(e.target.value)} />
      {Rec && (
        <button type="button" onClick={toggle} title={on ? 'Zastavit diktování' : 'Diktovat'}
          className="absolute rounded-btn cursor-pointer" style={{ right: 8, top: 8, width: 30, height: 30, border: 'none', background: on ? '#fee2e2' : '#e2f5ec', fontSize: 15 }}>
          {on ? '⏹' : '🎤'}
        </button>
      )}
      {on && <div className="text-xs mt-1 font-bold" style={{ color: '#b91c1c' }}>Poslouchám… mluvte, pak klepněte na ⏹</div>}
    </div>
  )
}

/** Délka dílu v sekundách (zhruba jeden obrázek na 5 s). */
export function LengthSelect({ value, onChange }) {
  const opts = [...new Set([15, 30, 45, 60, Number(value) || 30])].sort((a, b) => a - b)
  return (
    <select value={value} onChange={e => onChange(Number(e.target.value))} aria-label="Délka dílu" className="rounded-btn text-sm font-bold outline-none"
      style={{ padding: '8px 12px', background: '#f1faf7', border: '1px solid #d4e8e0', color: '#1a2e22' }}>
      {opts.map(n => <option key={n} value={n}>{n} sekund (asi {Math.round(n / 5)} obrázků)</option>)}
    </select>
  )
}
