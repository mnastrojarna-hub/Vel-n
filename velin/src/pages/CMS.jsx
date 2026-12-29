import { useState, useEffect } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { debugLog } from '../lib/debugLog'
import Tabs, { useTabParam } from '../components/ui/Tabs'
import WebTextsTab from './cms/WebTextsTab'
import FeatureFlagsTab from './cms/FeatureFlagsTab'
import SeoHealthTab from './cms/SeoHealthTab'

// Záložky „Proměnné“ a „Stránky CMS“ tu dřív byly jako kopie (proměnné = Texty webu a Firemní údaje, stránky = Blog).
// Návštěvnost AI robotů je v Marketing → Výsledky; soubor cms/AiTrafficTab.jsx zatím zůstává v kódu.
const TABS = [
  { key: 'texty', label: 'Texty webu' },
  { key: 'seo', label: 'Kontrola webu (SEO)' },
  { key: 'prepinace', label: 'Přepínače funkcí' },
]

export default function CMS() {
  const [params] = useSearchParams()
  const [tab, setTab] = useTabParam(TABS.map(t => t.key), { page: 'CMS' })
  // Skok z Kontroly webu do Textů webu: stránka + pole (posun a zvýraznění) + sekce, která se má otevřít
  const [jump, setJump] = useState({ pageId: null, fieldKey: null, sectionId: null, ts: 0 })
  useEffect(() => { debugLog('page.mount', 'CMS') }, [])
  const jumpToText = (pageId, fieldKey, sectionId) => {
    setJump({ pageId, fieldKey, sectionId, ts: Date.now() })   // ts: druhé kliknutí na stejné pole skočí znovu
    setTab('texty')
    debugLog('seo.jumpToText', 'CMS', { pageId, fieldKey, sectionId })
  }
  if (params.get('tab') === 'ai') return <Navigate to="/marketing?tab=vysledky&pohled=ai" replace />
  return (
    <>
      <Tabs tabs={TABS} active={tab} onChange={setTab} />
      {tab === 'seo' && <SeoHealthTab onJumpToText={jumpToText} />}
      {tab === 'texty' && <WebTextsTab initialPageId={jump.pageId} initialFieldKey={jump.fieldKey} initialSectionId={jump.sectionId} jumpTimestamp={jump.ts} />}
      {tab === 'prepinace' && <FeatureFlagsTab />}
    </>
  )
}
