import { Btn, Chip, txt, num } from '../BranchRpiUi'
import { HintList } from '../BranchRpiTouchHint'
import CmdStatus from './CmdStatus'

// ─── Dlaždice „Venek“ (status.outdoor, kontrakt §14) — prostor před displejem, zóna bez dveří ───
// Příkazy jdou s { zone } = číslo venku z HW mapy. Bez čísla zóny je jednotka neumí přiřadit → tlačítka jsou vypnutá.
// `tech` (Technik) = zkouška venku a zapojení; jinak Světlo / Hudba.
const NO_ZONE = 'Venek nemá v zapojení číslo zóny (hardware.outdoor.zone) — příkaz nejde poslat.'
const TEST = 'Na 1 s rozsvítí venkovní světlo a na 3 s pustí hudbu; když je u jednotky zákazník, zkoušku odmítne.'
const LIGHT_MODE = { auto: 'svítí, když je někdo u jednotky', always: 'svítí nonstop', off: 'trvale zhasnuto' }
const MUSIC_MODE = { session: 'hraje po zadání kódu', always: 'hraje nonstop', off: 'vypnutá' }

export default function OutdoorTile({ o, tech = false, command, onSend }) {
  const zone = num(o.zone)
  const params = { zone }
  const light = o.light === true, music = o.music === true, active = o.active === true
  const offIn = light ? num(o.off_in_s) : null
  const out = o.audio_out != null && o.audio_out !== '' ? txt(o.audio_out) : ''
  const lightMode = LIGHT_MODE[o.light_mode], musicMode = MUSIC_MODE[o.music_mode]
  const noZone = zone == null
  const musicTitle = noZone ? NO_ZONE : out ? undefined : 'Venek nemá vlastní reproduktor (zvukový výstup) — hudba venku nehraje.'
  return (
    <div className="p-3 rounded-card flex flex-col" style={{ background: active ? '#dcfce7' : '#f1faf7', border: '1px solid #d4e8e0' }}>
      <div className="flex items-center gap-2 flex-wrap">
        <span className="font-extrabold text-sm" style={{ color: '#0f1a14' }}>Venek</span>
        {tech && zone != null && <span className="text-[11px]" style={{ color: '#6b8c7a' }}>zóna {zone}</span>}
        <span className="ml-auto"><Chip tone={active ? 'green' : 'gray'}>{active ? 'někdo je u jednotky' : 'klid'}</Chip></span>
      </div>
      <div className="text-[12px] mt-1" style={{ color: '#4a6357' }}>
        světlo <b>{light ? 'svítí' : 'zhasnuto'}</b>{o.manual === true ? ' (ručně)' : o.manual === false ? ' (ručně vypnuto)' : ''}{offIn != null ? ` · zhasne za ${offIn} s` : ''} · hudba <b>{music ? 'hraje' : 'nehraje'}</b>
      </div>
      {(lightMode || musicMode) && (
        <div className="text-[12px] mt-0.5" style={{ color: '#6b8c7a' }}>
          nastaveno: {[lightMode && `světlo ${lightMode}`, musicMode && `hudba ${musicMode}`].filter(Boolean).join(', ')}
        </div>
      )}
      {tech && <div className="text-[12px] mt-0.5" style={{ color: '#6b8c7a' }}>zvukový výstup {out || '—'}{o.light_ref != null ? ` · relé ${txt(o.light_ref)}` : ''}</div>}
      <div className="flex items-center gap-1.5 flex-wrap mt-auto pt-2">
        {tech ? <Btn tone="blue" small disabled={noZone} title={noZone ? NO_ZONE : TEST} onClick={() => onSend('zone_test', params)}>Test venku</Btn> : <>
          <Btn tone={light ? 'amber' : 'gray'} small disabled={noZone} title={noZone ? NO_ZONE : undefined} onClick={() => onSend(light ? 'light_off' : 'light_on', params)}>{light ? 'Zhasnout' : 'Rozsvítit'}</Btn>
          <Btn tone={music ? 'red' : 'green'} small disabled={noZone} title={musicTitle} onClick={() => onSend(music ? 'music_off' : 'music_on', params)}>{music ? 'Vypnout hudbu' : 'Pustit hudbu'}</Btn>
        </>}
        <HintList items={[noZone && ['Tlačítka', NO_ZONE], tech && !noZone && ['Test venku', TEST], !tech && !noZone && musicTitle && ['Hudba', musicTitle]]} />
      </div>
      <CmdStatus command={command} />
    </div>
  )
}
