import { ask } from '../../lib/ask'
import { Btn, Chip, ErrorBoundary, arr, txt, num, formatUptime, formatAge, isRpiDevice } from '../BranchRpiUi'
import { HintList } from '../BranchRpiTouchHint'
import { ScreenMirrorButton } from '../BranchRpiScreen'
import * as T from '../BranchRpiCmdTitles'
import { readUnit, offlineNote } from './unitStatus'
import { TILE_GRID } from './UnitCard'
import ZoneTile from './ZoneTile'
import OutdoorTile from './OutdoorTile'
import CmdStatus from './CmdStatus'

// ─── Technik: jednotka pod kapotou — moduly, zátěž, modem, příkazy pro servis, surové vstupy a zkoušky zón ───
export default function UnitTech({ ss, branchName }) {
  return (
    <div className="space-y-4">
      {ss.devices.filter(isRpiDevice).map(dev => (
        <ErrorBoundary key={dev.id} title="Řídicí jednotka — technické údaje"><Unit dev={dev} ss={ss} branchName={branchName} /></ErrorBoundary>
      ))}
    </div>
  )
}

/** Tlačítko a vedle něj jednou větou, co udělá. */
function Tool({ label, tone = 'blue', onClick, children, control }) {
  return (
    <div className="grid grid-cols-[220px_1fr] max-sm:grid-cols-1 gap-x-3 gap-y-1 items-center py-1.5" style={{ borderTop: '1px solid #eef6f2' }}>
      <div>{control || <Btn tone={tone} onClick={onClick}>{label}</Btn>}</div>
      <div className="text-[12px]" style={{ color: '#4a6357' }}>{children}</div>
    </div>
  )
}
const Fact = ({ label, children, tone }) => (
  <div className="rounded-lg" style={{ padding: '8px 10px', background: tone === 'red' ? '#fee2e2' : tone === 'amber' ? '#fef3c7' : '#f1faf7' }}>
    <div className="text-[11px] font-bold uppercase" style={{ color: '#6b8c7a' }}>{label}</div>
    <div className="text-[13px] font-semibold" style={{ color: '#0f1a14', overflowWrap: 'anywhere' }}>{children}</div>
  </div>
)

