import { useState, useMemo } from 'react'
import { ask } from '../lib/ask'
import { staffErr } from '../lib/staffError'
import { plural } from '../lib/format'
import { Empty } from '../components/ui/States'
import { Btn, Chip } from './BranchRpiUi'
import Group from './pobocky/Group'
import EditorFrame from './pobocky/EditorFrame'
import DevicesEditor from './pobocky/HwDevices'
import SettingsEditor from './pobocky/HwSettings'
import CmdStatus from './pobocky/CmdStatus'
import { HW_SYNC_NOTE } from './pobocky/syncText'
import { DoorHwEditor } from './BranchRpiDoorHw'
import { AudioOutputsEditor } from './BranchRpiAudioHw'
import { OutdoorHwEditor } from './BranchRpiOutdoorHw'
import { BRNO_DEFAULT_HARDWARE, BRNO_DEFAULT_ZONES, BRNO_DEFAULT_OUTDOOR, pickAccessoriesZone } from './BranchRpiHardwareDefaults'
import { outdoorOf, doorsCollidingWithOutdoor } from './BranchRpiOutdoorHelpers'

// ─── Technik: zapojení a chování řídicí jednotky ─────────────────────────────
// Editor `branch_kiosk_config.hardware` (moduly, časování, zvuk, venek = sekce `outdoor`) a `branch_doors.hw` (zapojení dveří)
// ve sbalených skupinách. onSaveCfg/onSaveDoor mění stav hned a vrací true/false.

const clone = v => JSON.parse(JSON.stringify(v))
const doorName = d => (d.door_kind === 'accessories' ? 'šatna' : `kóje ${d.box_number}`)
const NOTE_STYLE = { green: { background: '#dcfce7', color: '#1a8a18' }, amber: { background: '#fef3c7', color: '#b45309' }, red: { background: '#fee2e2', color: '#dc2626' } }

// Sekce `network` (záložní brána kabelem) byla ZRUŠENA — při každém uložení klíč vyhodit, aby ho staré mapy už nenesly.
// Internet jednotky jde výhradně přes LTE.
function withoutNetwork(hw) {
  const { network, ...rest } = hw || {}
  return rest
}

