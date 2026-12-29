import { useEffect } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { debugLog } from '../lib/debugLog'
import { financeLink } from '../lib/financeLinks'
import Tabs, { useTabParam } from '../components/ui/Tabs'
import ContractTermsTab from './documents/ContractTermsTab'
import GeneratedTab from './documents/GeneratedTab'
import EmailTemplatesTab from './documents/EmailTemplatesTab'
import SentEmailsTab from './documents/SentEmailsTab'
import ResendMailTab from './documents/ResendMailTab'

const TABS = [
  { key: 'texty', label: 'Smluvní texty', Screen: ContractTermsTab },
  { key: 'vygenerovane', label: 'Vygenerované dokumenty', Screen: GeneratedTab },
  { key: 'sablony', label: 'E-mailové šablony', Screen: EmailTemplatesTab },
  { key: 'znovu', label: 'Znovu zaslat mail', Screen: ResendMailTab },
  { key: 'zaslane', label: 'Zaslané maily', Screen: SentEmailsTab },
]

export default function Documents() {
  const [params] = useSearchParams()
  const [tab, setTab] = useTabParam(TABS.map(t => t.key), { page: 'Documents' })
  useEffect(() => { debugLog('page.mount', 'Documents') }, [])
  // Faktury jsou od 12/2026 jen ve Financích (dřív tu byla druhá kopie seznamu)
  if ((params.get('tab') || '').toLowerCase() === 'faktury') return <Navigate to={financeLink('Faktury')} replace />
  const { Screen } = TABS.find(t => t.key === tab)
  return <><Tabs tabs={TABS} active={tab} onChange={setTab} /><Screen /></>
}
