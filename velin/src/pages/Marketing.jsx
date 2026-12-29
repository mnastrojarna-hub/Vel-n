import { useState, useEffect, useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { debugLog } from '../lib/debugLog'
import { isSuperadmin } from '../lib/velinSections'
import { ask, tell } from '../lib/ask'
import Tabs from '../components/ui/Tabs'
import { Loading, LoadError } from '../components/ui/States'
import { useMarketingState, probeMarketing } from './marketing/mktProbe'
import { loadSettings, saveSetting } from './marketing/mktApi'
import { loadMktTodo, todoCount } from './marketing/mktTodo'
import { openFold } from './marketing/mktFold'
import { TABS, readPlace, placeParams, modernize } from './marketing/mktPlaces'
import { Notice, errText } from './marketing/mktUi'
import MktOverview from './marketing/MktOverview'
import MktVideoTab from './marketing/MktVideoTab'
import MktAds from './marketing/MktAds'
import MktResults from './marketing/MktResults'
import MktSettings, { TURN_ON_TEXT } from './marketing/MktSettings'
import { leaveOk } from './marketing/mktForm'
import { DEFAULT_PERIOD } from './marketing/MktPeriod'

// Sekce Marketing: Přehled · Videa · Kampaně · Výsledky · Nastavení (adresy: marketing/mktPlaces.js).
// Bez nasazené databázové části se v menu neukáže a na přímý odkaz zobrazí jen klidné upozornění.
/** Přejde na místo stránky, jakmile se objeví (obsah se teprve načítá). */
function scrollToId(id, tries = 20) {
  const el = document.getElementById(id)
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  else if (tries > 0) setTimeout(() => scrollToId(id, tries - 1), 150)
}

export default function Marketing({ admin }) {
  const mkt = useMarketingState()
  const [params, setParams] = useSearchParams()
  const place = readPlace(params)
  useEffect(() => { const p = modernize(params); if (p) setParams(p, { replace: true }) }, [params, setParams])
  const [settings, setSettings] = useState(null)
  const [error, setError] = useState(null)
  const [tick, setTick] = useState(0)
  const [todo, setTodo] = useState(null)
  const [turning, setTurning] = useState(false)
  const [period, setPeriod] = useState(DEFAULT_PERIOD)   // společné pro Kampaně i Výsledky
  const superadmin = isSuperadmin(admin)

  const reload = useCallback(async () => {
    const r = await loadSettings()
    if (r.ok) { setSettings(r.data); setError(null) } else setError(r.missing ? 'missing' : r.code)
  }, [])
  useEffect(() => { if (mkt.available) reload() }, [mkt.available, reload])
  useEffect(() => {
    if (!mkt.available) return undefined
    let alive = true
    loadMktTodo({ superadmin }).then(t => { if (alive) setTodo(t) })
    return () => { alive = false }
  }, [mkt.available, superadmin, tick])
  useEffect(() => {
    if (!mkt.available) return undefined
    let t = null
    const bump = () => { clearTimeout(t); t = setTimeout(() => setTick(x => x + 1), 800) }
    const ch = supabase.channel('velin-marketing')
    for (const table of ['mkt_episodes', 'mkt_jobs', 'mkt_posts', 'mkt_ad_proposals']) ch.on('postgres_changes', { event: '*', schema: 'public', table }, bump)
    ch.subscribe()
    // pojistka: realtime kanál může tiše vypadnout — při návratu na kartu a po 2 minutách obnovit
    const onVis = () => { if (!document.hidden) bump() }
    document.addEventListener('visibilitychange', onVis)
    const poll = setInterval(() => { if (!document.hidden) bump() }, 120000)
    return () => { clearTimeout(t); clearInterval(poll); document.removeEventListener('visibilitychange', onVis); supabase.removeChannel(ch) }
  }, [mkt.available])

  const turnOn = async () => {
    if (turning || !(await ask(TURN_ON_TEXT, { title: 'Zapnout Marketing', danger: true, confirmLabel: 'Zapnout Marketing' }))) return
    setTurning(true); const r = await saveSetting('master', { ...settings.master, enabled: true }); setTurning(false)
    if (r.ok) reload(); else tell(errText(r), { danger: true })
  }
  // go('videa', { dil }) · go('vysledky', { pohled }) · go('kampane', { kotva: 'navrhy' })
  const go = useCallback(async (tab, { pohled = null, dil = null, kotva = null } = {}) => {
    if (!(await leaveOk())) return
    debugLog('tab.switch', 'Marketing', { tab, pohled })
    setParams(prev => placeParams(prev, { tab, pohled, dil }), { replace: !dil })   // díl má vlastní krok v historii (tlačítko Zpět)
    if (kotva === 'zprava') openFold('ads.advanced')
    if (kotva) scrollToId(`mkt-${kotva}`); else window.scrollTo({ top: 0 })
  }, [setParams])

  if (!mkt.known) return <Loading />
  if (!mkt.available && mkt.failed) return <LoadError error={mkt.failed} onRetry={() => probeMarketing(true)} what="Marketing" />
  if (!mkt.available || error === 'missing') {
    return <Notice>Sekce Marketing zatím není dostupná — její databázová část ještě není nasazená, nebo k ní váš účet nemá přístup.</Notice>
  }
  if (error) return <LoadError error={error} onRetry={reload} what="nastavení Marketingu" />
  if (!settings) return <Loading />

  const ctx = { settings, reloadSettings: reload, tick, bump: () => setTick(x => x + 1), go, place, todo, period, setPeriod, superadmin, masterOn: settings.master?.enabled === true }
  return (
    <div>
      {!ctx.masterOn && place.tab !== 'nastaveni' && (
        <div className="mb-4"><Notice>Marketing je <b>vypnutý</b> — nepíšou se scénáře, nic se nevyrábí, nezveřejňuje ani nevyhodnocuje.{' '}
          {superadmin
            ? <button onClick={turnOn} disabled={turning} className="underline font-bold cursor-pointer" style={{ background: 'none', border: 'none', color: 'inherit' }}>Zapnout teď</button>
            : 'Zapnout ho může jen majitel v záložce Nastavení.'}</Notice></div>
      )}
      <Tabs active={place.tab} onChange={k => go(k)} tabs={TABS.map(t => ({ ...t, badge: t.key === 'prehled' ? todo?.total : todoCount(todo, t.key) }))} />
      {place.tab === 'prehled' && <MktOverview ctx={ctx} />}
      {place.tab === 'videa' && <MktVideoTab ctx={ctx} />}
      {place.tab === 'kampane' && <MktAds ctx={ctx} />}
      {place.tab === 'vysledky' && <MktResults ctx={ctx} />}
      {place.tab === 'nastaveni' && <MktSettings ctx={ctx} />}
    </div>
  )
}
