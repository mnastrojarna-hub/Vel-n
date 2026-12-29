import { useState, useEffect } from 'react'
import Button from '../../components/ui/Button'
import { Empty } from '../../components/ui/States'
import { Btn } from '../BranchRpiUi'
import { useTouchHint, HintedLabel } from '../BranchRpiTouchHint'
import CmdStatus from './CmdStatus'
import Field from './Field'

// ─── Nastavení: kamery pobočky (branch_cameras) — náhled, adresy, akce přes řídicí jednotku ───
const KINDS = [['snapshot', 'obrázek (snapshot JPEG)'], ['mjpeg', 'plynulý obraz (MJPEG)'], ['hls', 'přenos (HLS v rámu)'], ['iframe', 'stránka záznamníku (iframe)']]
const FILL = { width: '100%', height: '100%', objectFit: 'cover' }

export default function CamerasBlock({ ss }) {
  const { cameras, busy, addCamera } = ss
  return (
    <>
      <div className="mb-3"><Button small disabled={busy} onClick={addCamera}>Přidat kameru</Button></div>
      {cameras.length === 0
        ? <Empty compact hint="Přidejte kameru a zadejte adresu náhledu.">Žádné kamery.</Empty>
        : <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(280px, 100%), 1fr))' }}>{cameras.map(cam => <CameraCard key={cam.id} cam={cam} ss={ss} />)}</div>}
      <CmdStatus command={ss.lastCommand(null, 'camera')} />
    </>
  )
}

function CameraCard({ cam, ss }) {
  const { onlineDevice, saveCamera, deleteCamera, remote } = ss
  const [edit, setEdit] = useState(false)
  const [tick, setTick] = useState(Date.now())
  useEffect(() => {   // obrázek se obnovuje každých 5 s
    if (cam.kind !== 'snapshot' || !cam.snapshot_url) return undefined
    const t = setInterval(() => setTick(Date.now()), 5000)
    return () => clearInterval(t)
  }, [cam.kind, cam.snapshot_url])
  const actionTitle = onlineDevice ? 'Spustí akci kamery (adresu zavolá jednotka ze sítě pobočky).' : 'Řídicí jednotka teď není připojená — akce kamery nejde spustit.'
  const actionHint = useTouchHint(cam.control_url ? actionTitle : null)
  const name = cam.name || 'Kamera'
  const save = key => v => saveCamera(cam.id, { [key]: v })
  return (
    <div className="rounded-card overflow-hidden" style={{ background: '#0f1a14', border: '1px solid #d4e8e0' }}>
      <div style={{ aspectRatio: '16 / 9', background: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {cam.kind === 'snapshot' && cam.snapshot_url ? <img src={`${cam.snapshot_url}${cam.snapshot_url.includes('?') ? '&' : '?'}_t=${tick}`} alt={name} style={FILL} />
          : cam.kind === 'mjpeg' && cam.stream_url ? <img src={cam.stream_url} alt={name} style={FILL} />
            : (cam.kind === 'hls' || cam.kind === 'iframe') && cam.stream_url ? <iframe src={cam.stream_url} title={name} style={{ width: '100%', height: '100%', border: 'none' }} allow="autoplay; fullscreen" />
              : <span style={{ color: '#9fb8ac', fontSize: 13 }}>Bez náhledu — chybí adresa</span>}
      </div>
      <div className="p-2">
        <div className="flex items-center gap-2 mb-1">
          <span className="font-bold text-sm" style={{ color: '#fff' }}>{name}</span>
          <span className="ml-auto flex gap-1 items-center">
            {cam.control_url && <Btn small tone="blue" disabled={!onlineDevice} title={actionTitle} onClick={() => remote('camera_control', { url: cam.control_url })}>Akce kamery</Btn>}
            {actionHint.toggle}
            <Btn small onClick={() => setEdit(e => !e)}>{edit ? 'Hotovo' : 'Upravit kameru'}</Btn>
          </span>
        </div>
        {actionHint.body && <div className="mb-1">{actionHint.body}</div>}
        {edit && (
          <div className="space-y-2 pt-1">
            <div className="flex gap-2 flex-wrap">
              <Field label="Název" value={cam.name} onCommit={save('name')} width={150} title="Jak se kamera jmenuje ve Velíně (např. „Vjezd“, „Kóje 1–4“)." />
              <HintedLabel className="flex flex-col gap-0.5 max-lg:max-w-full" style={{ width: 190 }} text="Typ náhledu" textStyle={{ color: '#9fb8ac' }}
                hint="Obrázek = jeden snímek obnovovaný každých 5 s (nejspolehlivější); plynulý obraz přímo z kamery; přenos nebo stránka záznamníku vložená do rámu.">
                <select value={cam.kind} onChange={e => saveCamera(cam.id, { kind: e.target.value })} className="rounded-btn text-sm outline-none" style={{ padding: '6px 8px', background: '#f1faf7', border: '1px solid #d4e8e0' }}>
                  {KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </HintedLabel>
            </div>
            <Field label="Adresa obrázku (JPEG)" value={cam.snapshot_url} onCommit={save('snapshot_url')} placeholder="http://nvr/cam1/snapshot.jpg" width="100%" title="Adresa jednoho obrázku z kamery. Velín si ho obnovuje každých 5 s. Používá se u typu „obrázek“." />
            <Field label="Adresa živého přenosu" value={cam.stream_url} onCommit={save('stream_url')} placeholder="https://nvr/cam1/index.m3u8" width="100%" title="Podle zvoleného typu náhledu (MJPEG / HLS / iframe). U obrázku se nepoužívá." />
            <Field label="Adresa akce (natočení, relé)" value={cam.control_url} onCommit={save('control_url')} placeholder="http://nvr/cam1/preset?n=1" width="100%" title="Volitelné. Po vyplnění se u kamery objeví „Akce kamery“ — adresu zavolá jednotka přímo ze sítě pobočky, ne váš prohlížeč." />
            <Btn small tone="red" onClick={() => deleteCamera(cam.id)}>Smazat kameru</Btn>
          </div>
        )}
      </div>
    </div>
  )
}
