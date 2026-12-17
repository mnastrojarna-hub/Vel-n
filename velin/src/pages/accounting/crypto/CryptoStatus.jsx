import { useState } from 'react'
import Button from '../../../components/ui/Button'
import { syncNow } from './cryptoApi'
import { assetOf, errorText, fmtAgo, fmtDateTime, fmtRate } from './cryptoFormat'
import { enableAfterOf } from './cryptoHardening'

const TONE = { ok: '#1a8a18', warn: '#b45309', bad: '#dc2626', mute: '#4a6357' }

function Tile({ label, children }) {
  return (
    <div className="p-3 rounded-card min-w-0" style={{ background: '#fff', border: '1px solid #d4e8e0' }}>
      <div className="text-xs font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>{label}</div>
      {children}
    </div>
  )
}
const Sub = ({ children, tone = 'mute' }) => (
  <div style={{ fontSize: 12, lineHeight: 1.5, color: TONE[tone], fontWeight: tone === 'mute' ? 500 : 700, overflowWrap: 'anywhere' }}>{children}</div>
)

// Stavový pruh: synchronizace se sítěmi, stáří kurzů, otevřené adresy na minci, ruční synchronizace.
export default function CryptoStatus({ overview, now, onChanged }) {
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const s = overview.sync || {}
  const assets = overview.assets || []
  const enabled = assets.filter(a => a.enabled)
  const fails = Number(s.consecutive_failures) || 0
  const stale = enabled.length > 0 && (!s.last_ok_at || now - Date.parse(s.last_ok_at) > 20 * 60000)
  const syncTone = fails >= 5 || stale ? 'bad' : fails > 0 ? 'warn' : s.last_ok_at ? 'ok' : 'warn'
  // otevřené platby: zapnuté mince, mince s čekající platbou a mince v čekací době po změně peněženky
  const shown = assets.filter(a => a.enabled || Number(a.open_requests) > 0 || !!enableAfterOf(a, now))
  const syncLabel = fails >= 5 ? 'Chyba' : stale ? 'Neběží' : fails > 0 ? 'Občasné chyby' : s.last_ok_at ? 'OK' : 'Zatím neproběhla'

  async function doSync() {
    if (busy) return
    setBusy(true); setMsg(null)
    const r = await syncNow()
    setBusy(false)
    if (r.ok) setMsg({ tone: r.data.skipped ? 'warn' : 'ok', text: r.data.skipped ? 'Právě běží automatická synchronizace — výsledek uvidíte za chvíli.' : 'Hotovo — přehled se obnovil.' })
    else if (r.missing) setMsg({ tone: 'warn', text: 'Ruční synchronizace bude dostupná po nasazení serverové části.' })
    else if (r.lost) setMsg({ tone: 'warn', text: 'Odpověď nedorazila — synchronizace možná ještě běží.' })
    else setMsg({ tone: 'bad', text: errorText(r.code) })
    onChanged()
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 mb-4">
      <Tile label="Synchronizace se sítěmi">
        <div className="text-lg font-extrabold" style={{ color: TONE[syncTone] }}>{syncLabel}</div>
        <Sub>Poslední úspěšná: {s.last_ok_at ? fmtAgo(s.last_ok_at, now) : 'zatím žádná'}</Sub>
        {fails > 0 && s.last_error && <Sub tone={fails >= 5 ? 'bad' : 'warn'}>{fails}× po sobě: {String(s.last_error).slice(0, 160)}{s.last_error_at ? ` (${fmtDateTime(s.last_error_at)})` : ''}</Sub>}
        {!enabled.length && <Sub>Žádná mince není zapnutá — nic se nesleduje.</Sub>}
      </Tile>

      <Tile label="Kurzy (Kč za 1 minci)">
        {assets.filter(a => a.enabled || a.rate_czk).length === 0 && <Sub>Kurzy se začnou stahovat po zapnutí první mince.</Sub>}
        {assets.filter(a => a.enabled || a.rate_czk).map(a => {
          const old = !a.rate_at || now - Date.parse(a.rate_at) > 15 * 60000
          return (
            <Sub key={a.asset} tone={old && a.enabled ? 'bad' : 'mute'}>
              <b>{assetOf(a.asset).name}</b>: {fmtRate(a.rate_czk)} · {a.rate_at ? fmtAgo(a.rate_at, now) : 'bez kurzu'}{old && a.enabled ? ' — krypto platba této mince je dočasně nedostupná' : ''}
            </Sub>
          )
        })}
      </Tile>

      <Tile label="Otevřené platby a adresy">
        {shown.length === 0 && <Sub>Žádné otevřené platby.</Sub>}
        {shown.map(a => {
          const open = Number(a.open_requests) || 0
          const wait = enableAfterOf(a, now)
          // novější server posílá skutečný rozestup adres (nejvyšší vydaná − nejvyšší zaplacená); jinak odhad z počtu čekajících
          const hasGap = a.mode === 'xpub' && a.gap != null
          const gap = hasGap ? a.gap_warning === true : a.mode === 'xpub' && open >= 15
          return (
            <Sub key={a.asset} tone={gap || wait ? 'warn' : 'mute'}>
              <b>{assetOf(a.asset).name}</b>: {open} čeká{a.mode === 'xpub' ? ` · volných adres ${a.free_addresses ?? '—'}` : ''}
              {hasGap ? ` · rozestup adres ${a.gap} z 20` : ''}
              {hasGap && a.max_issued_idx != null ? ` (poslední vydaná adresa č. ${a.max_issued_idx}, poslední s platbou ${a.max_funded_idx != null ? `č. ${a.max_funded_idx}` : 'zatím žádná'})` : ''}
              {gap ? ' — pozor: peněženka nemusí ukazovat platby za 20 nepoužitými adresami; v peněžence zvyšte limit nepoužitých adres („gap limit“), nebo počkejte, až se některá čekající platba zaplatí' : ''}
              {wait ? <span data-status-cooldown={a.asset}> · peněženka byla změněna, minci půjde zapnout nejdřív {fmtDateTime(wait)}</span> : null}
            </Sub>
          )
        })}
      </Tile>

      <Tile label="Ruční synchronizace">
        <Button green small onClick={doSync} disabled={busy} className="max-lg:min-h-[36px]">{busy ? 'Synchronizuji…' : 'Synchronizovat teď'}</Button>
        <div className="mt-1">{msg ? <Sub tone={msg.tone}>{msg.text}</Sub> : <Sub>Platby a kurzy se kontrolují samy každou minutu.</Sub>}</div>
      </Tile>
    </div>
  )
}
