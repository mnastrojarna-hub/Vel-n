import { useEffect } from 'react'
import { debugLog } from '../lib/debugLog'
import Tabs, { useTabParam } from '../components/ui/Tabs'
import PromoCodes from './PromoCodes'
import GiftVouchers from './GiftVouchers'
import Slevomat from './Slevomat'

const TABS = [
  { key: 'kody', label: 'Slevové kódy' },
  { key: 'poukazy', label: 'Dárkové poukazy' },
  { key: 'slevomat', label: 'Slevomat' },
]

// Slevy a poukazy. Slevový kód = sleva v % nebo Kč; poukaz = předplacená částka (i ze Slevomatu).
export default function DiscountCodes() {
  const [tab, setTab] = useTabParam(TABS.map(t => t.key), { page: 'DiscountCodes' })
  useEffect(() => { debugLog('page.mount', 'DiscountCodes') }, [])

  return (
    <div>
      <p className="text-sm mb-4" style={{ color: '#4a6357' }}>Slevový kód ubere z ceny procenta nebo pevnou částku, poukaz je předplacená částka v korunách.</p>
      <Tabs tabs={TABS} active={tab} onChange={setTab} />
      {tab === 'kody' && <PromoCodes />}
      {tab === 'poukazy' && <GiftVouchers />}
      {tab === 'slevomat' && <Slevomat />}
    </div>
  )
}
