import { useState, useEffect } from 'react'
import { listAdClicks, saveSetting } from './mktApi'
import { LoadError } from '../../components/ui/States'
import { Notice, Muted, Toggle, errText, num } from './mktUi'
import { askCost } from './mktActions'
import { Fold } from './mktFold'

// Hlášení zaplacených rezervací do Google Ads (marketing-worker/src/ads/conversions.js). Karta se ukáže, až existuje
// tabulka mkt_ad_clicks; zapíná jen majitel (nastavení ads.conversions.enabled), výchozí stav je vypnuto.
const LABEL = { waiting: 'čeká na zaplacení nebo odeslání', sent: 'odesláno, Google zpracovává', accepted: 'přijato Googlem', rejected: 'odmítnuto Googlem' }
const ASK = 'V účtu Google Ads se založí měřená akce „MotoGo24 – zaplacená rezervace (server)“. Je vedlejší — nabídky neřídí, dokud ji tam neoznačíte jako hlavní. Zaplacené rezervace návštěvníků, kteří přišli z reklamy a souhlasili s marketingovými cookies, se pak hlásí s částkou (bez jména, e-mailu a telefonu).'

export default function MktConversions({ ctx }) {
  const [rows, setRows] = useState(null)
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  useEffect(() => {
    let live = true
    listAdClicks().then(r => { if (!live) return; setErr(r.ok || r.missing ? null : r.lost ? 'network' : r.code); if (r.ok) setRows(r.data || []) })
    return () => { live = false }
  }, [ctx.tick])
  if (!rows) return <LoadError error={err} onRetry={ctx.bump} what="hlášení rezervací do Google Ads" />

  const ads = ctx.settings.ads || {}, on = ads.conversions?.enabled === true
  const counts = rows.reduce((a, r) => ({ ...a, [r.status]: (a[r.status] || 0) + 1 }), {})
  const parts = Object.entries(LABEL).filter(([k]) => counts[k]).map(([k, l]) => `${l}: ${num(counts[k])}`)

  async function toggle(v) {
    if (busy || (v && !(await askCost(ASK, 'Zapnout hlášení', 'Zapnout hlášení zaplacených rezervací do Google Ads')))) return
    setBusy(true); setMsg(null)
    const r = await saveSetting('ads', { ...ads, conversions: { ...ads.conversions, enabled: v } })
    setBusy(false)
    if (!r.ok) { setMsg(errText(r)); return }
    ctx.reloadSettings()
  }

  return (
    <Fold id="measure.conv" title="Zaplacené rezervace do Google Ads" summary={parts.length ? `Rezervace z reklamy — ${parts.join(' · ')}` : 'Google se dozví o zaplacené rezervaci z reklamy a její částce'}
      badge={on ? { label: 'Hlášení zapnuté', bg: '#dcfce7', color: '#166534' } : { label: 'Hlášení vypnuté', bg: '#f3f4f6', color: '#4b5563' }}>
      <Toggle label={on ? 'Hlášení je zapnuté' : 'Hlášení je vypnuté'} checked={on} disabled={busy || !ctx.superadmin} onChange={toggle} />
      <div className="mt-2"><Muted>Google se dozví o každé zaplacené rezervaci z reklamy i její částku — také o platbě převodem. Posílá se jen klik na reklamu, částka, čas a číslo rezervace, a jen u návštěvníků, kteří souhlasili s marketingovými cookies. Zapíná jen majitel.</Muted></div>
      {msg && <div className="mt-2"><Notice tone="bad">{msg}</Notice></div>}
      {parts.length > 0 && <div className="mt-2 text-sm" style={{ color: '#1a2e22' }}>Rezervace z reklamy — {parts.join(' · ')}</div>}
    </Fold>
  )
}
