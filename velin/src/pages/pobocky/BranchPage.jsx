import { useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import Tabs, { useTabParam } from '../../components/ui/Tabs'
import { Empty, LoadError, Loading } from '../../components/ui/States'
import { useAdminIdentity } from '../../hooks/useAdminIdentity'
import { useKioskAlerts } from '../../hooks/useKioskAlerts'
import { isSuperadmin } from '../../lib/velinSections'
import { isSelfService } from '../BranchHelpers'
import { isRpiDevice, usePersistentFlag } from '../BranchRpiUi'
import BranchModal from '../BranchModal'
import { branchState, runningClosure } from './branchState'
import { deviceState } from './deviceOnline'
import { useBranchData } from './useBranchData'
import { useSelfService } from './useSelfService'
import { useTempCodes } from './useTempCodes'
import PartProvoz from './PartProvoz'
import PartNastaveni from './PartNastaveni'
import PartTechnik from './PartTechnik'

// ─── Detail pobočky /pobocky/:id?cast=provoz|nastaveni|technik (vzor: detail rezervace) ───
const UNIT_SENTENCE = { online: 'Řídicí jednotka je připojená.', offline: 'Řídicí jednotka teď není připojená.', unpaired: 'Řídicí jednotka ještě není spárovaná.' }

export default function BranchPage({ admin }) {
  const { id } = useParams()
  return <Page key={id} id={id} admin={admin} />
}

function Page({ id, admin: adminProp }) {
  const navigate = useNavigate()
  const own = useAdminIdentity()
  const admin = adminProp || own
  const data = useBranchData(id)
  const { branch } = data
  const selfService = isSelfService(branch)
  const ss = useSelfService({ branchId: id, enabled: !!branch, selfService, motos: data.motos })
  const temp = useTempCodes(id, ss.active)
  const alerts = useKioskAlerts({ branchId: id })
  const [servis, setServis] = usePersistentFlag('velin_samoobsluha_servis', false)
  const [editing, setEditing] = useState(false)

  // Část Technik: jen pobočka s řídicí jednotkou; majitel vždy, ostatní po zapnutí „Servisního režimu“
  const owner = isSuperadmin(admin)
  const hasTech = ss.active
  const canTech = hasTech && (owner || servis)
  const [part, setPart] = useTabParam(['provoz', 'nastaveni', ...(canTech ? ['technik'] : [])], { param: 'cast', page: 'BranchPage' })
  const [params] = useSearchParams()
  const askedTech = params.get('cast') === 'technik' && hasTech && !canTech

  const back = <button onClick={() => navigate('/pobocky')} aria-label="Zpět na seznam poboček" title="Zpět na seznam poboček" className="cursor-pointer max-lg:min-h-[40px] max-lg:min-w-[40px]" style={{ background: 'none', border: 'none', fontSize: 18, color: '#1a2e22' }}>←</button>
  if (data.loading) return <Loading />
  if (!branch) {
    return (
      <div>
        <div className="flex items-center gap-3 mb-5">{back}<h2 className="font-extrabold text-lg">Pobočka</h2></div>
        {data.errors.branch ? <LoadError error={data.errors.branch} what="pobočku" onRetry={data.reload} /> : <Empty action={<Button onClick={() => navigate('/pobocky')}>Zpět na pobočky</Button>}>Tahle pobočka neexistuje — nejspíš byla smazána.</Empty>}
      </div>
    )
  }

  const state = branchState(branch, runningClosure(data.closures, id))
  const unit = ss.devices.find(isRpiDevice)
  const sentence = `${state.sentence}${unit ? ` ${UNIT_SENTENCE[deviceState(unit, ss.now).key]}` : ''}`
  const alertCount = alerts.alerts.length
  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 gap-y-2 mb-1">
        {back}
        <h2 className="font-extrabold text-lg">{branch.name}</h2>
        {branch.branch_code && <span className="text-sm font-mono" style={{ color: '#4a6357' }}>#{branch.branch_code}</span>}
        <Badge label={state.label} color={state.color} bg={state.bg} />
        {branch.active === false && <Badge label="Neaktivní" color="#dc2626" bg="#fee2e2" />}
        {selfService && <Badge label="Samoobslužná" color="#2563eb" bg="#dbeafe" />}
        <span className="ml-auto flex gap-2 flex-wrap">
          {hasTech && !owner && <Button small style={servis ? { background: '#fef3c7', color: '#b45309', border: '1px solid #fde68a' } : undefined} onClick={() => setServis(v => !v)}>🔧 Servisní režim {servis ? 'zapnutý' : 'vypnutý'}</Button>}
          <Button small onClick={() => setEditing(true)}>Upravit</Button>
        </span>
      </div>
      <p className="text-sm mb-4" style={{ color: '#4a6357' }}>{sentence}</p>
      <LoadError error={data.errors.closures} what="zavírací období" onRetry={data.loadClosures} />

      <Tabs active={part} onChange={setPart} tabs={[
        { key: 'provoz', label: 'Provoz', badge: alertCount || null }, { key: 'nastaveni', label: 'Nastavení' }, canTech && { key: 'technik', label: 'Technik' },
      ]} />
      {askedTech && (
        <div className="rounded-card p-3 mb-4 flex items-center gap-3 flex-wrap text-sm" style={{ background: '#fef3c7', color: '#92400e' }}>
          <span className="flex-1" style={{ minWidth: 220 }}>Část Technik je schovaná. Ukáže se po zapnutí Servisního režimu.</span>
          <Button small onClick={() => setServis(true)}>Zapnout Servisní režim</Button>
        </div>
      )}
      {part === 'provoz' && <PartProvoz branch={branch} data={data} ss={ss} temp={temp} alerts={alerts} selfService={selfService} canTech={canTech} goTo={setPart} />}
      {part === 'nastaveni' && <PartNastaveni branch={branch} data={data} ss={ss} onEdit={() => setEditing(true)} />}
      {part === 'technik' && <PartTechnik branch={branch} ss={ss} />}
      {editing && <BranchModal existing={branch} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); data.reload() }} />}
    </div>
  )
}
