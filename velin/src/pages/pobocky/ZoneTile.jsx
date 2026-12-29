import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Btn, txt, num, arr } from '../BranchRpiUi'
import { HintBlock, HintList } from '../BranchRpiTouchHint'
import { ZoneHandoverInfo } from '../BranchRpiHandover'
import * as T from '../BranchRpiCmdTitles'
import { STATE_CZ, STATE_BG, FAULT_CZ, SIGNALS, SIGNAL_CZ, zoneName } from './unitStatus'
import CmdStatus from './CmdStatus'

// ─── Dlaždice zóny ───
// `tech` = false (Provoz): stav + Otevřít / Světlo / Hudba. `tech` = true (Technik): surový vstup, signalizace, zkoušky, polarita.

const KEYFRAMES = '@keyframes rpiBlink { 0%,49% { opacity: 1 } 50%,100% { opacity: .15 } } @keyframes rpiPulse { 0%,100% { opacity: 1 } 50% { opacity: .25 } }'
const DOT = {
  red: { background: '#dc2626' }, green: { background: '#1a8a18' },
  green_pulse: { background: '#1a8a18', animation: 'rpiPulse 1.5s ease-in-out infinite' },
  red_blink: { background: '#dc2626', animation: 'rpiBlink 1s steps(1) infinite' },
  both_blink: { background: 'linear-gradient(90deg,#dc2626 50%,#1a8a18 50%)', animation: 'rpiBlink 1s steps(1) infinite' },
}
function SignalDot({ signal }) {
  const label = `Signalizace: ${SIGNAL_CZ[signal] || signal || '—'}`
  return <><style>{KEYFRAMES}</style><span role="img" aria-label={label} title={label} style={{ width: 12, height: 12, borderRadius: 999, display: 'inline-block', border: '1px solid rgba(0,0,0,.08)', background: '#d4e8e0', ...DOT[signal] }} /></>
}

// Poslední událost zóny (EventKind v motogo_box/models.py) — neznámá se ukáže, jak přišla
const EVENT_CZ = {
  ACCESS_GRANTED: 'kód přijat', ACCESS_DENIED: 'přístup odmítnut', DOOR_OPENED: 'dveře otevřeny', DOOR_CLOSED: 'dveře zavřeny', SESSION_COMPLETED: 'návštěva dokončena',
  OPEN_TIMEOUT: 'dveře se včas neotevřely', SESSION_OVERTIME: 'překročený čas', SESSION_OVERTIME_ALERT: 'upozornění na překročený čas', FORCED_OPEN: 'dveře otevřeny bez kódu',
  CONTACT_FAULT: 'porucha kontaktu', CONTACT_TEST: 'test kontaktu', IO_OFFLINE: 'modul neodpovídá', IO_ONLINE: 'modul zase odpovídá', REMOTE_COMMAND: 'příkaz z Velína',
  PROTOCOL_SHOWN: 'zobrazen předávací protokol', PROTOCOL_SIGNED: 'podepsán předávací protokol',
}

