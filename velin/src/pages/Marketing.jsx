import { useState, useEffect, useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { isSuperadmin } from '../lib/velinSections'
import { useMarketingState } from './marketing/mktProbe'
import { loadSettings, saveSetting } from './marketing/mktApi'
import { Notice, Spinner, errText } from './marketing/mktUi'
import MktOverview from './marketing/MktOverview'
import MktVideos from './marketing/MktVideos'
import MktPosts from './marketing/MktPosts'
import MktNetworks from './marketing/MktNetworks'
import MktAds from './marketing/MktAds'
import MktMeasure from './marketing/MktMeasure'
import MktDocs from './marketing/MktDocs'
import MktSettings from './marketing/MktSettings'

// Sekce Marketing: videa seriálu (Studio), příspěvky na sítích, správce kampaní (Google Ads, Sklik), měření.
// Bez nasazené databázové části se v menu neukáže a na přímý odkaz zobrazí jen klidné upozornění.
// Data se obnovují realtime (mkt_episodes / mkt_jobs / mkt_posts / mkt_ad_proposals).
const TABS = ['Přehled', 'Videa', 'Příspěvky', 'Sítě', 'Kampaně', 'Měření', 'Předlohy', 'Nastavení']

export default function Marketing({ admin }) {
  const mkt = useMarketingState()
  const [params, setParams] = useSearchParams()
  // návrat z přihlášení u Googlu (Nastavení → Google Ads) nese ?state=gads-… → rovnou Nastavení
  const [tab, setTab] = useState(() => (TABS.includes(params.get('tab')) ? params.get('tab') : (params.get('state') || '').startsWith('gads-') ? 'Nastavení' : 'Přehled'))
  const tabParam = params.get('tab')
  useEffect(() => { if (TABS.includes(tabParam)) setTab(tabParam) }, [tabParam])
  const [settings, setSettings] = useState(null)
  const [error, setError] = useState(null)
  const [tick, setTick] = useState(0)

  const reload = useCallback(async () => {
    const r = await loadSettings()
    if (r.ok) { setSettings(r.data); setError(null) } else setError(r.missing ? 'missing' : r.code)
  }, [])
  useEffect(() => { if (mkt.available) reload() }, [mkt.available, reload])
  useEffect(() => {
    if (!mkt.available) return undefined
    let t = null
    const bump = () => { clearTimeout(t); t = setTimeout(() => setTick(x => x + 1), 800) }
    const ch = supabase.channel('velin-marketing')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'mkt_episodes' }, bump)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'mkt_jobs' }, bump)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'mkt_posts' }, bump)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'mkt_ad_proposals' }, bump)
      .subscribe()
    // pojistka: realtime kanál může tiše vypadnout — při návratu na kartu a po 2 minutách obnovit
    const onVis = () => { if (!document.hidden) bump() }
    document.addEventListener('visibilitychange', onVis)
    const poll = setInterval(() => { if (!document.hidden) bump() }, 120000)
    return () => { clearTimeout(t); clearInterval(poll); document.removeEventListener('visibilitychange', onVis); supabase.removeChannel(ch) }
  }, [mkt.available])

  const [turning, setTurning] = useState(false)
  const turnOn = async () => {
    if (turning || !window.confirm('Zapnout Marketing? Začne se denně počítat měření a podle nastavení i vyhodnocovat kampaně. Videa se vyrábějí jen z dílů, které zadáte, a zveřejní se jen to, co schválíte a naplánujete.')) return
    setTurning(true); const r = await saveSetting('master', { ...settings.master, enabled: true }); setTurning(false)
    if (r.ok) reload(); else window.alert(errText(r))
  }

  const go = (t, extra) => {
    setTab(t)
    const p = new URLSearchParams(params); p.set('tab', t)
    if (extra?.id) p.set('id', extra.id); else p.delete('id')
    setParams(p, { replace: true })
  }

  if (!mkt.known) return <Spinner />
  if (!mkt.available || error === 'missing') {
    return <Notice>Sekce Marketing zatím není dostupná — její databázová část ještě není nasazená, nebo k ní váš účet nemá přístup.</Notice>
  }
  if (error) return <Notice tone="bad">Nastavení Marketingu se nepodařilo načíst ({error}). <button onClick={reload} className="underline font-bold cursor-pointer" style={{ background: 'none', border: 'none', color: 'inherit' }}>Zkusit znovu</button></Notice>
  if (!settings) return <Spinner />

  const ctx = { settings, reloadSettings: reload, tick, go, superadmin: isSuperadmin(admin), masterOn: settings.master?.enabled === true }
  return (
    <div>
      {!ctx.masterOn && tab !== 'Nastavení' && (
        <div className="mb-4"><Notice>Marketing je <b>vypnutý</b> — nepíšou se scénáře, nic se nevyrábí, nezveřejňuje ani nevyhodnocuje.{' '}
          {ctx.superadmin
            ? <button onClick={turnOn} disabled={turning} className="underline font-bold cursor-pointer" style={{ background: 'none', border: 'none', color: 'inherit' }}>Zapnout teď</button>
            : 'Zapnout ho může jen majitel v záložce Nastavení.'}</Notice></div>
      )}
      <div className="flex gap-1.5 mb-5 flex-wrap">
        {TABS.map(t => (
          <button key={t} onClick={() => go(t)} className="rounded-btn text-sm font-extrabold uppercase tracking-wide cursor-pointer"
            style={{ padding: '8px 16px', border: 'none', background: tab === t ? '#74FB71' : '#f1faf7', color: '#1a2e22' }}>{t}</button>
        ))}
      </div>
      {tab === 'Přehled' && <MktOverview ctx={ctx} />}
      {tab === 'Videa' && <MktVideos ctx={ctx} openId={params.get('id')} />}
      {tab === 'Příspěvky' && <MktPosts ctx={ctx} />}
      {tab === 'Sítě' && <MktNetworks ctx={ctx} />}
      {tab === 'Kampaně' && <MktAds ctx={ctx} />}
      {tab === 'Měření' && <MktMeasure ctx={ctx} />}
      {tab === 'Předlohy' && <MktDocs ctx={ctx} />}
      {tab === 'Nastavení' && <MktSettings ctx={ctx} />}
    </div>
  )
}
