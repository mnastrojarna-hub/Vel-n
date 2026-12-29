import { useState, useEffect } from 'react'
import Button from '../../components/ui/Button'
import { listMetaClicks, metaPixelCheck, gdprMentionsMeta, saveSetting } from './mktApi'
import { LoadError } from '../../components/ui/States'
import { Notice, Muted, Toggle, errText, num } from './mktUi'
import { askCost } from './mktActions'
import { Fold } from './mktFold'

// Hlášení zaplacených rezervací Facebooku (marketing-worker/src/ads/metaConversions.js → edge mkt-admin, akce meta_conv).
// Karta se ukáže, až tabulka mkt_ad_clicks zná kliky z Facebooku; zapíná jen majitel (ads.meta_conversions.enabled),
// výchozí stav je vypnuto. Zapnout jde až poté, co předání Metě popisují zásady ochrany osobních údajů.
const LABEL = { waiting: 'čeká na zaplacení nebo odeslání', accepted: 'přijato Facebookem', rejected: 'neodesláno' }
const ASK = 'Facebook (Meta) se dozví o zaplacené rezervaci návštěvníka, který přišel z reklamy na Facebooku nebo Instagramu a souhlasil s marketingovými cookies: klik na reklamu, částku, čas, číslo rezervace a typ prohlížeče. Jméno, e-mail ani telefon se neposílají.'

export default function MktMetaConversions({ ctx }) {
  const [d, setD] = useState(null)
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  useEffect(() => {
    let live = true
    Promise.all([listMetaClicks(), gdprMentionsMeta()]).then(([c, g]) => {
      if (!live) return
      setErr(c.ok || c.missing ? null : c.lost ? 'network' : c.code)
      if (c.ok) setD({ rows: c.data || [], gdpr: g.ok && Number(g.count) > 0 })
    })
    return () => { live = false }
  }, [ctx.tick])
  if (!d) return <LoadError error={err} onRetry={ctx.bump} what="hlášení rezervací Facebooku" />

  const ads = ctx.settings.ads || {}, on = ads.meta_conversions?.enabled === true
  const counts = d.rows.reduce((a, r) => ({ ...a, [r.status]: (a[r.status] || 0) + 1 }), {})
  const parts = Object.entries(LABEL).filter(([k]) => counts[k]).map(([k, l]) => `${l}: ${num(counts[k])}`)

  async function toggle(v) {
    if (busy || (v && !(await askCost(ASK, 'Zapnout hlášení', 'Zapnout hlášení zaplacených rezervací Facebooku')))) return
    setBusy(true); setMsg(null)
    const r = await saveSetting('ads', { ...ads, meta_conversions: { ...ads.meta_conversions, enabled: v } })
    setBusy(false)
    if (!r.ok) { setMsg({ bad: true, t: errText(r) }); return }
    ctx.reloadSettings()
  }
  async function check() {
    if (busy) return
    setBusy(true); setMsg(null)
    const r = await metaPixelCheck()
    setBusy(false)
    if (!r.ok) setMsg({ bad: true, t: r.code === 'unknown_action' ? 'Server tuto zkoušku ještě neumí — nasazuje se, zkuste to za pár minut.' : errText(r) })
    else if (r.data?.found) setMsg({ t: 'Měřicí kód webu na Facebooku je dosažitelný.' })
    else setMsg({ bad: true, t: `Měřicí kód webu se nenašel${r.data?.error ? ` — ${r.data.error}` : ''}.` })
  }

  return (
    <Fold id="measure.metaconv" title="Zaplacené rezervace do Facebooku" summary={parts.length ? `Rezervace z reklamy — ${parts.join(' · ')}` : 'Facebook se dozví o zaplacené rezervaci z reklamy a její částce'}
      badge={on ? { label: 'Hlášení zapnuté', bg: '#dcfce7', color: '#166534' } : { label: 'Hlášení vypnuté', bg: '#f3f4f6', color: '#4b5563' }}>
      <Toggle label={on ? 'Hlášení je zapnuté' : 'Hlášení je vypnuté'} checked={on} disabled={busy || !ctx.superadmin || (!on && !d.gdpr)} onChange={toggle} />
      {!on && !d.gdpr && <div className="mt-2"><Notice>Zapnout půjde, až zásady ochrany osobních údajů popíšou předání údaje o zaplacené rezervaci Facebooku.</Notice></div>}
      <div className="mt-2"><Muted>Web dnes Facebooku neposílá žádný nákup ani částku — bez toho se Facebook nemá z čeho učit, kdo platí. Po zapnutí se dozví o každé zaplacené rezervaci z reklamy na Facebooku nebo Instagramu i její částku, také o platbě převodem. Posílá se jen klik na reklamu, částka, čas, číslo rezervace a typ prohlížeče, a jen u návštěvníků, kteří souhlasili s marketingovými cookies. Zapíná jen majitel.</Muted></div>
      <div className="mt-2"><Button small onClick={check} disabled={busy}>Vyzkoušet spojení</Button></div>
      {msg && <div className="mt-2"><Notice tone={msg.bad ? 'bad' : undefined}>{msg.t}</Notice></div>}
      {parts.length > 0 && <div className="mt-2 text-sm" style={{ color: '#1a2e22' }}>Rezervace z reklamy — {parts.join(' · ')}</div>}
    </Fold>
  )
}
