import { useEffect } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { debugLog } from '../lib/debugLog'
import Tabs, { useTabParam } from '../components/ui/Tabs'
import ShopOrdersTab from './purchases/ShopOrdersTab'
import ProductsTab from './purchases/ProductsTab'

const TABS = [{ key: 'objednavky', label: 'Objednávky zákazníků' }, { key: 'produkty', label: 'Produkty' }]
// Nákupy od dodavatelů a dodavatelé jsou ve Skladu a výbavě → staré odkazy tam přesměrují
const MOVED = { nakupy: 'orders', dodavatele: 'suppliers' }

// E-shop: objednávky zákazníků a produkty
export default function Purchases() {
  const [params] = useSearchParams()
  const [tab, setTab] = useTabParam(TABS.map(t => t.key), { page: 'Purchases' })
  useEffect(() => { debugLog('page.mount', 'Purchases') }, [])

  const moved = MOVED[params.get('tab')]
  if (moved) return <Navigate to={`/logistika?tab=${moved}`} replace />

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-x-4">
        <Tabs tabs={TABS} active={tab} onChange={setTab} />
        <Link to="/logistika?tab=orders" className="text-sm font-semibold mb-5 max-lg:min-h-[36px] inline-flex items-center" style={{ color: '#1a8a18' }}>Nákupy od dodavatelů → Sklad a výbava</Link>
      </div>
      {tab === 'produkty' ? <ProductsTab /> : <ShopOrdersTab />}
    </div>
  )
}