export default function ZoneTile({ z, door, handover, tech = false, command, onSend, onConfirm, onOpen, onSaveDoor, branchName }) {
  const [sig, setSig] = useState('')
  const state = txt(z.state ?? '').toUpperCase()
  const fault = state === 'FAULT'
  const name = zoneName(z, door)
  const zoneNo = num(z.zone)
  const params = { zone: zoneNo }
  const signal = txt(z.signal ?? '').toLowerCase()
  const started = z.session_started_at ? new Date(txt(z.session_started_at)) : null
  const canFlip = !!(door && onSaveDoor && z.closed_level != null)
  const noSpeaker = z.speaker === false
  const musicTitle = noSpeaker ? 'Tato zóna nemá reproduktor — po zadání kódu tu hudba nehraje, není to chyba.'
    : z.music_enabled === false ? 'Hudba je v této zóně vypnutá — po zadání kódu se sama nespustí (mění se v části Technik).' : undefined
  const small = 'text-[12px] mt-0.5'

  async function flip() {
    const next = num(z.closed_level) === 1 ? 0 : 1
    if (await onConfirm(`Otočit polaritu dveřního kontaktu: ${name}, pobočka ${branchName}?\nJednotka pak bude brát jako „zavřeno“ hodnotu ${next} (teď ${txt(z.closed_level)}). Špatná polarita = poplach, i když jsou dveře zavřené.`, 'Otočit polaritu'))
      onSaveDoor(door.id, { hw: { ...(door.hw || {}), closed_level: next } })
  }
  function pickSignal(v) { setSig(''); if (v) onSend('set_signal', { zone: zoneNo, signal: v }) }

  return (
    <div className="p-3 rounded-card flex flex-col" style={{ background: STATE_BG[state] || '#f1faf7', border: `1px solid ${fault ? '#fca5a5' : '#d4e8e0'}` }}>
      <div className="flex items-center gap-2">
        <span className="font-extrabold text-sm truncate" style={{ color: '#0f1a14' }} title={name}>{name}</span>
        {tech && <span className="text-[11px]" style={{ color: '#6b8c7a' }}>zóna {txt(z.zone)}</span>}
        <span className="ml-auto"><SignalDot signal={signal} /></span>
      </div>
      <div className="text-[13px] font-bold mt-1" style={{ color: fault ? '#dc2626' : '#1a2e22' }}>
        {STATE_CZ[state] || state || '—'}{fault && z.fault != null && ` — ${FAULT_CZ[txt(z.fault)] || txt(z.fault)}`}
        {arr(z.io_problems).length > 0 && ` (${arr(z.io_problems).map(txt).join(', ')})`}
      </div>
      <div className={small} style={{ color: '#4a6357' }}>
        dveře <b>{z.door_closed === true ? 'zavřené' : z.door_closed === false ? 'otevřené' : 'neznámé'}</b> · světlo <b>{z.light ? 'svítí' : 'zhasnuto'}</b> · <span title={musicTitle}>hudba <b>{z.music ? 'hraje' : noSpeaker ? 'bez reproduktoru' : z.music_enabled === false ? 'vypnutá' : 'nehraje'}</b></span>
      </div>
      {arr(z.signal_offline).length > 0 && (
        <HintBlock className={small} style={{ color: '#b45309' }} title="Modul světla nebo signalizace této zóny neodpovídá. Dveře a hudba fungují normálně — chybí jen světlo / barevná signalizace.">
          nefunguje světlo / signalizace: {arr(z.signal_offline).map(txt).join(', ')}
        </HintBlock>
      )}
      {(z.booking_id || started) && (
        <div className={small} style={{ color: '#2563eb' }}>
          {z.booking_id ? <Link to={`/rezervace/${z.booking_id}`} className="underline font-bold">rezervace #{txt(z.booking_id).slice(-8).toUpperCase()}</Link> : 'někdo je uvnitř'}
          {started && !isNaN(started) ? ` od ${started.toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' })}` : ''}
        </div>
      )}
      <ZoneHandoverInfo handover={handover} zoneNo={zoneNo} bookingId={z.booking_id} />

      {tech ? (
        <>
          {z.kind === 'accessories' && z.light_until_moto_code != null && (
            <div className={small} style={{ color: z.light_until_moto_code ? '#1a8a18' : '#b45309' }}>
              {z.light_until_moto_code ? 'světlo šatny svítí až do zadání kódu motorky' : 'světlo šatny zhasne po zavření dveří — chcete-li jinak, nastavte u Šatny „svítí do kódu motorky“'}
            </div>
          )}
          {z.contact_ref != null && (
            <HintBlock className={`${small} flex items-center gap-1.5 flex-wrap`} style={{ color: '#1a2e22' }} title={T.CONTACT_TITLE}
              hint={canFlip ? <>{T.CONTACT_TITLE}<span className="block mt-1"><b>Otočit polaritu</b> — {T.POLARITY_TITLE}</span></> : undefined}>
              <span>vstup <b>{txt(z.contact_ref)}</b> = <b>{z.contact_raw === true ? 1 : z.contact_raw === false ? 0 : '?'}</b> · zavřeno = {txt(z.closed_level ?? '?')}
                {z.contact_changes != null && <> · změn od startu: <b>{txt(z.contact_changes)}</b>{num(z.contact_changes) === 0 && num(z.unlocks_since_start) > 0 && <span style={{ color: '#b91c1c' }}> (zámek otevřen {txt(z.unlocks_since_start)}×, vstup se nehnul)</span>}</>}</span>
              {canFlip && <Btn tone="gray" small title={T.POLARITY_TITLE} onClick={flip}>Otočit polaritu</Btn>}
            </HintBlock>
          )}
          {z.last_event != null && <div className={small} style={{ color: '#6b8c7a' }}>poslední událost: {EVENT_CZ[txt(z.last_event)] || txt(z.last_event)}</div>}
          <div className="flex items-center gap-1.5 flex-wrap mt-auto pt-2">
            <select value={sig} onChange={e => pickSignal(e.target.value)} aria-label={`Signalizace ${name}`} title="Ruční nastavení barevné signalizace"
              className="rounded-btn text-[11px] font-bold outline-none cursor-pointer max-lg:min-h-[36px]" style={{ padding: '4px 6px', background: '#fff', border: '1px solid #d4e8e0', color: '#1a2e22' }}>
              <option value="">Signalizace…</option>
              {SIGNALS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
            <Btn tone="blue" small title={T.ZONE_TEST_TITLE} onClick={() => onSend('zone_test', params)}>Test zóny</Btn>
            <Btn tone="blue" small title={T.CONTACT_TEST_TITLE} onClick={() => onSend('contact_test', { ...params, seconds: 20 })}>Test kontaktu</Btn>
            <HintList items={[['Test zóny', T.ZONE_TEST_TITLE], ['Test kontaktu', T.CONTACT_TEST_TITLE]]} />
          </div>
        </>
      ) : (
        <div className="flex items-center gap-1.5 flex-wrap mt-auto pt-2">
          <Btn tone="dark" small onClick={() => onOpen(name, { door_id: z.door_id ?? null, zone: zoneNo, box_number: num(z.box_number), label: name })}>Otevřít</Btn>
          <Btn tone={z.light ? 'amber' : 'gray'} small onClick={() => onSend(z.light ? 'light_off' : 'light_on', params)}>{z.light ? 'Zhasnout' : 'Rozsvítit'}</Btn>
          {(!noSpeaker || z.music) && (
            <Btn tone={z.music ? 'red' : 'green'} small title={musicTitle} onClick={() => onSend(z.music ? 'music_off' : 'music_on', params)}>{z.music ? 'Vypnout hudbu' : 'Pustit hudbu'}</Btn>
          )}
          <HintList items={[musicTitle && ['Hudba', musicTitle]]} />
        </div>
      )}
      <CmdStatus command={command} />
    </div>
  )
}
