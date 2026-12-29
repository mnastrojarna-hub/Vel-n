import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { ask } from '../lib/ask'
import { plural } from '../lib/format'
import { staffErr } from '../lib/staffError'
import { Empty, LoadError, Loading } from '../components/ui/States'
import Group from './pobocky/Group'
import CmdStatus from './pobocky/CmdStatus'
import { Btn, Chip, ErrorBoundary } from './BranchRpiUi'
import { MusicDropZone, TrackRow, UnitSyncStatus } from './BranchMusicParts'
import { fetchTracks, uploadTrack, updateTrack, deleteTrack, groupTracks, targetLabel, summaryFor, nextSortOrder, isAllowedFile, MAX_SIZE_BYTES, audioModeOf } from './branchMusicHelpers'

// ─── Hudba pobočky — knihovna skladeb (branch_music_tracks + bucket branch-music) ──
// Kód kóje → hudba kóje; kód šatny → hudba šatny; venek hraje při jakémkoli kódu; cíl bez vlastních skladeb hraje společnou (all).
// Jednotka si soubory stáhne sama (kiosk_sync_config.music) — stav v kiosk_devices.status.audio.library.

const HINT = 'Po zadání kódu hraje v kóji (šatně) 1. skladba — uvítací; když zákazník přijede vracet, hraje 2. skladba — návrat. Pořadí měníte ▲▼. Kóje bez vlastních skladeb hraje společnou hudbu.'
const DETAILS = [
  'Za návrat se bere zadání kódu, když od prvního otevření rezervace uplynul čas „Hudba návratu po“ (Technik → Časování, obvykle 3 hodiny). Opakované otevření při vyzvedávání pouští znovu uvítací skladbu.',
  'Chybí-li kóji 1. nebo 2. skladba, vezme se ze Společné. Tlačítko „Hudba“ v části Provoz hraje celý seznam.',
  'Pole „Konec“ zkrátí přehrávání (např. 4:02; prázdné = celá skladba), soubor se nemění. Formát může být libovolný (mp3, wav, flac, ogg, m4a, aac, wma, aiff…).',
  'Venek hraje podle svého režimu (Technik → Venek).',
  'Aby mohla hrát každá kóje svou hudbu a současně, musí mít vlastní zvukový výstup a v Technik → Zvuk musí být zapnutý režim multi. Při ozvučení přepínačem (režim selector) hraje vždy jen jedna kóje a venek nehraje vůbec.',
]

function BranchMusicBlock(props) {
  return (
    <ErrorBoundary title="Hudba pobočky">
      <BranchMusicInner {...props} />
    </ErrorBoundary>
  )
}

