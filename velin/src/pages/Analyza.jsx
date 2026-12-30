import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { debugLog } from '../lib/debugLog'
import Tabs, { useTabParam } from '../components/ui/Tabs'
import TimePeriodSelector from './analyza/TimePeriodSelector'
import Statistics from './Statistics'
import VykonPobocek from './analyza/VykonPobocek'
import VykonMotorek from './analyza/VykonMotorek'
import PoptavkaKategorii from './analyza/PoptavkaKategorii'
import VykonNajezd from './analyza/VykonNajezd'
import AnalyzaZakazniku from './analyza/AnalyzaZakazniku'
import Navstevnost from './analyza/Navstevnost'
import AplikaceStats from './analyza/AplikaceStats'
import AiConversations from './analyza/AiConversations'
import KalkulaceCen from './analyza/KalkulaceCen'
import OptimalniFlotila from './analyza/OptimalniFlotila'
import DoporuceniPresunu from './analyza/DoporuceniPresunu'
import DoporuceniLokaci from './analyza/DoporuceniLokaci'

// Analýza: 7 záložek (?tab=…), uvnitř pohledy (?pohled=…). Období je společné; Návštěvnost webu má vlastní (dny, nejvýš 800).
// Návštěvnost je stejná obrazovka jako Marketing → Výsledky → Návštěvnost webu (majitel 2026-12-29: chce ji mít i tady).
// Cesta k rezervaci a výsledky reklamy jsou jen v Marketingu → Výsledky.
const TABS = [
  { key: 'prehled', label: 'Přehled', period: true, views: [{ key: 'prehled', C: Statistics }] },
  { key: 'pobocky', label: 'Pobočky', period: true, views: [{ key: 'vykon', C: VykonPobocek }] },
  { key: 'motorky', label: 'Motorky', period: true, views: [{ key: 'vykon', label: 'Výkon', C: VykonMotorek }, { key: 'kategorie', label: 'Kategorie', C: PoptavkaKategorii }, { key: 'najezd', label: 'Nájezd km', C: VykonNajezd }] },
  { key: 'zakaznici', label: 'Zákazníci', period: true, views: [{ key: 'vykon', C: AnalyzaZakazniku }] },
  { key: 'navstevnost', label: 'Návštěvnost webu', views: [{ key: 'web', C: Navstevnost }] },
  { key: 'appka', label: 'Appka a AI', views: [{ key: 'aplikace', label: 'Aplikace', C: AplikaceStats }, { key: 'konverzace', label: 'AI konverzace', C: AiConversations }] },
  { key: 'planovani', label: 'Plánování (odhad)', views: [{ key: 'ceny', label: 'Kalkulace cen', C: KalkulaceCen }, { key: 'flotila', label: 'Optimální flotila', C: OptimalniFlotila }, { key: 'presuny', label: 'Doporučení přesunů', C: DoporuceniPresunu }, { key: 'lokace', label: 'Doporučení lokací', C: DoporuceniLokaci }] },
]

export default function Analyza() {
  const [, setParams] = useSearchParams()
  const [tab] = useTabParam(TABS.map(t => t.key), { page: 'Analyza' })
  const cur = TABS.find(t => t.key === tab)
  const [view, setView] = useTabParam(cur.views.map(v => v.key), { param: 'pohled', page: 'Analyza' })
  const [period, setPeriod] = useState({ type: 'all' })
  const Screen = (cur.views.find(v => v.key === view) || cur.views[0]).C
  const plan = tab === 'planovani'

  useEffect(() => { debugLog('page.mount', 'Analyza') }, [])
  // jiná záložka = jiné pohledy, zbytek adresy (pohled, zdroj) se zahodí
  const openTab = k => { debugLog('tab.switch', 'Analyza', { tab: k }); setParams(k === TABS[0].key ? {} : { tab: k }, { replace: true }) }

  return (
    <div>
      <h1 className="text-2xl font-extrabold mb-4" style={{ color: '#1a2e22' }}>Analýza</h1>
      <Tabs tabs={TABS} active={tab} onChange={openTab} />
      {cur.views.length > 1 && <Tabs small tabs={cur.views} active={view} onChange={setView} />}
      {(cur.period || (plan && view !== 'ceny')) && <TimePeriodSelector value={period} onChange={setPeriod} />}
      <Screen key={`${tab}-${view}`} period={period} />
    </div>
  )
}
