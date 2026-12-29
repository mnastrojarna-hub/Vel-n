import Tabs, { useTabParam } from '../../components/ui/Tabs'
import OrdersList from './OrdersList'
import RulesList from './RulesList'

const VIEWS = [{ key: 'objednavky', label: 'Objednávky' }, { key: 'pravidla', label: 'Pravidla objednávání' }]

// Objednávky dodavatelům — jediné místo ve Velínu (dřív i Finance a E-shop → Nákupy)
export default function OrdersTab() {
  const [view, setView] = useTabParam(VIEWS.map(v => v.key), { param: 'pohled', page: 'OrdersTab' })
  return (
    <div>
      <Tabs small tabs={VIEWS} active={view} onChange={setView} />
      {view === 'pravidla' ? <RulesList /> : <OrdersList />}
    </div>
  )
}