function BranchMusicInner({ branchId, doors, devices, now, onCommand, command }) {
  const [tracks, setTracks] = useState([])
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState(null)
  const [loadErr, setLoadErr] = useState(null)
  const [notes, setNotes] = useState([])        // chyby jednotlivých souborů při nahrávání
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [progress, setProgress] = useState({ done: 0, total: 0, name: '' })
  const [target, setTarget] = useState('all')

  // keepError=true: po neúspěšné operaci znovu načíst seznam, ale hlášku chyby nesmazat (onClick předává event → ignorovat)
  const load = useCallback(async (keepError) => {
    try {
      setTracks(await fetchTracks(branchId))
      setLoadErr(null)
      if (keepError !== true) setError(null)
    } catch (e) { setLoadErr(e) } finally { setLoaded(true) }
  }, [branchId])
  useEffect(() => { load() }, [load])

  // Cíl 'door:<id>' smazaných dveří by ve výběru neexistoval — vrátit na společnou
  useEffect(() => {
    if (target.startsWith('door:') && !(doors || []).some(d => `door:${d.id}` === target)) setTarget('all')
  }, [doors, target])

  async function run(fn) {
    setBusy(true)
    try { await fn(); setError(null) } catch (e) {
      await load(true)                                 // vrátit optimistickou změnu ze serveru…
      setError(staffErr(e, 'Změna hudby se neuložila.'))   // …a chybu nechat viditelnou
    } finally { setBusy(false) }
  }

  async function handleFiles(files) {
    const bad = files.filter(f => !isAllowedFile(f) || f.size > MAX_SIZE_BYTES)
      .map(f => `„${f.name}“ — ${!isAllowedFile(f) ? 'nepodporovaný formát' : 'větší než 200 MB'}`)
    const ok = files.filter(f => isAllowedFile(f) && f.size <= MAX_SIZE_BYTES)
    setNotes(bad)
    if (ok.length === 0) return
    setUploading(true)
    setProgress({ done: 0, total: ok.length, name: ok[0].name })
    const { data: { user } } = await supabase.auth.getUser().catch(() => ({ data: { user: null } }))
    let current = tracks
    const errs = [...bad]
    for (let i = 0; i < ok.length; i++) {
      const file = ok[i]
      setProgress({ done: i, total: ok.length, name: file.name })
      try {
        const row = await uploadTrack({ branchId, file, target, sortOrder: nextSortOrder(current, target), userId: user?.id })
        current = [...current, row]
        setTracks(current)
      } catch (e) {
        errs.push(staffErr(e, `„${file.name}“ se nepodařilo nahrát.`))
        setNotes([...errs])
      }
    }
    setUploading(false)
    setProgress({ done: ok.length, total: ok.length, name: '' })
    await load()
  }

  // Přesun ▲▼ uvnitř skupiny: přečíslovat celou skupinu podle nového pořadí (řeší i shodné sort_order)
  function move(group, index, dir) {
    const j = index + dir
    if (j < 0 || j >= group.items.length) return
    const items = group.items.slice()
    ;[items[index], items[j]] = [items[j], items[index]]
    const changes = items.map((t, i) => ({ t, i })).filter(({ t, i }) => Number(t.sort_order) !== i)
    setTracks(ts => ts.map(t => { const c = changes.find(x => x.t.id === t.id); return c ? { ...t, sort_order: c.i } : t }))
    run(() => Promise.all(changes.map(({ t, i }) => updateTrack(t.id, { sort_order: i }))))
  }
  function patch(track, p) {
    setTracks(ts => ts.map(t => t.id === track.id ? { ...t, ...p } : t))
    run(() => updateTrack(track.id, p))
  }
  function moveTarget(track, newTarget) {
    if (newTarget === track.target) return
    patch(track, { target: newTarget, sort_order: nextSortOrder(tracks, newTarget) })
  }
  async function remove(track) {
    if (!(await ask(`Smazat skladbu „${track.title}“?\nSmaže se i nahraný soubor a jednotka ji do minuty odstraní.`, { title: 'Smazat skladbu', danger: true, confirmLabel: 'Smazat skladbu' }))) return
    setTracks(ts => ts.filter(t => t.id !== track.id))
    run(() => deleteTrack(track))
  }

  const groups = groupTracks(tracks, doors)
  const total = tracks.length
  // Vlastní hudba per kóje/šatna/venek funguje jen v režimu multi. Když jsou skladby přiřazené konkrétním
  // cílům, ale jednotka hlásí selector, hrálo by se jinak, než uživatel čeká — proto viditelné varování.
  const perZoneTargets = groups.filter(g => g.target !== 'all' && g.items.some(t => t.is_active)).length
  const selectorDevice = (Array.isArray(devices) ? devices : []).find(d => audioModeOf(d) === 'selector')
  const selectorWarning = perZoneTargets > 0 && !!selectorDevice
  // Zóny s reproduktorem (status jednotky: zones[].speaker), kterým po kódu nic nehraje (0 vlastních ani společných skladeb)
  const unitZones = ((Array.isArray(devices) ? devices : []).find(d => Array.isArray(d?.status?.zones))?.status?.zones) || []
  const silent = loaded ? unitZones.filter(z => z?.speaker === true && z.door_id && summaryFor(`door:${z.door_id}`, groups).warn)
    .map(z => targetLabel(`door:${z.door_id}`, doors)) : []
  return (
    <Group title="Hudba pobočky" hint={HINT}
      action={<Btn tone="blue" onClick={() => load()} disabled={busy || uploading}>Obnovit</Btn>}>
      <details className="text-[13px] mb-3" style={{ color: '#4a6357' }}>
        <summary className="cursor-pointer font-bold">Jak hudba na pobočce funguje</summary>
        <ul className="mt-1 ml-4 space-y-1" style={{ listStyle: 'disc' }}>{DETAILS.map(d => <li key={d}>{d}</li>)}</ul>
      </details>
      <div className="space-y-3">
        <LoadError error={loadErr} what="hudbu pobočky" onRetry={() => load()} />
        {error && <div className="p-2 rounded-card text-[12px]" style={{ background: '#fee2e2', color: '#dc2626' }}>{error}</div>}
        {selectorWarning && (
          <div className="p-2 rounded-card text-[12px]" style={{ background: '#fef3c7', color: '#b45309' }}>
            <b>Vlastní hudba pro jednotlivé kóje zatím nebude hrát.</b> Skladby mají přiřazenou konkrétní kóji ({perZoneTargets}×),
            ale jednotka má jeden zesilovač s přepínačem (režim selector) — hraje vždy jen jedna kóje a venek vůbec.
            V části Technik → Zvuk přepněte způsob ozvučení na multi (dnes stačí „Jen šatna (1 výstup)“)
            a každé zapojené kóji, šatně i venku přiřaďte vlastní zvukový výstup.
          </div>
        )}
        {silent.length > 0 && (
          <div className="p-2 rounded-card text-[12px]" style={{ background: '#fef3c7', color: '#b45309' }}>
            <b>{silent.join(', ')}: žádná hudba</b> — po zadání kódu tam nic nehraje. Nahrajte skladby s cílem {silent.length === 1 ? `„${silent[0]}“` : 'dané zóny'} nebo „Všechny“.
          </div>
        )}
        <MusicDropZone doors={doors} target={target} onTarget={setTarget} uploading={uploading} progress={progress} onFiles={handleFiles} />
        {notes.length > 0 && (
          <div className="p-2 rounded-card text-[12px] space-y-0.5" style={{ background: '#fef3c7', color: '#b45309' }}>
            {notes.map((n, i) => <div key={i}>{n}</div>)}
            <button type="button" onClick={() => setNotes([])} className="text-[11px] font-bold cursor-pointer border-none" style={{ background: 'none', color: '#b45309', padding: 0 }}>Skrýt</button>
          </div>
        )}
        <UnitSyncStatus devices={devices} now={now} onCommand={onCommand} />
        <CmdStatus command={command} />

        {/* Souhrn: co v jednotlivých cílech hraje */}
        <div className="flex flex-wrap gap-1.5">
          {groups.filter(g => g.target !== 'all').map(g => {
            const s = summaryFor(g.target, groups)
            return <Chip key={g.target} tone={s.warn ? 'amber' : 'gray'} title={s.warn ? 'Tento cíl nemá vlastní ani společnou hudbu — po zadání kódu nic nehraje' : undefined}>{targetLabel(g.target, doors)}: {s.text}</Chip>
          })}
        </div>

        {!loaded ? <Loading compact /> : total === 0 ? !loadErr && (
          <Empty compact>Zatím žádná hudba. Přetáhněte soubory do pole výše — do společné hudby, nebo rovnou ke konkrétní kóji, šatně či venku.</Empty>
        ) : (
          <div className="space-y-3">
            {groups.filter(g => g.items.length > 0 || g.target === 'all').map(g => (
              <TargetGroup key={g.target} group={g} groups={groups} doors={doors} busy={busy || uploading}
                onMove={(i, dir) => move(g, i, dir)} onRename={(t, title) => patch(t, { title })} onEnd={(t, end_s) => patch(t, { end_s })}
                onToggle={t => patch(t, { is_active: !t.is_active })} onTarget={moveTarget} onDelete={remove} />
            ))}
          </div>
        )}
      </div>
    </Group>
  )
}

