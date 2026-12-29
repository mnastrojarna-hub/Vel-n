import { useState, useEffect, useMemo } from 'react'
import { ask } from '../lib/ask'
import { useDirtyReport } from './pobocky/EditorFrame'
import { HW_SYNC_NOTE, SAVED_HW } from './pobocky/syncText'
import { Btn, Chip, Input, Select, HintedCell, FIT_SELECT, doorKindLabel } from './BranchRpiUi'
import { DoorAudioCell } from './BranchRpiAudioHw'
import {
  ZONE_REFS, ZONE_TIMING_FIELDS, ZONE_MUSIC_OPTIONS, ZONE_LIGHT_OPTIONS, audioMode, channelKey, channelLabel, channelRangeError, defaultDoorHw, toPhysical, fromPhysical, findDuplicateChannels, findDuplicateZones, findDuplicateOutputs, roleTypeError, draftToHw, hwToDraft,
} from './BranchRpiHardwareDefaults'
import { outdoorRefs } from './BranchRpiOutdoorHelpers'
import { useMediaQuery } from '../hooks/useIsMobile'
import { DoorHwSummary } from './BranchRpiDoorHwMobile'
import { useTouchHint, HintRow } from './BranchRpiTouchHint'

// ─── Editor `branch_doors.hw` — mapování zóny na kanály hardwaru ────────────
// Lokální drafty per dveře (indexy od 0 jako v `hw`; políčka ukazují fyzická čísla R1…/DI1… — toPhysical/fromPhysical);
// uložení tlačítkem → onSaveDoor(id, { hw }).
// Stejná pravidla jako validate_hardware() v jednotce: duplicitní kanály mezi dveřmi (i uvnitř jedněch),
// duplicitní čísla zón a špatný typ zařízení pro roli se zvýrazní červeně a BLOKUJÍ uložení
// (jednotka by jinak celou mapu odmítla a Velín by ukazoval „Uloženo“).
// `audio` = hardware.audio: v režimu multi je role Audio výstup `audio.out` (musí existovat v audio.outputs,
// nesmí ho sdílet dvě zóny ani zóna + venek); v režimu selector zůstává relé {dev, coil} beze změny
// a `out` se nekontroluje (jednotka ho v selectoru ignoruje) — zachová se pro připravené multi mapování.
// `outdoor` = outdoorOf(hardware) (venek, zóna bez dveří): jeho číslo zóny, světlo/enable relé i audio výstup
// se počítají do duplicit stejně jako jiné dveře (jednotka: „Venek: … už používá zóna N“, „koliduje s dveřmi“).
// Enable relé venku a výstup venku jen v režimu multi — v selectoru je jednotka nevaliduje (validate_audio končí
// upozorněním); světlo venku a číslo zóny venku platí v obou režimech (validate_outdoor).

function doorTitle(d) {
  return doorKindLabel(d)
}

