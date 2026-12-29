import { ask } from '../../lib/ask'
import { Btn, Chip, HintChip, ErrorBoundary, arr, txt, formatAge, isRpiDevice, ACCESSORIES_LABEL, boxLabel } from '../BranchRpiUi'
import { HintBlock, HintList } from '../BranchRpiTouchHint'
import { HandoverDeviceInfo } from '../BranchRpiHandover'
import { ScreenMirrorButton, screenMirrorTitle } from '../BranchRpiScreen'
import * as T from '../BranchRpiCmdTitles'
import { Empty } from '../../components/ui/States'
import { readUnit, offlineNote } from './unitStatus'
import { hasHw } from './useSelfService'
import { fetchWaitIdle } from './waitIdle'
import ZoneTile from './ZoneTile'
import OutdoorTile from './OutdoorTile'
import CmdStatus from './CmdStatus'

// ─── Provoz: jednotka na pobočce — jestli jede, co je v kójích, a ovládání, které potřebuje obsluha ───
export const TILE_GRID = { display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fill, minmax(min(230px, 100%), 1fr))' }
const Line = ({ bg, color, children, className = '' }) => <div className={`mt-2 rounded-lg text-[13px] ${className}`} style={{ padding: '8px 10px', background: bg, color }}>{children}</div>

export default function UnitCard({ ss, branchName }) {
  const units = ss.devices.filter(isRpiDevice)
  return (
    <div className="space-y-3">
      {units.map(dev => (
        <ErrorBoundary key={dev.id} title="Řídicí jednotka">
          <Unit dev={dev} ss={ss} branchName={branchName} />
        </ErrorBoundary>
      ))}
    </div>
  )
}