function RpiHardwareBlock({ cfg, doors, busy, onSaveCfg, onSaveDoor, onCreateDoor, onRefresh, audioStatus, onRemote, audioCommand }) {
  const hardware = (cfg?.hardware && typeof cfg.hardware === 'object') ? cfg.hardware : {}
  const [loadingDefaults, setLoadingDefaults] = useState(false)
  const [note, setNote] = useState(null)   // { tone, text }
  const [dirty, setDirty] = useState({})   // klíč skupiny → má neuložené změny
  const outdoor = useMemo(() => outdoorOf(hardware), [hardware])   // venek (zóna bez dveří) pro kontrolu duplicit v mapování dveří

  // Blok Venek: `outdoor` kanonický tvar (null = klíč smazat), `audio` = hardware.audio bez legacy kanálu venku (undefined = nechat)
  function saveOutdoor({ outdoor: next, audio }) {
    const hw = { ...hardware }
    if (audio !== undefined) hw.audio = audio
    if (next) hw.outdoor = next; else delete hw.outdoor
    return onSaveCfg({ hardware: hw })
  }

  async function loadBrnoDefaults() {
    const zonesN = BRNO_DEFAULT_ZONES.length
    const targets = (doors || []).filter(d => d.door_kind === 'motorcycle' && d.box_number >= 1 && d.box_number <= zonesN)
    // Šatna (box_number NULL) = nejvyšší zóna šablony, kterou nezabírá žádná kóje
    const accDoor = (doors || []).find(d => d.door_kind === 'accessories')
    const accZone = accDoor ? pickAccessoriesZone(targets.map(d => d.box_number)) : null
    // Chybějící dveře šablona ZALOŽÍ (2026-09-25 — pobočka bez motorek s čísly kójí měla „0 kójí“ a jednotka mapu bez zón odmítla)
    const missingBays = onCreateDoor ? Array.from({ length: zonesN - 1 }, (_, i) => i + 1).filter(n => !targets.some(d => d.box_number === n)) : []
    const createAcc = !!onCreateDoor && !accDoor
    const accText = createAcc ? `Dveře šatny se založí (zóna ${zonesN}).` : !accDoor ? 'Dveře šatny neexistují (skupina „Dveře“ → Doplnit chybějící dveře a zapojení) — zapojí se jen kóje.'
      : accZone ? `Šatna dostane zónu ${accZone} (nejvyšší volná zóna šablony).`
        : `POZOR: pro šatnu nezbyla volná zóna (kóje obsadily všech ${zonesN} zón) — kód k výbavě nebude fungovat, dokud jí nenastavíte zónu ručně.`
    // Dveře, které šablona nepřepisuje (kóje mimo 1–zonesN, šatna bez volné zóny), ale jejich mapa koliduje s venkem —
    // typicky stará 9zónová šablona (zóna 9 = světlo wav617b R1): jednotka by celou mapu odmítla („Venek: … koliduje
    // s dveřmi“ / „už používá zóna 9“). Při načtení se jim mapa vymaže (jako tlačítko „Vymazat“) — uživatel je vidí v potvrzení.
    const rewritten = new Set([...targets, ...(accDoor && accZone ? [accDoor] : [])].map(d => d.id))
    const colliding = doorsCollidingWithOutdoor((doors || []).filter(d => !rewritten.has(d.id)), BRNO_DEFAULT_OUTDOOR)
    const collText = colliding.length
      ? `\nPOZOR: zapojení dveří ${colliding.map(doorName).join(', ')} koliduje s venkem (zóna ${BRNO_DEFAULT_OUTDOOR.zone} / světlo ${BRNO_DEFAULT_OUTDOOR.light.dev} R${BRNO_DEFAULT_OUTDOOR.light.coil + 1} — patrně starší šablona s 9 zónami) a bude VYMAZÁNO; pak jí nastavte volnou zónu ručně.`
      : ''
    const ok = await ask(
      `Načíst výchozí zapojení (šablona Brno, ${zonesN} zón + venek)?\nPřepíše moduly na síti a všechna nastavení zapojení pobočky (včetně venku = zóna ${BRNO_DEFAULT_OUTDOOR.zone}, světlo ${BRNO_DEFAULT_OUTDOOR.light.dev} R${BRNO_DEFAULT_OUTDOOR.light.coil + 1}) a zapojení ${targets.length} dveří (kóje 1–${zonesN - 1})${missingBays.length ? `; založí chybějící dveře kójí ${missingBays.join(', ')}` : ''}. ${accText}${collText}\nPro jinou pobočku pak upravte adresy modulů a počet zón.`,
      { title: 'Načíst výchozí zapojení', danger: true, confirmLabel: 'Přepsat výchozím zapojením' },
    )
    if (!ok) return
    setLoadingDefaults(true)
    setNote(null)
    try {
      let failed = 0
      if ((await onSaveCfg({ hardware: clone(BRNO_DEFAULT_HARDWARE) })) === false) failed++
      for (const d of targets) {
        if ((await onSaveDoor(d.id, { hw: clone(BRNO_DEFAULT_ZONES[d.box_number - 1]) })) === false) failed++
      }
      if (accDoor && accZone && (await onSaveDoor(accDoor.id, { hw: clone(BRNO_DEFAULT_ZONES[accZone - 1]) })) === false) failed++
      for (const n of missingBays) {
        if (!(await onCreateDoor({ door_kind: 'motorcycle', box_number: n, label: `Kóje ${n}`, hw: clone(BRNO_DEFAULT_ZONES[n - 1]) }))) failed++
      }
      if (createAcc && !(await onCreateDoor({ door_kind: 'accessories', box_number: null, label: 'Šatna', hw: clone(BRNO_DEFAULT_ZONES[zonesN - 1]) }))) failed++
      for (const d of colliding) {
        if ((await onSaveDoor(d.id, { hw: {} })) === false) failed++
      }
      const summary = `${plural(Object.keys(BRNO_DEFAULT_HARDWARE.devices).length, 'modul', 'moduly', 'modulů')}, ${targets.length + missingBays.length} kójí${accDoor && accZone ? `, šatna = zóna ${accZone}` : createAcc ? `, šatna = zóna ${zonesN} (založena)` : ''}, venek = zóna ${BRNO_DEFAULT_OUTDOOR.zone} (světlo ${BRNO_DEFAULT_OUTDOOR.light.dev} R${BRNO_DEFAULT_OUTDOOR.light.coil + 1})`
        + (colliding.length ? `; vymazáno zapojení ${colliding.map(doorName).join(', ')} (kolize s venkem)` : '')
      const warn = []
      if (accDoor && !accZone) warn.push(`Šatna nedostala zónu šablony (všech ${zonesN} zón obsadily kóje) — její mapa ${colliding.includes(accDoor) ? 'byla vymazána (kolidovala s venkem)' : 'zůstala beze změny'}; nastavte jí volnou zónu ručně ve skupině „Zapojení dveří“.`)
      if (colliding.some(d => d !== accDoor)) warn.push(`Mapa ${colliding.filter(d => d !== accDoor).map(doorName).join(', ')} kolidovala s venkem a byla vymazána — nastavte ji ručně ve skupině „Zapojení dveří“.`)
      // Stav záložky je už aktualizovaný optimisticky — bez onRefresh (spinner celé záložky by blok odmontoval a poznámku ztratil)
      if (failed) setNote({ tone: 'red', text: `Výchozí zapojení: ${failed}× uložení selhalo — zkuste to znovu. Uloženo: ${summary}.` })
      else if (warn.length) setNote({ tone: 'amber', text: `Výchozí zapojení (šablona Brno, ${zonesN} zón + venek) načteno (${summary}). ${warn.join(' ')}` })
      else setNote({ tone: 'green', text: `Výchozí zapojení (šablona Brno, ${zonesN} zón + venek) načteno (${summary}). ${HW_SYNC_NOTE}` })
    } catch (e) {
      setNote({ tone: 'red', text: staffErr(e, 'Načtení výchozího zapojení se nepovedlo.') })
    } finally {
      setLoadingDefaults(false)
    }
  }

  const disabled = busy || loadingDefaults
  const mark = key => v => setDirty(s => (!!s[key] === v ? s : { ...s, [key]: v }))
  const info = (key, text) => <><span className="text-[13px]" style={{ color: '#4a6357' }}>{text}</span>{dirty[key] && <Chip tone="amber">neuloženo</Chip>}</>
  const noHw = (doors || []).filter(d => !(d.hw && typeof d.hw === 'object' && Object.keys(d.hw).length)).length
  return (
    <>
      <Group title="Zapojení a chování jednotky" hint={`Pět skupin níže: moduly na síti, zapojení dveří, časování, zvuk a venek. ${HW_SYNC_NOTE}`}
        action={<Btn tone="blue" onClick={onRefresh} disabled={disabled}>Obnovit</Btn>}>
        <Btn tone="gray" onClick={loadBrnoDefaults} disabled={disabled}>{loadingDefaults ? 'Načítám…' : 'Načíst výchozí zapojení (šablona Brno, 8 zón + venek)'}</Btn>
        {note && <div role="status" className="p-2 mt-2 rounded-lg text-[13px] font-bold" style={NOTE_STYLE[note.tone] || NOTE_STYLE.green}>{note.text}</div>}
      </Group>
      <Group title="Moduly na síti" collapsible summary={info('devices', plural(Object.keys(hardware.devices || {}).length, 'modul', 'moduly', 'modulů'))}>
        <DevicesEditor hardware={hardware} disabled={disabled} onDirty={mark('devices')} onSave={devices => onSaveCfg({ hardware: withoutNetwork({ ...hardware, devices }) })} />
      </Group>
      <Group title="Zapojení dveří" collapsible summary={info('doors', noHw ? `bez zapojení: ${noHw}` : 'všechny dveře zapojené')}>
        <EditorFrame hint="Zóna = číslo kóje (šatna = volné číslo, v šabloně 8). Čísla relé a vstupů zadávejte tak, jak jsou natištěná na modulu: R1–R8 (WAV617) / R1–R16 (WAV645), vstupy DI1–DI8. Zámek a kontakt jsou povinné; čísla zón, relé i zvukové výstupy se nesmí opakovat (ani s venkem) — jinak jednotka celé zapojení odmítne. Dveře bez zapojení jsou předvyplněné podle čísla kóje, stačí zkontrolovat a uložit.">
          {(doors || []).length === 0
            ? <Empty compact>Žádné dveře. Nejdřív je založte ve skupině „Dveře“ (tlačítko „Doplnit chybějící dveře a zapojení“).</Empty>
            : <DoorHwEditor doors={doors} devices={hardware.devices || {}} audio={hardware.audio} outdoor={outdoor} busy={disabled} onSaveDoor={onSaveDoor} onDirty={mark('doors')} />}
        </EditorFrame>
      </Group>
      <Group title="Časování, kontakty a zabezpečení" collapsible summary={info('settings', 'zámek, světlo, hudba, displej')}>
        <SettingsEditor hardware={hardware} disabled={disabled} onDirty={mark('settings')} onSave={patch => onSaveCfg({ hardware: withoutNetwork({ ...hardware, ...patch }) })} />
      </Group>
      <Group title="Zvuk" collapsible summary={info('audio', hardware.audio?.music_enabled === false ? 'hudba na pobočce vypnutá' : 'hudba na pobočce zapnutá')}>
        <AudioOutputsEditor hardware={hardware} doors={doors} disabled={disabled} status={audioStatus} onCommand={onRemote} onSaveDoor={onSaveDoor} onDirty={mark('audio')}
          onSave={audio => onSaveCfg({ hardware: withoutNetwork({ ...hardware, audio }) })} />
        <CmdStatus command={audioCommand} />
      </Group>
      <Group title="Venek" collapsible summary={info('outdoor', outdoor?.configured ? 'nastavený' : 'nenastavený')}>
        <OutdoorHwEditor hardware={hardware} doors={doors} disabled={disabled} onSave={saveOutdoor} onDirty={mark('outdoor')} />
      </Group>
    </>
  )
}

export { RpiHardwareBlock }