function DoorHwEditor({ doors, devices, audio, outdoor, busy, onSaveDoor, onDirty }) {
  const [drafts, setDrafts] = useState({})
  useDirtyReport(Object.values(drafts).some(d => d?.dirty && !d.prefilled), onDirty)
  const [msg, setMsg] = useState({})

  // Při změně dveří z DB obnov drafty (jen řádky bez rozpracovaných změn)
  // Dveře bez mapy dostanou předvyplněný draft podle čísla kóje (defaultDoorHw: wav617a R/DI n, wav645 R n) — stačí Uložit.
  useEffect(() => {
    setDrafts(prev => {
      const next = {}
      doors.forEach(d => {
        if (prev[d.id]?.dirty) { next[d.id] = prev[d.id]; return }
        const empty = !(d.hw && typeof d.hw === 'object' && Object.keys(d.hw).length)
        const def = empty ? defaultDoorHw(d, doors) : null
        next[d.id] = def ? { ...hwToDraft(def, d.box_number), dirty: true, prefilled: true } : { ...hwToDraft(d.hw, d.box_number), dirty: false }
      })
      return next
    })
  }, [doors])

  const outdoorZone = outdoor?.zone ?? null
  const multi = audioMode(audio) === 'multi'
  const dupes = useMemo(() => findDuplicateChannels(drafts, outdoorRefs(outdoor, multi)), [drafts, outdoor, multi])
  const dupZones = useMemo(() => findDuplicateZones(drafts, outdoorZone), [drafts, outdoorZone])
  const dupOuts = useMemo(() => (multi ? findDuplicateOutputs(drafts, outdoor?.audio?.out) : new Set()), [drafts, outdoor, multi])
  const deviceNames = Object.keys(devices || {})
  const devOptions = [{ value: '', label: '—' }, ...deviceNames.map(n => ({ value: n, label: n }))]

  function patch(id, fn) {
    setDrafts(prev => ({ ...prev, [id]: { ...fn(prev[id]), dirty: true } }))
  }

  async function save(d) {
    const draft = drafts[d.id]
    const zoneNo = parseInt(draft?.zone, 10)
    if (dupZones.has(zoneNo)) {
      const text = zoneNo === outdoorZone ? `Zónu ${zoneNo} má venek (skupina Venek) — čísla zón musí být unikátní.` : `Číslo zóny se opakuje — zónu ${zoneNo} mají i jiné dveře.`
      setMsg(m => ({ ...m, [d.id]: { text, tone: 'red' } })); return
    }
    const { hw, error } = draftToHw(draft, devices, audio)
    if (error) { setMsg(m => ({ ...m, [d.id]: { text: error, tone: 'red' } })); return }
    if (hw.audio?.out && dupOuts.has(hw.audio.out)) { setMsg(m => ({ ...m, [d.id]: { text: `Zvukový výstup ${hw.audio.out} už používá jiná zóna nebo venek.`, tone: 'red' } })); return }
    const usedChannel = ZONE_REFS.map(role => channelKey(draft[role.key], role)).find(k => k && dupes.has(k))
    if (usedChannel) { setMsg(m => ({ ...m, [d.id]: { text: `Kanál ${channelLabel(usedChannel)} už používá jiná zóna/role nebo venek.`, tone: 'red' } })); return }
    const ok = await onSaveDoor(d.id, { hw })
    if (ok === false) { setMsg(m => ({ ...m, [d.id]: { text: 'Uložení se nepovedlo — zkuste to znovu.', tone: 'red' } })); return }
    setDrafts(prev => ({ ...prev, [d.id]: { ...prev[d.id], dirty: false, prefilled: false } }))
    setMsg(m => ({ ...m, [d.id]: { text: SAVED_HW, tone: 'green' } }))
  }

  const prefilledDoors = doors.filter(d => drafts[d.id]?.prefilled)
  async function saveAllPrefilled() {
    for (const d of prefilledDoors) await save(d)
  }

  async function clear(d) {
    if (!(await ask(`Vymazat zapojení: ${doorTitle(d)}?\nJednotka tyto dveře přestane ovládat a kód zákazníka je neotevře, dokud zapojení nenastavíte znovu.`, { title: 'Vymazat zapojení dveří', danger: true, confirmLabel: 'Vymazat zapojení' }))) return
    await onSaveDoor(d.id, { hw: {} })
    setDrafts(prev => ({ ...prev, [d.id]: { ...hwToDraft({}, d.box_number), dirty: false } }))
    setMsg(m => ({ ...m, [d.id]: { text: `Vymazáno. ${HW_SYNC_NOTE}`, tone: 'amber' } }))
  }

  if (doors.length === 0) return null

  // Vnořený scroll (max-h-96) jen na PC — na dotyku (< 1024 px) seznam roste se stránkou; telefon má řádky sbalené
  return (
    <div className="space-y-1 lg:max-h-96 lg:overflow-y-auto">
      {prefilledDoors.length > 0 && (
        <div className="flex items-center gap-2 flex-wrap text-[12px] font-bold p-2 rounded-lg" style={{ background: '#fef3c7', color: '#b45309' }}>
          <span>{prefilledDoors.length === 1 ? '1 dveře nemají zapojení — předvyplněno' : `${prefilledDoors.length} dveří nemá zapojení — předvyplněno`} podle čísla kóje (zámek R n + kontakt DI n na Relay (B), světlo R n na WAV645). Zkontrolujte zapojení a uložte.</span>
          <Btn tone="dark" disabled={busy} onClick={saveAllPrefilled}>Uložit všechny předvyplněné</Btn>
        </div>
      )}
      {doors.map(d => {
        const draft = drafts[d.id] || hwToDraft(d.hw, d.box_number)
        return (
          <DoorHwRow key={d.id} door={d} draft={draft} devices={devices} audio={audio} devOptions={devOptions} dupes={dupes} dupZones={dupZones} dupOuts={dupOuts}
            outdoorZone={outdoorZone} busy={busy} msg={msg[d.id]} onPatch={fn => patch(d.id, fn)} onSave={() => save(d)} onClear={() => clear(d)} />
        )
      })}
      {dupes.size > 0 && (
        <div className="text-[12px] font-bold p-2 rounded-lg" style={{ background: '#fee2e2', color: '#dc2626' }}>
          Dvakrát použité zapojení: {[...dupes].map(channelLabel).join(', ')} — každý kanál smí používat jen jedna zóna/role (nebo venek).
        </div>
      )}
      {dupZones.size > 0 && (
        <div className="text-[12px] font-bold p-2 rounded-lg" style={{ background: '#fee2e2', color: '#dc2626' }}>
          Opakující se čísla zón: {[...dupZones].join(', ')} — každé dveře (i venek) musí mít vlastní číslo zóny (jednotka by celé zapojení odmítla).
        </div>
      )}
      {dupOuts.size > 0 && (
        <div className="text-[12px] font-bold p-2 rounded-lg" style={{ background: '#fee2e2', color: '#dc2626' }}>
          Dvakrát použité zvukové výstupy: {[...dupOuts].join(', ')} — každý výstup smí používat jen jedna zóna nebo venek.
        </div>
      )}
    </div>
  )
}

