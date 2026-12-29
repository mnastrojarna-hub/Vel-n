import Button from '../../components/ui/Button'
import { LoadError } from '../../components/ui/States'
import { mapyLinkUrl } from '../../lib/mapyCz'
import { DRow } from '../BranchHelpers'
import { TabClosures } from '../BranchClosures'
import { TabAccessories } from '../BranchAccessories'
import { BranchMusicBlock } from '../BranchMusic'
import { BranchGateCodeBlock } from '../BranchGateCode'
import CamerasBlock from './CamerasBlock'
import Group from './Group'

// ─── Nastavení: údaje pobočky, kdy je zavřená, výbava, kód brány, hudba a kamery ───
export default function PartNastaveni({ branch, data, ss, onEdit }) {
  const last = ss.lastCommand(null, 'unit')
  const synced = last?.command === 'sync_config' ? last : null   // výsledek „Načíst nastavení hned“ u hudby
  const hasGps = branch.gps_lat && branch.gps_lng
  return (
    <div className="space-y-5">
      <Group title="Údaje pobočky" action={<Button small onClick={onEdit}>Upravit</Button>}>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4 max-sm:grid-cols-1">
          <DRow label="Provoz" value={branch.is_open ? 'Otevřená nonstop' : 'Zavřená'} />
          <DRow label="Typ" value={branch.type ? branch.type.charAt(0).toUpperCase() + branch.type.slice(1) : null} />
          <DRow label="V nabídce" value={branch.active === false ? 'Ne — neaktivní' : 'Ano — aktivní'} />
          <DRow label="Kód pobočky" value={branch.branch_code} mono />
          <DRow label="Město" value={branch.city} />
          <DRow label="Umístění" value={branch.location} />
          <DRow label="Adresa" value={branch.address} />
          <DRow label="Telefon" value={branch.phone} mono />
          <div>
            <DRow label="GPS" value={hasGps ? `${branch.gps_lat}, ${branch.gps_lng}` : null} mono />
            {hasGps && <a href={mapyLinkUrl(branch.gps_lat, branch.gps_lng)} target="_blank" rel="noopener noreferrer" className="text-sm font-bold underline" style={{ color: '#2563eb' }}>Otevřít v Mapy.cz</a>}
          </div>
          {branch.notes && <div className="col-span-full"><DRow label="Poznámky (vidí je i zákazníci na webu)" value={branch.notes} /></div>}
        </div>
      </Group>

      <Group title="Zavírací období"><TabClosures branch={branch} onChanged={data.loadClosures} /></Group>

      <Group title="Výbava na pobočce" hint="Přidané kusy se odečtou ze skladu, ubrané se na sklad vrátí (spotřební ne).">
        <LoadError error={data.errors.accessories} what="výbavu pobočky" onRetry={data.loadAccessories} />
        {!data.errors.accessories && <TabAccessories accessories={data.accessories} loading={!data.accessoriesLoaded} branchId={branch.id} branchName={branch.name} onRefresh={data.loadAccessories} />}
      </Group>

      <BranchGateCodeBlock branchId={branch.id} hideWhenEmpty={!ss.active} />
      {ss.active && !ss.loading && (
        <>
          <BranchMusicBlock branchId={branch.id} doors={ss.doors} devices={ss.devices} now={ss.now} onCommand={ss.sendCommand} command={synced} />
          <Group title="Kamery" hint="Náhled a ovládání kamer. Akce kamery (natočení, relé) spouští řídicí jednotka ze sítě pobočky."><CamerasBlock ss={ss} /></Group>
        </>
      )}
    </div>
  )
}