function TargetGroup({ group, groups, doors, busy, onMove, onRename, onEnd, onToggle, onTarget, onDelete }) {
  const s = summaryFor(group.target, groups)
  const unknown = group.target !== 'all' && group.target !== 'outdoor' && !(doors || []).some(d => `door:${d.id}` === group.target)
  return (
    <div>
      <div className="flex items-center gap-2 mb-1 flex-wrap">
        <span className="text-[12px] font-extrabold uppercase" style={{ color: '#1a2e22' }}>{targetLabel(group.target, doors)}</span>
        <Chip tone="gray">{plural(group.items.length, 'skladba', 'skladby', 'skladeb')}</Chip>
        <span className="text-[11px]" style={{ color: s.warn ? '#b45309' : '#6b8c7a' }}>{s.text}</span>
        {unknown && <Chip tone="amber" title="Dveře tohoto cíle už neexistují — skladby přesuňte do jiného cíle">smazané dveře</Chip>}
      </div>
      {group.items.length === 0 ? (
        <Empty compact>Bez skladeb</Empty>
      ) : (
        <div className="space-y-1">
          {group.items.map((t, i) => (
            <TrackRow key={t.id} track={t} doors={doors} index={i} count={group.items.length} busy={busy}
              role={group.target === 'outdoor' || !t.is_active ? null : ['Uvítací', 'Návrat'][group.items.filter(x => x.is_active).indexOf(t)] || null}
              onMove={dir => onMove(i, dir)} onRename={title => onRename(t, title)} onEnd={end_s => onEnd(t, end_s)} onToggle={() => onToggle(t)}
              onTarget={v => onTarget(t, v)} onDelete={() => onDelete(t)} />
          ))}
        </div>
      )}
    </div>
  )
}

export { BranchMusicBlock }