// Předpona před číslem kanálu (R = relé, DI = vstup, id = světlo Shelly) — ať je jasné, co se do políčka píše
export function ChannelPrefix({ kind }) {
  return <span className="self-center text-[11px] font-extrabold" style={{ color: '#6b8c7a', minWidth: 14 }}>{kind === 'coil' ? 'R' : kind === 'input' ? 'DI' : 'id'}</span>
}

// Telefon (< 768 px): sbalený souhrn s „Upravit“ (BranchRpiDoorHwMobile.jsx); rozbalený = plný editor + „Sbalit“.
// Tablet a PC: vždy plný editor (beze změny).
function DoorHwRow(props) {
  const phone = useMediaQuery('(max-width: 767px)')
  const [open, setOpen] = useState(false)
  const configured = !!(props.door.hw && typeof props.door.hw === 'object' && Object.keys(props.door.hw).length)
  if (phone && !open) return <DoorHwSummary {...props} configured={configured} onOpen={() => setOpen(true)} />
  return <DoorHwFull {...props} onCollapse={phone ? () => setOpen(false) : null} />
}

const OWN_TIMING_TITLE = 'Časování jen pro tuto zónu. Prázdné pole = platí společné nastavení ze skupiny „Časování“. U kójí nechte prázdné, aby byly stejné; šatně můžete nastavit vlastní doby.'

