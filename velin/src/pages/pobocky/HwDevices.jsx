import { useState, useEffect, useMemo } from 'react'
import { Empty } from '../../components/ui/States'
import { Btn, HintChip, Input, Select } from '../BranchRpiUi'
import { DEVICE_TYPES } from '../BranchRpiHardwareDefaults'
import EditorFrame, { useDirtyReport } from './EditorFrame'

// ─── Technik: moduly na síti pobočky (`branch_kiosk_config.hardware.devices`) ───
function devicesToRows(devices) {
  return Object.entries(devices || {}).map(([name, d], i) => ({
    _k: `${name}-${i}`, name, type: d?.type || 'wav645', host: d?.host || '', port: d?.port ?? '', unit_id: d?.unit_id ?? '',
  }))
}

export default function DevicesEditor({ hardware, disabled, onSave, onDirty }) {
  const [rows, setRows] = useState(() => devicesToRows(hardware.devices))
  const [dirty, setDirty] = useState(false)
  const [err, setErr] = useState(null)
  useEffect(() => { if (!dirty) setRows(devicesToRows(hardware.devices)) }, [hardware.devices, dirty])
  useDirtyReport(dirty, onDirty)

  const nameCounts = useMemo(() => rows.reduce((m, r) => { m[r.name] = (m[r.name] || 0) + 1; return m }, {}), [rows])
  const NAME_RE = /^[a-z0-9_-]+$/

  function edit(i, patch) {
    setRows(rs => rs.map((r, j) => j === i ? { ...r, ...patch } : r))
    setDirty(true)
  }
  function add() {
    setRows(rs => [...rs, { _k: `new-${Date.now()}`, name: '', type: 'wav645', host: '', port: 502, unit_id: 1 }])
    setDirty(true)
  }
  function remove(i) { setRows(rs => rs.filter((_, j) => j !== i)); setDirty(true) }

  async function save() {
    const devices = {}
    for (const r of rows) {
      const name = r.name.trim()
      if (!NAME_RE.test(name)) { setErr(`Název „${r.name}“ musí být malá písmena, číslice, - nebo _.`); return }
      if (devices[name]) { setErr(`Název modulu se opakuje: „${name}“.`); return }
      if (!r.host.trim()) { setErr(`Zařízení „${name}“ nemá adresu.`); return }
      const dev = { type: r.type, host: r.host.trim() }
      if (r.type !== 'shelly_rgbww') {
        dev.port = parseInt(r.port, 10) || 502
        dev.unit_id = parseInt(r.unit_id, 10) || 1
      }
      devices[name] = dev
    }
    setErr(null)
    await onSave(devices)
    setDirty(false)
  }

  return (
    <EditorFrame hint="Moduly na místní síti pobočky: relé Waveshare (zámky, světla, zvuk, dveřní kontakty) a Shelly RGBWW (barevná světla u kójí). Název si volíte sami — odkazuje se na něj zapojení dveří, takže po přejmenování modulu upravte i dveře."
      action={(
        <>
          <Btn tone="blue" onClick={add} disabled={disabled}>Přidat modul</Btn>
          <Btn tone="dark" onClick={save} disabled={disabled || !dirty}>{dirty ? 'Uložit moduly' : 'Uloženo'}</Btn>
        </>
      )}>
      {rows.length === 0 ? <Empty compact>Žádné moduly — přidejte je, nebo načtěte výchozí zapojení.</Empty> : (
        <div className="space-y-1">
          {rows.map((r, i) => {
            const isShelly = r.type === 'shelly_rgbww'
            const badName = !NAME_RE.test(r.name.trim()) || nameCounts[r.name] > 1
            return (
              <div key={r._k} className="flex items-end gap-2 flex-wrap p-2 rounded-lg" style={{ background: '#f1faf7', border: '1px solid #d4e8e0' }}>
                <Input label="Název" width={110} value={r.name} placeholder="wav645" invalid={badName}
                  title={badName ? 'Název musí být unikátní, malá písmena/číslice/-/_'
                    : 'Vlastní zkratka zařízení, kterou se na něj odkazuje zapojení dveří (např. wav645, shelly1). Malá písmena, číslice, - a _.'}
                  onChange={v => edit(i, { name: v })} />
                {/* Dotyk: šířka podle nejdelší volby — „WAV617 (8 relé + 8 vstupů)“ se při 16px písmu do 200 px nevejde */}
                <Select label="Typ" width={200} className="max-lg:!w-auto" value={r.type} options={DEVICE_TYPES}
                  title="Druh modulu. WAV645 (16 relé) = zámky a další relé; WAV617 = Modbus POE ETH Relay (B) (8 relé + 8 vstupů) = dveřní kontakty, světla, audio i zámky; Shelly Pro RGBWW PM = barevná signalizace u kójí."
                  onChange={v => edit(i, { type: v })} />
                <Input label="Adresa (IP)" width={140} value={r.host} placeholder="192.168.50.20" invalid={!r.host.trim()}
                  title="IP adresa modulu v pobočkové síti LAN (192.168.50.x). Waveshare ji nastavovat ručně NEMUSÍTE: když modul na této adrese neodpovídá, jednotka ho na síti sama najde (i z výroby 192.168.1.254) a tuto IP mu nastaví. Shelly musí mít adresu nastavenou ručně."
                  onChange={v => edit(i, { host: v })} />
                {!isShelly && <Input label="Port" type="number" width={70} value={r.port} title="Síťový port Modbus TCP na relé modulu. Standardně 502 — měňte jen když jste ho v modulu přenastavili. Modul v továrním režimu (Modbus RTU přes TCP, port 4196) jednotka pozná a obslouží sama." onChange={v => edit(i, { port: v })} />}
                {!isShelly && <Input label="Adresa Modbus (Unit ID)" type="number" width={150} value={r.unit_id} title="Adresa zařízení v protokolu Modbus (na štítku/v konfiguraci modulu). U modulů Waveshare standardně 1." onChange={v => edit(i, { unit_id: v })} />}
                {isShelly && <HintChip tone="blue" title="HTTP RPC, port 80">HTTP /rpc</HintChip>}
                <Btn tone="red" small onClick={() => remove(i)} disabled={disabled} style={{ alignSelf: 'center', marginLeft: 'auto' }}>Smazat</Btn>
              </div>
            )
          })}
        </div>
      )}
      {err && <div className="text-[12px] font-bold mt-2" style={{ color: '#dc2626' }}>{err}</div>}
    </EditorFrame>
  )
}
