import KioskAlertsBanner from '../../components/KioskAlertsBanner'
import Button from '../../components/ui/Button'
import { Empty, LoadError, Loading } from '../../components/ui/States'
import { StatCard } from '../BranchHelpers'
import Group from './Group'
import UnitCard from './UnitCard'
import CodesBlock from './CodesBlock'
import MotosBlock from './MotosBlock'
import GearSummary from './GearSummary'
import { OpenLog, UnitMessages } from './LogBlocks'
import { PowerState } from './PowerBlock'

// ─── Provoz: co se na pobočce právě děje a co s tím může obsluha udělat hned ───
export default function PartProvoz({ branch, data, ss, temp, alerts, selfService, canTech, goTo }) {
  const { motos, errors } = data
  const count = s => motos.filter(m => m.status === s).length
  const activeCount = data.doorCodes.filter(c => c.is_active).length + temp.live
  return (
    <div className="space-y-5">
      <KioskAlertsBanner alerts={alerts.alerts} onAck={() => { alerts.reload(); ss.load() }} compact />
      <LoadError error={alerts.error} what="poplachy samoobsluhy" onRetry={alerts.reload} />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard label="Aktivní motorky" value={errors.motos ? '—' : `${count('active')} / ${motos.length}`} color="#2563eb" />
        <StatCard label="V servisu" value={errors.motos ? '—' : count('maintenance')} color="#b45309" />
        <StatCard label="Rezervace" value={errors.bookings ? '—' : data.bookings.length} color="#8b5cf6" />
        <StatCard label="Platné kódy" value={errors.codes || !data.codesLoaded ? '—' : activeCount} color="#1a8a18" />
      </div>
      <LoadError error={errors.bookings} what="rezervace pobočky" onRetry={data.loadCodes} />

      {(ss.active || ss.devicesFailed) && (
        <Group title="Řídicí jednotka" action={<Button small onClick={ss.load}>Obnovit</Button>}>
          <LoadError error={ss.error} what="část údajů samoobsluhy" onRetry={ss.load} />
          {ss.liveError && !ss.error && <LoadError error={`${ss.liveError} — stav níže je z posledního úspěšného načtení.`} what="živý stav jednotky" onRetry={ss.load} />}
          {ss.loading ? <Loading compact /> : ss.hasUnit ? <UnitCard ss={ss} branchName={branch.name} /> : !ss.devicesFailed && (
            <Empty compact hint={canTech ? 'Přidáte ji v části Technik.' : 'Přidává ji technik (Servisní režim → Technik).'}
              action={canTech && <Button small onClick={() => goTo('technik')}>Otevřít Technik</Button>}>Pobočka zatím nemá řídicí jednotku — dveře odsud nejdou ovládat.</Empty>
          )}
        </Group>
      )}

      <CodesBlock data={data} temp={temp} ss={ss} selfService={selfService} branchId={branch.id} branchName={branch.name} canTech={canTech} activeCount={activeCount} />
      <MotosBlock motos={motos} error={errors.motos} onRefresh={data.loadMotos} selfService={selfService} doors={ss.doors} />
      <GearSummary accessories={data.accessories} loaded={data.accessoriesLoaded} error={errors.accessories} onRetry={data.loadAccessories} onEdit={() => goTo('nastaveni')} />

      {ss.active && !ss.loading && (
        <>
          <OpenLog events={ss.events} doors={ss.doors} devices={ss.devices} />
          <UnitMessages logs={ss.logs} devices={ss.devices} />
          {(ss.cfg?.power_status_url || ss.power) && <Group title="Solární elektrárna"><PowerState power={ss.power} cfg={ss.cfg} now={ss.now} /></Group>}
        </>
      )}
    </div>
  )
}
