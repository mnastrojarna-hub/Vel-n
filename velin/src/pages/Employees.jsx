import { lazy, Suspense } from 'react'
import ErrorBoundary from '../components/ErrorBoundary'
import Tabs, { useTabParam } from '../components/ui/Tabs'
import { Loading } from '../components/ui/States'

const EmployeeListTab = lazy(() => import('./employees/EmployeeListTab'))
const AttendanceTab = lazy(() => import('./employees/AttendanceTab'))
const VacationTab = lazy(() => import('./employees/VacationTab'))
const ShiftsTab = lazy(() => import('./employees/ShiftsTab'))
const DocumentsTab = lazy(() => import('./employees/DocumentsTab'))
const PayrollTab = lazy(() => import('./employees/PayrollTab'))

const TABS = [
  { key: 'list', label: 'Přehled' },
  { key: 'attendance', label: 'Docházka' },
  { key: 'vacation', label: 'Dovolená' },
  { key: 'shifts', label: 'Směny' },
  { key: 'documents', label: 'Dokumenty' },
  { key: 'payroll', label: 'Mzdy' },
]

export default function Employees() {
  const [tab, setTab] = useTabParam(TABS.map(t => t.key), { page: 'Employees' })

  return (
    <div>
      <Tabs tabs={TABS} active={tab} onChange={setTab} />
      <Suspense fallback={<Loading />}>
        <ErrorBoundary>
          {tab === 'list' && <EmployeeListTab />}
          {tab === 'attendance' && <AttendanceTab />}
          {tab === 'vacation' && <VacationTab />}
          {tab === 'shifts' && <ShiftsTab />}
          {tab === 'documents' && <DocumentsTab />}
          {tab === 'payroll' && <PayrollTab />}
        </ErrorBoundary>
      </Suspense>
    </div>
  )
}
