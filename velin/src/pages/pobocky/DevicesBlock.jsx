import { useState } from 'react'
import Button from '../../components/ui/Button'
import { Empty } from '../../components/ui/States'
import { ask } from '../../lib/ask'
import { dateTimeText } from '../../lib/format'
import { Btn, Chip, HintChip, isRpiDevice, platformLabel } from '../BranchRpiUi'
import { HintedLabel } from '../BranchRpiTouchHint'
import { deviceState } from './deviceOnline'
import Field from './Field'

// ─── Technik: zařízení (řídicí jednotka Raspberry) a párovací údaje ───
const UNPAIRED_TITLE = 'Zatím se neozvala — typ se doplní po prvním ozvání; do té doby se bere jako řídicí jednotka (Raspberry).'
const REBOOT_TITLE = 'Systém má nainstalované nové jádro nebo knihovny — projeví se až po restartu. Spusťte „Restartovat jednotku“ v části Provoz (počká, až bude volno).'
const PAIR_ROW = 'lg:contents max-lg:grid max-lg:grid-cols-[48px_1fr_auto] max-lg:items-center max-lg:gap-2 max-lg:w-full'
const CODE = { background: '#eef6f2', padding: '2px 6px', borderRadius: 6 }
const copy = text => navigator.clipboard?.writeText(text)

export default function DevicesBlock({ ss }) {
  const { devices, now, busy, addDevice, saveDevice, deleteDevice } = ss
  const [name, setName] = useState('')
  return (
    <>
      <div className="flex items-end gap-2 mb-3 flex-wrap">
        <HintedLabel className="flex flex-col gap-0.5 max-lg:max-w-full max-sm:!w-full" style={{ width: 240 }} text="Název nového zařízení"
          hint="Jak se zařízení jmenuje ve Velíně, ať poznáte, která jednotka je která. Po přidání dostane ID a token, které zadáte na displeji jednotky.">
          <input value={name} onChange={e => setName(e.target.value)} placeholder="např. Brno — řídicí jednotka"
            className="rounded-btn text-sm outline-none" style={{ padding: '6px 8px', background: '#f1faf7', border: '1px solid #d4e8e0' }} />
        </HintedLabel>
        <Button small disabled={busy} onClick={() => { addDevice(name); setName('') }}>Přidat zařízení</Button>
      </div>
      {devices.length === 0
        ? <Empty compact hint="Přidejte řídicí jednotku a její ID a token zadejte na displeji pobočky (nebo do /etc/motogo/config.yaml).">Žádné zařízení.</Empty>
        : <div className="space-y-2">{devices.map(dev => <DeviceRow key={dev.id} dev={dev} now={now} onSave={saveDevice} onDelete={deleteDevice} />)}</div>}
    </>
  )
}

function DeviceRow({ dev, now, onSave, onDelete }) {
  const conn = deviceState(dev, now)
  const plat = platformLabel(dev)   // '' = zatím se neozvala
  const reboot = isRpiDevice(dev) && dev.status?.health?.sys?.reboot_required === true
  async function toggle() {
    if (dev.is_active && !(await ask(`Vypnout zařízení „${dev.name || 'Řídicí jednotka'}“?\nJednotka přestane být pro Velín platná: nestáhne nastavení ani kódy a neověří zákazníka přes internet.`,
      { title: 'Vypnout zařízení', danger: true, confirmLabel: 'Vypnout zařízení' }))) return
    onSave(dev.id, { is_active: !dev.is_active })
  }
  return (
    <div className="p-3 rounded-card" style={{ background: '#f8fcfa', border: '1px solid #d4e8e0' }}>
      <div className="flex items-center gap-2 flex-wrap mb-2">
        <Field label="Název" value={dev.name} onCommit={v => onSave(dev.id, { name: v })} width={220} />
        <Chip tone={conn.tone}>{conn.label}</Chip>
        <HintChip tone={plat ? 'gray' : 'amber'} title={plat ? 'Typ, který zařízení samo hlásí' : UNPAIRED_TITLE} hint={plat ? null : undefined}>{plat || 'ještě se neozvala'}</HintChip>
        <span className="text-[12px]" style={{ color: '#6b8c7a' }}>naposledy {dev.last_seen_at ? dateTimeText(dev.last_seen_at) : 'nikdy'}{dev.app_version ? ` · verze ${dev.app_version}` : ''}</span>
        {reboot && <HintChip tone="amber" title={REBOOT_TITLE}>Systém čeká na restart</HintChip>}
        <span className="ml-auto inline-flex gap-1">
          <Btn small tone={dev.is_active ? 'amber' : 'green'} onClick={toggle}>{dev.is_active ? 'Vypnout zařízení' : 'Zapnout zařízení'}</Btn>
          <Btn small tone="red" onClick={() => onDelete(dev.id)}>Smazat</Btn>
        </span>
      </div>
      <div className="flex items-center gap-2 flex-wrap text-[12px]" style={{ color: '#1a2e22' }}>
        <span className={PAIR_ROW}><b>ID:</b><code className="max-lg:break-all" style={CODE}>{dev.id}</code><Btn small tone="blue" onClick={() => copy(dev.id)}>Kopírovat ID</Btn></span>
        <span className={PAIR_ROW}><b className="lg:ml-2">Token:</b><code className="max-lg:break-all" style={CODE}>{dev.device_token}</code><Btn small tone="blue" onClick={() => copy(dev.device_token)}>Kopírovat token</Btn></span>
      </div>
    </div>
  )
}
