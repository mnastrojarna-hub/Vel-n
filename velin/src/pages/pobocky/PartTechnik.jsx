import Button from '../../components/ui/Button'
import Card from '../../components/ui/Card'
import { Empty, LoadError, Loading } from '../../components/ui/States'
import { Chip, isRpiDevice } from '../BranchRpiUi'
import { RpiDiagnosticsBlock } from '../BranchRpiDiagnostics'
import { RpiHardwareBlock } from '../BranchRpiHardware'
import { deviceState } from './deviceOnline'
import { hasHw } from './useSelfService'
import Group from './Group'
import UnitTech from './UnitTech'
import DevicesBlock from './DevicesBlock'
import DoorsBlock, { doorsSummary } from './DoorsBlock'
import ServiceCodesBlock from './ServiceCodesBlock'
import { PowerSettings } from './PowerBlock'

// ─── Technik: nastavení a nástroje řídicí jednotky. V běžném provozu sem není potřeba chodit. ───
export default function PartTechnik({ branch, ss }) {
  if (ss.loading) return <Loading />
  const { cfg, devices, doors, codes } = ss
  const noHw = doors.filter(d => d.is_active !== false && !hasHw(d)).length
  const unit = devices.find(isRpiDevice)
  const conn = unit && deviceState(unit, ss.now)
  return (
    <div className="space-y-5">
      <LoadError error={ss.error} what="část údajů samoobsluhy" onRetry={ss.load} />
      {!cfg && !ss.error && (
        <Card>
          <Empty compact hint="Založí se nastavení jednotky, potom přidáte zařízení a dveře." action={<Button green disabled={ss.busy} onClick={ss.ensureConfig}>{ss.busy ? 'Zakládám…' : 'Aktivovat samoobsluhu'}</Button>}>
            Tato pobočka zatím nemá nastavenou samoobsluhu.
          </Empty>
        </Card>
      )}
      {(cfg || ss.hasUnit) && (
        <>
          {ss.hasUnit && <Group title="Řídicí jednotka" action={<Button small onClick={ss.load}>Obnovit</Button>}><UnitTech ss={ss} branchName={branch.name} /></Group>}
          {ss.hasUnit && (
            <RpiDiagnosticsBlock branchId={branch.id} devices={devices} cameras={ss.cameras} now={ss.now} onCommand={ss.sendCommand} servis refreshKey={ss.refreshKey}
              command={ss.lastCommand(null, 'diag')} />
          )}
          <Group title="Zařízení a párování" collapsible defaultOpen={!unit && !ss.error}
            summary={conn ? <Chip tone={conn.tone}>{conn.label}</Chip> : !ss.error && <Chip tone="amber">žádná řídicí jednotka</Chip>}
            hint="Každá jednotka má vlastní ID a token; zadávají se na displeji pobočky (první spuštění nebo servisní panel → Přepárovat).">
            <DevicesBlock ss={ss} />
          </Group>
          <Group title="Dveře" collapsible summary={<><span className="text-[13px]" style={{ color: '#4a6357' }}>{doorsSummary(doors)}</span>{noHw > 0 && <Chip tone="amber">bez zapojení: {noHw}</Chip>}</>}>
            <DoorsBlock ss={ss} />
          </Group>
          {cfg && (
            <RpiHardwareBlock cfg={cfg} doors={doors} busy={ss.busy} onSaveCfg={ss.saveCfg} onSaveDoor={ss.saveDoor} onCreateDoor={ss.createDoor} onRefresh={ss.load}
              audioStatus={unit?.status?.audio} onRemote={ss.remote} audioCommand={ss.lastCommand(null, 'audio')} />
          )}
          <Group title="Servisní hesla" collapsible summary={<span className="text-[13px]" style={{ color: '#4a6357' }}>platí: {codes.filter(c => c.is_active).length}</span>}
            hint="Heslo technika zadané na displeji místo kódu zákazníka otevře servisní panel (všechny dveře, světla, hudba, restart). Účel „jen diagnostika“ spustí pouze kontrolu pobočky, nic neotevře.">
            <ServiceCodesBlock ss={ss} />
          </Group>
          {cfg && (
            <Group title="Solární elektrárna" collapsible summary={<span className="text-[13px]" style={{ color: '#4a6357' }}>{cfg.power_status_url ? 'sleduje se' : 'nesleduje se'}</span>} hint="Stav měniče čte řídicí jednotka na síti pobočky a posílá ho do části Provoz.">
              <PowerSettings cfg={cfg} onSave={ss.saveCfg} />
            </Group>
          )}
        </>
      )}
    </div>
  )
}