function Unit({ dev, ss, branchName }) {
  const { doors, now, sendCommand, lastCommand, saveDoor } = ss
  const u = readUnit(dev, now, branchName)
  const { st, lte, sys } = u
  const doorMap = Object.fromEntries(arr(doors).map(d => [d.id, d]))
  const send = (command, params = {}) => sendCommand(dev, command, params)
  const confirm = (question, confirmLabel) => ask(question, { title: confirmLabel, danger: true, confirmLabel })
  const confirmSend = async (question, confirmLabel, command, params) => { if (await confirm(question + offlineNote(u), confirmLabel)) send(command, params) }
  const cpu = num(sys.cpu_temp), disk = num(sys.disk_free_pct)
  const usbResets = lte.last24h?.usb_reset ?? 0
  const rndis = lte.mode === 'rndis'

  return (
    <div>
      <div className="flex items-center gap-2 flex-wrap text-sm mb-2" style={{ color: '#1a2e22' }}>
        <b>{txt(dev.name || 'Řídicí jednotka')}</b><Chip tone={u.conn.tone}>{u.conn.label}</Chip>
        {u.shellFree && <Chip tone="amber">⌨ Terminál odemčený ještě {u.shellMin} min</Chip>}
        {sys.reboot_required === true && <Chip tone="amber">Systém čeká na restart</Chip>}
        <span className="text-[12px]" style={{ color: '#6b8c7a' }}>stav {formatAge(u.age)}</span>
      </div>
      {u.hasStatus && (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2 mb-3">
          <Fact label="Verze programu">{txt(st.version ?? dev.app_version ?? '?')}<br />běží {formatUptime(st.uptime_s)}</Fact>
          <Fact label="Nastavení (konfigurace)" tone={st.config_source === 'remote' ? null : 'amber'}>{st.config_source === 'remote' ? 'z Velína' : st.config_source === 'local' ? 'místní soubor (YAML)' : '—'}</Fact>
          <Fact label="Název na displeji" tone={u.nameMismatch ? 'amber' : null}>{u.shownName || '—'}</Fact>
          <Fact label="Internet" tone={u.internet.ok ? null : 'red'}>{u.internet.ok ? `v pořádku${u.internet.via ? ` (přes ${u.internet.via})` : ''}` : 'nejde'}</Fact>
          <Fact label="Modem (LTE)" tone={lte.state === 'connected' || lte.state == null ? null : 'amber'}>{txt(lte.operator ?? lte.state)}{num(lte.rssi) != null ? ` · signál ${num(lte.rssi)} dBm` : ''}<br />
            <span className="font-normal text-[12px]">RSRP {txt(lte.rsrp)} · obnov {txt(lte.reconnects ?? 0)} · resetů USB {txt(lte.usb_resets ?? 0)}</span></Fact>
          <Fact label="Zátěž procesoru (CPU)" tone={cpu > 75 ? 'red' : cpu > 65 ? 'amber' : null}>{cpu == null ? '—' : `${Math.round(cpu)} °C`} · zátěž {txt(sys.load1)}<br /><span className="font-normal text-[12px]">zpomalování (throttled) {txt(sys.throttled)}</span></Fact>
          <Fact label="Místo na disku" tone={disk != null && disk < 10 ? 'red' : null}>{disk == null ? '—' : `${Math.round(disk)} % volné`}<br /><span className="font-normal text-[12px]">paměť {txt(sys.mem_free_pct)} % volné</span></Fact>
          <Fact label="Moduly (Waveshare, Shelly)" tone={u.modules.some(([, ok]) => !ok) ? 'red' : null}>
            <span className="flex gap-1 flex-wrap">{u.modules.length === 0 ? '—' : u.modules.map(([name, ok]) => <Chip key={name} tone={ok ? 'green' : 'red'}>{txt(name)}{ok ? '' : ' — neodpovídá'}</Chip>)}</span></Fact>
        </div>
      )}
      {u.hasStatus && u.playingZone != null && <p className="text-[12px] mb-2" style={{ color: '#4a6357' }}>Právě hraje zóna {u.playingZone}.</p>}

      <CmdStatus command={lastCommand(dev.id, 'unit')} className="mb-2" />
      <Tool label="Načíst nastavení hned" onClick={() => send('sync_config', {})}>Jednotka si nastavení stahuje sama každých 60 sekund; tlačítko (synchronizace) to udělá hned. Změna zapojení se použije, až v kójích nikdo nebude.</Tool>
      <Tool label="Ukázat se na displeji" onClick={() => send('identify', { label: 'Velín' })}>Na displeji se objeví „Tady jsem“ a kóje třikrát zeleně bliknou (identifikace). Nic neotevírá.</Tool>
      <Tool control={<ScreenMirrorButton dev={dev} online={u.online} onCommand={sendCommand} allowControl label="Obrazovka s ovládáním" />}>Displej pobočky živě; po zapnutí „Ovládat“ jde klepat na dálku.</Tool>
      <Tool label="Aktualizovat program" tone="amber" onClick={() => confirmSend(`Aktualizovat program jednotky na pobočce ${branchName}?\nStáhne se nová verze a jednotka se přepne, až u ní nikdo nebude. Výsledek poznáte podle verze programu a řádku „Aktualizace“.`, 'Aktualizovat program', 'update_software', {})}>Stáhne poslední verzi (software) a spustí ji, až u jednotky nikdo nebude.</Tool>
      <Tool label="Restart programu (služba)" tone="amber" onClick={() => confirmSend(`Restartovat program jednotky na pobočce ${branchName} hned?\nNečeká, až bude volno. Kóje se na pár sekund vypnou a znovu načtou; rozdělaný postup zákazníka se přeruší.`, 'Restartovat program', 'restart', {})}>Jen program, ne celý počítač. Hned, trvá pár sekund. Když se něco zaseklo.</Tool>
      <Tool label="Restartovat hned (reboot)" tone="red" onClick={() => confirmSend(`Restartovat celou jednotku na pobočce ${branchName} hned?\nNečeká, až bude volno: kdo je právě v kóji nebo u displeje, přijde o rozdělaný postup. Asi minutu nepůjde zadat kód ani otevřít dveře.`, 'Restartovat hned', 'reboot', {})}>Celý počítač, bez čekání na klid. Šetrný restart je v části Provoz („Restartovat jednotku“).</Tool>
      <Tool label={u.shellFree ? 'Zamknout terminál' : '⌨ Povolit terminál na displeji'} tone={u.shellFree ? 'red' : 'gray'} onClick={() => confirmSend(u.shellFree
        ? 'Zamknout volné psaní příkazů na displeji pobočky?'
        : `Povolit na 30 minut psaní libovolných příkazů na displeji pobočky ${branchName}?\nKdo zná diagnostické heslo, dostane na místě příkazovou řádku jednotky.`,
      u.shellFree ? 'Zamknout terminál' : 'Povolit terminál', 'shell_unlock', { minutes: u.shellFree ? 0 : 30 })}>
        {u.shellFree ? T.SHELL_LOCK_TITLE : 'Na 30 minut pustí psaní příkazů technikovi s diagnostickým heslem; pak se samo zamkne. Se servisním heslem jde terminál rovnou. Každý příkaz se zapíše do Hlášení jednotky.'}</Tool>
      {u.hasStatus && lte.mode != null && (
        <Tool label={rndis ? 'Modem → QMI' : 'Modem → RNDIS (experimentální)'} tone="gray" onClick={() => (rndis
          ? confirmSend('Vrátit modem do režimu QMI?\nInternet pobočky vypadne na ~2 minuty.', 'Přepnout modem', 'lte_mode', { mode: 'qmi' })
          : confirmSend('POZOR, experimentální: přepnout modem do režimu RNDIS?\nInternet vypadne na ~2 minuty a modem může zmizet z USB — pak pomůže jen fyzické odpojení a zapojení modemu. Pokračujte jen s technikem u jednotky.', 'Přepnout modem', 'lte_mode', { mode: 'rndis' }))}>
          Režim <b>{String(lte.mode).toUpperCase()}</b>{lte.usb_mode && lte.usb_mode !== lte.mode ? <b style={{ color: '#b45309' }}> — modem na USB hlásí {String(lte.usb_mode).toUpperCase()}, jednotka to srovná do 2 min</b> : ''}
          {' · '}resetů USB za 24 h: <b style={{ color: usbResets >= 3 ? '#dc2626' : undefined }}>{txt(usbResets)}</b>
          {num(lte.mode_auto_after) > 0 && !rndis && ` · po ${txt(lte.mode_auto_after)} se přepne do RNDIS sám`}
          {lte.mode_switch_to && ` · naposledy se sám přepnul → ${String(lte.mode_switch_to).toUpperCase()} ${formatAge(lte.mode_switch_at ? Math.max(0, Math.round(now / 1000 - lte.mode_switch_at)) : null)}`}
          <HintList items={[['USB resety', T.USB_RESETS_TITLE], rndis ? ['Modem → QMI', T.QMI_TITLE] : ['Modem → RNDIS', T.RNDIS_TITLE]]} />
        </Tool>
      )}

      {u.zones.length > 0 && (
        <>
          <h4 className="text-sm font-extrabold uppercase tracking-wide mt-4 mb-2" style={{ color: '#1a2e22' }}>Vstupy a zkoušky zón</h4>
          <div style={TILE_GRID}>
            {u.zones.map((z, i) => <ZoneTile key={`${txt(z.zone)}-${txt(z.door_id)}-${i}`} tech z={z} door={doorMap[z.door_id]} handover={u.handover} command={lastCommand(dev.id, `zone:${z.zone}`)}
              onSend={send} onConfirm={confirm} onSaveDoor={saveDoor} branchName={branchName} />)}
            {u.outdoor && <OutdoorTile tech o={u.outdoor} command={lastCommand(dev.id, `zone:${u.outdoor.zone}`)} onSend={send} />}
          </div>
        </>
      )}
    </div>
  )
}