function Unit({ dev, ss, branchName }) {
  const { doors, now, sendCommand, lastCommand } = ss
  const u = readUnit(dev, now, branchName)
  const doorMap = Object.fromEntries(arr(doors).map(d => [d.id, d]))
  const noHw = arr(doors).filter(d => d.is_active !== false && !hasHw(d))
  const send = (command, params = {}) => sendCommand(dev, command, params)

  async function open(name, params) {
    if (await ask(`Otevřít dveře: ${name}, pobočka ${branchName}?\nZámek se odemkne a proběhne běžný postup jako po zadání kódu. Přesvědčte se, že víte, kdo u dveří stojí.${offlineNote(u)}`,
      { title: `Otevřít: ${name}`, danger: true, confirmLabel: 'Otevřít dveře' })) send('open_door', params)
  }
  async function allOff() {
    if (await ask(`Vypnout na pobočce ${branchName} světla, hudbu a signalizaci ve všech kójích, šatně i venku?\nDveře to neodemkne ani nezamkne.${offlineNote(u)}`,
      { title: 'Vše vypnout', danger: true, confirmLabel: 'Vše vypnout' })) send('all_off', {})
  }
  async function restart() {
    const wait = await fetchWaitIdle()
    if (await ask(`Restartovat jednotku na pobočce ${branchName}?\nPočká, až u ní nikdo nebude (nejdéle ${Math.round(wait / 60)} min), pak se restartuje. Asi minutu nepůjde zadat kód ani otevřít dveře.${offlineNote(u)}`,
      { title: 'Restartovat jednotku', danger: true, confirmLabel: 'Restartovat' })) send('reboot', { wait_idle_s: wait, wait_idle: true })
  }
  async function unlockPin() {
    if (await ask(`Zrušit blokaci zadávání kódů na pobočce ${branchName}?\nBlokace naskočí po opakovaných chybných kódech. Zrušte ji, jen když víte, že kód zkoušel náš zákazník.${offlineNote(u)}`,
      { title: 'Zrušit blokaci', danger: true, confirmLabel: 'Zrušit blokaci' })) send('pin_unlock', {})
  }
  async function lockShell() {
    if (await ask('Zamknout volné psaní příkazů na displeji pobočky?', { title: 'Zamknout terminál', confirmLabel: 'Zamknout terminál' })) send('shell_unlock', { minutes: 0 })
  }

  return (
    <div>
      <div className="flex items-center gap-2 flex-wrap text-sm" style={{ color: '#1a2e22' }}>
        <span style={{ width: 10, height: 10, borderRadius: 999, background: u.online ? '#1a8a18' : '#dc2626' }} />
        <b>{txt(dev.name || 'Řídicí jednotka')}</b>
        <Chip tone={u.conn.tone}>{u.conn.label}</Chip>
        {dev.is_active === false && <Chip tone="gray">Vypnutá ve Velíně</Chip>}
        {u.hasStatus && u.st.ready === false && <Chip tone="amber">Ještě startuje</Chip>}
        {u.hasStatus && !u.internet.ok && <Chip tone="red">Bez internetu</Chip>}
        {u.hasStatus && u.internet.ok && u.internet.via && <HintChip tone={u.internet.lteOk ? 'amber' : 'red'} title={`Internet jde přes ${u.internet.via} (zkouška mimo pobočku — na pobočce je jen modem LTE).`}>Internet přes {u.internet.via}{u.internet.lteOk ? '' : ' · modem nejde'}</HintChip>}
        {u.lanBad && <HintChip tone="red" title={u.lanBad.title}>{u.lanBad.text}{u.lan.state ? ` (${txt(u.lan.state)})` : ''}</HintChip>}
        {u.hasStatus && <span className="ml-auto text-[12px]" style={{ color: u.stale ? '#b45309' : '#6b8c7a' }}>stav {formatAge(u.age)}{u.stale ? ' — nemusí být aktuální' : ''}</span>}
      </div>

      {u.nameMismatch && <Line bg="#fef3c7" color="#b45309">Na displeji pobočky je „{u.shownName}“, ve Velíně „{branchName}“ — jednotka si nový název stáhne do 30 s.</Line>}
      {u.update && <Line bg={u.update.bg} color={u.update.color} className="font-bold">Aktualizace: {u.update.text}</Line>}
      {u.problems.length > 0 && <Line bg="#fee2e2" color="#dc2626"><b>Chyba v nastavení jednotky:</b>{u.problems.map((p, i) => <div key={i}>• {txt(p)}</div>)}</Line>}
      <HandoverDeviceInfo handover={u.handover} now={now} />
      {u.pinLockedUntil && (
        <Line bg="#fee2e2" color="#b91c1c" className="flex items-center gap-2 flex-wrap">
          <span><b>⛔ Displej do {u.pinLockedUntil.toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' })} nepřijímá kódy</b> — někdo několikrát zadal chybný. Zákazník se teď ke svým věcem nedostane.</span>
          <Btn tone="red" title={T.PIN_UNLOCK_TITLE} onClick={unlockPin} style={{ background: '#dc2626', color: '#fff' }}>Zrušit blokaci zadávání</Btn>
        </Line>
      )}
      {u.shellFree && (
        <Line bg="#fef3c7" color="#b45309" className="flex items-center gap-2 flex-wrap">
          <span><b>Na displeji pobočky jde teď psát příkazy technika</b> (terminál odemčený ještě {u.shellMin} min).</span>
          <Btn tone="red" title={T.SHELL_LOCK_TITLE} onClick={lockShell}>Zamknout terminál</Btn>
        </Line>
      )}
      {noHw.length > 0 && (
        <Line bg="#fef3c7" color="#b45309">
          {noHw.map(d => (d.door_kind === 'accessories' ? d.label || ACCESSORIES_LABEL : boxLabel(d.box_number))).join(', ')}: chybí zapojení, jednotka tyto dveře nezná a nejdou otevřít. Doplní se v části Technik → Dveře.
        </Line>
      )}

      <div className="mt-3">
        {!u.hasStatus ? (
          <Empty compact hint={u.neverSeen ? 'Spárujte ji: v části Technik → Zařízení a párování opište ID a token na displej pobočky.' : 'Hlásí se každých 30 sekund po startu.'}>
            {u.neverSeen ? 'Jednotka se ještě nikdy neozvala.' : 'Jednotka zatím neposlala stav kójí.'}
          </Empty>
        ) : u.zones.length === 0 ? (
          <Empty compact hint="Doplní se v části Technik → Dveře.">Jednotka nehlásí žádné kóje.</Empty>
        ) : (
          <div style={TILE_GRID}>
            {u.zones.map((z, i) => <ZoneTile key={`${txt(z.zone)}-${txt(z.door_id)}-${i}`} z={z} door={doorMap[z.door_id]} handover={u.handover}
              command={lastCommand(dev.id, `zone:${z.zone}`)} onSend={send} onOpen={open} branchName={branchName} />)}
            {u.outdoor && <OutdoorTile o={u.outdoor} command={lastCommand(dev.id, `zone:${u.outdoor.zone}`)} onSend={send} />}
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 flex-wrap mt-3 pt-3" style={{ borderTop: '1px solid #e2f0ea' }}>
        <ScreenMirrorButton dev={dev} online={u.online} onCommand={sendCommand} />
        <Btn tone="red" title={T.ALL_OFF_TITLE} onClick={allOff}>Vše vypnout</Btn>
        <Btn tone="amber" title={T.RESTART_WAIT_TITLE} onClick={restart}>Restartovat jednotku</Btn>
        <HintList items={[['Obrazovka kiosku', screenMirrorTitle(u.online)], ['Vše vypnout', T.ALL_OFF_TITLE], ['Restartovat jednotku', T.RESTART_WAIT_TITLE]]} />
      </div>
      <CmdStatus command={lastCommand(dev.id, 'unit')} />
      {u.hasStatus && !u.online && (
        <HintBlock className="text-[12px] mt-2" style={{ color: '#b45309' }} title="Kódy zákazníků má jednotka uložené i bez internetu. Příkazy z Velína na ni čekají 10 minut.">
          Jednotka se neozývá. Dveře na místě mohou dál fungovat, odsud je ale teď neovládnete.
        </HintBlock>
      )}
    </div>
  )
}