function DoorHwFull({ door, draft, devices, audio, devOptions, dupes, dupZones, dupOuts, outdoorZone, busy, msg, onPatch, onSave, onClear, onCollapse }) {
  const ownHint = useTouchHint(OWN_TIMING_TITLE)   // dotyk: „i“ u „Vlastní čas“ (na PC bublina)
  const isAcc = door.door_kind === 'accessories'
  const configured = !!(door.hw && typeof door.hw === 'object' && Object.keys(door.hw).length)
  const zoneNo = parseInt(draft.zone, 10)
  const zoneDup = dupZones.has(zoneNo)
  const zoneBad = draft.zone !== '' && !(zoneNo >= 1)
  return (
    <div className="p-2 rounded-lg" style={{ background: isAcc ? '#eff6ff' : '#f1faf7', border: `1px solid ${isAcc && !configured ? '#fca5a5' : draft.dirty ? '#f59e0b' : '#d4e8e0'}` }}>
      <div className="flex items-end gap-2 flex-wrap">
        <div className="flex flex-col gap-1 self-center" style={{ minWidth: 76 }}>
          <Chip tone={isAcc ? 'blue' : 'green'}>{doorTitle(door)}</Chip>
          <Chip tone={configured ? 'gray' : isAcc ? 'red' : 'amber'}>{configured ? 'Zapojeno' : 'Bez zapojení'}</Chip>
        </div>
        <Input label="Zóna" type="number" min={1} width={64} value={draft.zone} invalid={zoneBad || zoneDup}
          title={zoneDup ? (zoneNo === outdoorZone ? `Zónu ${zoneNo} má venek — čísla zón musí být unikátní` : `Zónu ${zoneNo} mají i jiné dveře — čísla zón musí být unikátní`) : 'Číslo zóny (kóje = její číslo; šatna = volné číslo, v šabloně 8). Podle něj jednotka pozná, který zámek, světlo a reproduktor k těmto dveřím patří.'}
          onChange={v => onPatch(p => ({ ...p, zone: v }))} />
        {ZONE_REFS.map(role => {
          const ref = draft[role.key] || { dev: '', [role.idx]: '' }
          const key = channelKey(ref, role)
          const dup = key ? dupes.has(key) : false
          if (role.key === 'audio') {
            const out = String(ref.out ?? '').trim()
            return <DoorAudioCell key={role.key} zoneNo={Number.isFinite(zoneNo) ? zoneNo : '?'} audioRef={ref} audio={audio} devices={devices}
              devOptions={devOptions} dup={dup} dupOut={!!out && dupOuts.has(out)} onPatch={onPatch} />
          }
          const zn = Number.isFinite(zoneNo) ? zoneNo : '?'
          const typeErr = roleTypeError(zn, role, ref.dev, devices)
          const idxN = parseInt(ref[role.idx], 10)
          const rangeErr = !typeErr && ref.dev && Number.isFinite(idxN) ? channelRangeError(zn, role, ref.dev, idxN, devices) : null
          const bad = dup || !!typeErr || !!rangeErr
          const title = dup ? 'Tenhle kanál už používá jiná zóna nebo venek — každý zámek, kontakt, světlo i reproduktor smí patřit jen jedné zóně.' : typeErr ? `${typeErr} Povolené: ${role.types.join('/')}.` : rangeErr || role.hint
          const unknownDev = !!(ref.dev && !devices?.[ref.dev])
          return (
            <HintedCell key={role.key} title={title} label={`${role.label}${role.key === 'lock' || role.key === 'contact' ? ' *' : ''}`}>
              <div className="flex gap-1">
                <Select width={96} className={FIT_SELECT} value={ref.dev} options={unknownDev ? [...devOptions, { value: ref.dev, label: `${ref.dev} (?)` }] : devOptions}
                  invalid={bad}
                  onChange={v => onPatch(p => ({ ...p, [role.key]: { ...p[role.key], dev: v } }))} />
                <ChannelPrefix kind={role.kind} />
                <Input width={54} type="number" min={role.kind === 'light' ? 0 : 1} value={toPhysical(role, ref[role.idx])}
                  placeholder={role.kind === 'coil' ? 'R…' : role.kind === 'input' ? 'DI…' : 'id'} invalid={bad}
                  onChange={v => onPatch(p => ({ ...p, [role.key]: { ...p[role.key], [role.idx]: fromPhysical(role, v) } }))} />
              </div>
            </HintedCell>
          )
        })}
        {/* Dotyk: o 16 px širší, aby se „Zavřeno =“ i s tlačítkem „i“ vešlo na jeden řádek (tablet: Uložit zůstane vedle) */}
        <Input label="Zavřeno =" width={70} value={draft.closed_level} placeholder="spol." className="max-lg:!w-[86px]"
          title="Jakou hodnotu hlásí vstup modulu, když jsou TYTO dveře zavřené (0 nebo 1). Prázdné = společné nastavení ze skupiny „Časování, kontakty a zabezpečení“. Měňte jen když má tato zóna jinak zapojené čidlo."
          invalid={draft.closed_level !== '' && draft.closed_level !== '0' && draft.closed_level !== '1'}
          onChange={v => onPatch(p => ({ ...p, closed_level: v }))} />
        <div className="flex gap-1 self-center ml-auto">
          <Btn tone="dark" disabled={busy} onClick={onSave}>Uložit</Btn>
          <Btn tone="red" disabled={busy || !configured} onClick={onClear}>Vymazat</Btn>
          {onCollapse && <Btn tone="gray" onClick={onCollapse}>Sbalit ▴</Btn>}
        </div>
      </div>
      {/* Individuální časování zóny — kóje 1–7 se obvykle nechávají prázdné (jedou na společném nastavení),
          šatna se tu dá nastavit jinak (převlékání trvá déle než zaparkování motorky) */}
      <div className="flex items-end gap-2 flex-wrap mt-1 pt-1" style={{ borderTop: '1px dashed #d4e8e0' }}>
        <span className="text-[10px] max-lg:text-[11px] font-extrabold uppercase self-center" style={{ color: '#6b8c7a', minWidth: 76 }}
          title={OWN_TIMING_TITLE}>
          Vlastní čas{ownHint.toggle && <> {ownHint.toggle}</>}
        </span>
        <HintRow body={ownHint.body} />
        {/* Dotyk: šířka podle nejdelší volby (16px písmo by „Hraje po zadání kódu“ / „Jako kóje — zhasne po zavření“ uřízlo) */}
        <Select label="Hudba" width={168} className="max-lg:!w-auto" value={draft.music_enabled ?? ''} options={ZONE_MUSIC_OPTIONS}
          warn={draft.music_enabled === '0'}
          title="Hraje v této kóji / šatně hudba po zadání kódu? „Podle pobočky“ = řídí se hlavním vypínačem ve skupině „Zvuk“ (výchozí, nechte u kójí). „Nehraje“ umlčí jen tuhle zónu, ostatní hrají dál. Dveří se to nijak netýká, otevírají se vždy."
          onChange={v => onPatch(p => ({ ...p, music_enabled: v }))} />
        <Select label="Světlo" width={214} className="max-lg:!w-auto" value={draft.light_until_moto_code ?? ''} options={ZONE_LIGHT_OPTIONS}
          title="Kdy zhasne bílé světlo zóny. „Jako kóje“ = zhasne po zavření dveří (doběh „Světlo po zavření“, u kójí 0 s = hned). „Šatna“ = po zavření dveří svítí dál a zhasne ho až kód motorky, který zákazník zadá po podpisu protokolu (pojistka: max. doba relace zóny)."
          onChange={v => onPatch(p => ({ ...p, light_until_moto_code: v }))} />
        {ZONE_TIMING_FIELDS.map(f => {
          const v = draft.timings?.[f.key] ?? ''
          const bad = v !== '' && !(parseInt(v, 10) >= 0)
          return (
            <Input key={f.key} label={`${f.label} (${f.unit})`} width={132} type="number" min={0} value={v} placeholder="spol."
              invalid={bad} title={f.hint} className="max-sm:!w-[calc(50%_-_4px)]"
              onChange={val => onPatch(p => ({ ...p, timings: { ...(p.timings || {}), [f.key]: val } }))} />
          )
        })}
      </div>
      {!configured && draft.prefilled && !msg && (
        <div className="text-[11px] font-bold mt-1" style={{ color: '#b45309' }}>
          Předvyplněno podle čísla kóje (zámek a kontakt na Relay (B), světlo na 16CH) — zkontrolujte zapojení a klikněte Uložit.
        </div>
      )}
      {isAcc && !configured && !draft.prefilled && (
        <div className="text-[11px] font-bold mt-1" style={{ color: '#dc2626' }}>
          Šatna nemá HW zónu — kód k výbavě na displeji nebude fungovat (jednotka hlásí „relé pro tyto dveře není ve Velíně nastaveno“). Zadejte volné číslo zóny, zámek (WAV645/WAV617) a kontakt (WAV617) a uložte.
        </div>
      )}
      {msg && <div className="text-[11px] font-bold mt-1" style={{ color: msg.tone === 'red' ? '#dc2626' : msg.tone === 'amber' ? '#b45309' : '#1a8a18' }}>{msg.text}</div>}
    </div>
  )
}

export { DoorHwEditor }
