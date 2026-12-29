import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import { ask, tell } from '../../lib/ask'
import { staffErr } from '../../lib/staffError'
import { defaultDoorHw } from '../BranchRpiHardwareDefaults'
import { ACCESSORIES_LABEL, isRpiDevice } from '../BranchRpiUi'
import { isOnline } from './deviceOnline'
import { useUnitCommands } from './useUnitCommands'

// ─── Data a zápisy samoobslužné pobočky (řídicí jednotka Raspberry) ───
// Otevření stránky jen ČTE. Všechny zápisy a příkazy jdou výhradně z tlačítek.
// Jak často se tiše přenačtou řádky kiosk_devices — bez toho by se jednotka po 70 s tvářila jako nepřipojená.
const DEVICE_POLL_MS = 15 * 1000
export const hasHw = d => !!(d?.hw && typeof d.hw === 'object' && Object.keys(d.hw).length > 0)
const failed = e => tell(staffErr(e, 'Uložení se nepovedlo.'), { danger: true })

export function useSelfService({ branchId, enabled = true, selfService, motos }) {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [devicesFailed, setDevicesFailed] = useState(false)   // výpadek se nesmí tvářit jako „pobočka nemá jednotku“
  const [data, setData] = useState({ cfg: null, devices: [], doors: [], codes: [], events: [], cameras: [], power: null, logs: [] })
  const [busy, setBusy] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)     // „Obnovit“ → bloky s vlastním načítáním (diagnostika)
  const [liveError, setLiveError] = useState(null)    // chyba tichého přenačítání zařízení
  const [now, setNow] = useState(Date.now())
  const { sendCommand, lastCommand } = useUnitCommands(branchId, failed)
  const patch = useCallback((key, fn) => setData(d => ({ ...d, [key]: typeof fn === 'function' ? fn(d[key]) : fn })), [])
  const { cfg, devices, doors } = data
  const hasUnit = devices.some(isRpiDevice)
  const active = selfService || hasUnit

  const load = useCallback(async () => {
    try {
      const dev = await supabase.from('kiosk_devices').select('*').eq('branch_id', branchId).order('created_at')
      if (!dev.error) patch('devices', dev.data || [])
      setDevicesFailed(!!dev.error)
      // Obslužná pobočka bez jednotky: samoobslužné bloky se neukazují, dál se nic nenačítá
      if (!selfService && !dev.error && !(dev.data || []).some(isRpiDevice)) { setError(null); return }
      const [c, d, s, ev, cam, pw, lg] = await Promise.all([
        supabase.from('branch_kiosk_config').select('*').eq('branch_id', branchId).maybeSingle(),
        supabase.from('branch_doors').select('*').eq('branch_id', branchId).order('door_kind').order('box_number'),
        supabase.from('branch_service_codes').select('*').eq('branch_id', branchId).order('created_at'),
        supabase.from('branch_door_events').select('*').eq('branch_id', branchId).order('created_at', { ascending: false }).limit(30),
        supabase.from('branch_cameras').select('*').eq('branch_id', branchId).order('sort_order').order('created_at'),
        supabase.from('branch_power_status').select('*').eq('branch_id', branchId).maybeSingle(),
        supabase.from('kiosk_logs').select('*').eq('branch_id', branchId).order('created_at', { ascending: false }).limit(40),
      ])
      // supabase-js chybu nevyhazuje — selhaný dotaz se nesmí tvářit jako prázdná pobočka; dřívější data zůstanou
      const bad = dev.error ? [`řídicí jednotka (${dev.error.message})`] : []
      const use = (res, label, key, empty) => { if (res.error) bad.push(`${label} (${res.error.message})`); else patch(key, res.data || empty) }
      use(c, 'nastavení', 'cfg', null); use(d, 'dveře', 'doors', []); use(s, 'servisní hesla', 'codes', []); use(ev, 'log otevření', 'events', [])
      use(cam, 'kamery', 'cameras', []); use(pw, 'stav elektrárny', 'power', null); use(lg, 'hlášení jednotky', 'logs', [])
      setRefreshKey(k => k + 1)
      setError(bad.length ? `Chybí: ${bad.join(', ')}. Co vidíte, může být staré.` : null)
    } catch (e) { setError(e.message) } finally { setLoading(false) }
  }, [branchId, selfService, patch])
  useEffect(() => { if (enabled) { setLoading(true); load() } }, [load, enabled])

  // Tik hodin + tiché přenačtení JEN zařízení (malý dotaz); skrytá záložka databázi nezatěžuje, po návratu se načte hned
  useEffect(() => {
    if (!active) return undefined
    let alive = true
    const tick = async () => {
      setNow(Date.now())
      if (document.hidden) return
      const { data: rows, error: e } = await supabase.from('kiosk_devices').select('*').eq('branch_id', branchId).order('created_at')
      if (!alive) return
      setLiveError(e ? e.message : null)
      if (!e && rows) patch('devices', rows)
    }
    const t = setInterval(tick, DEVICE_POLL_MS)
    const onVisible = () => { if (!document.hidden) tick() }
    document.addEventListener('visibilitychange', onVisible)
    return () => { alive = false; clearInterval(t); document.removeEventListener('visibilitychange', onVisible) }
  }, [branchId, active, patch])

  // Zápis → při chybě hláška; `reload` = znovu načíst vše. Vrací true / false.
  const run = async (query, { reload = false, wait = false } = {}) => {
    if (wait) setBusy(true)
    try {
      const { error: e } = await query()
      if (e) throw e
      if (reload) await load()
      return true
    } catch (e) { failed(e); return false } finally { if (wait) setBusy(false) }
  }
  const ROW = { reload: true, wait: true }
  const edit = (key, table) => (id, p) => {
    patch(key, rows => rows.map(r => (r.id === id ? { ...r, ...p } : r)))
    return run(() => supabase.from(table).update(p).eq('id', id))
  }
  const remove = (table, question, confirmLabel) => async id => {
    if (await ask(question, { danger: true, confirmLabel })) await run(() => supabase.from(table).delete().eq('id', id), { reload: true })
  }

  const actions = {
    ensureConfig: () => run(() => supabase.from('branch_kiosk_config').insert({ branch_id: branchId }), ROW),
    saveCfg: p => { patch('cfg', c => ({ ...c, ...p })); return run(() => supabase.from('branch_kiosk_config').update(p).eq('branch_id', branchId)) },
    addDevice: name => run(() => supabase.from('kiosk_devices').insert({ branch_id: branchId, name: name?.trim() || 'Nová řídicí jednotka' }), ROW),
    saveDevice: edit('devices', 'kiosk_devices'),
    deleteDevice: remove('kiosk_devices', 'Smazat zařízení? Řídicí jednotku bude nutné znovu spárovat (nové ID + token).', 'Smazat zařízení'),
    saveDoor: edit('doors', 'branch_doors'),
    deleteDoor: remove('branch_doors', 'Smazat tyto dveře? Jednotka je přestane ovládat a kódy k nim přestanou otevírat.', 'Smazat dveře'),
    addCamera: () => run(() => supabase.from('branch_cameras').insert({ branch_id: branchId, name: 'Nová kamera', kind: 'snapshot' }), ROW),
    saveCamera: edit('cameras', 'branch_cameras'),
    deleteCamera: remove('branch_cameras', 'Smazat kameru?', 'Smazat kameru'),
    toggleCode: c => run(() => supabase.from('branch_service_codes').update({ is_active: !c.is_active }).eq('id', c.id), { reload: true }),
    deleteCode: remove('branch_service_codes', 'Smazat servisní heslo?', 'Smazat heslo'),
    async addCode(code, label, action = 'service') {
      if (!code.trim()) return
      const { data: { user } } = await supabase.auth.getUser()
      const row = { branch_id: branchId, code: code.trim(), label: label.trim() || null, created_by: user?.id || null }
      if (action === 'diagnostics') row.action = 'diagnostics'
      await run(() => supabase.from('branch_service_codes').insert(row), ROW)
    },
    // Založí dveře (kóje N / šatna) — používá „Načíst výchozí mapu“; vrací řádek nebo null
    async createDoor(row) {
      const { data: made, error: e } = await supabase.from('branch_doors').insert({ branch_id: branchId, ...row }).select('*').single()
      if (e) { failed(e); return null }
      patch('doors', ds => [...ds, made])
      return made
    },
    // Chybějící dveře podle čísel kójí motorek + šatna; dveřím bez zapojení doplní výchozí (jinak je jednotka nezná)
    async ensureDoors() {
      setBusy(true)
      try {
        const existing = new Set(doors.filter(d => d.door_kind === 'motorcycle').map(d => d.box_number))
        const rows = []
        ;(motos || []).filter(m => m.box_number != null).forEach(m => {
          if (existing.has(m.box_number)) return
          const row = { door_kind: 'motorcycle', box_number: m.box_number, label: null }   // bez modelu: motorky se mezi kójemi přesouvají
          rows.push({ branch_id: branchId, ...row, hw: defaultDoorHw(row) || {} })
        })
        if (!doors.some(d => d.door_kind === 'accessories')) {
          const row = { door_kind: 'accessories', box_number: null, label: ACCESSORIES_LABEL }
          rows.push({ branch_id: branchId, ...row, hw: defaultDoorHw(row, [...doors, ...rows]) || {} })
        }
        if (rows.length) {
          const { error: e } = await supabase.from('branch_doors').insert(rows)
          if (e) throw e
        }
        const all = [...doors, ...rows]
        for (const d of doors.filter(x => !hasHw(x))) {
          const hw = defaultDoorHw(d, all)
          if (!hw) continue
          const { error: e } = await supabase.from('branch_doors').update({ hw }).eq('id', d.id)
          if (e) throw e
        }
        await load()
      } catch (e) { failed(e) } finally { setBusy(false) }
    },
  }

  // Připojená jednotka = přes ni jdou akce kamer a zkoušky zvuku
  const onlineDevice = devices.find(d => d.is_active && isRpiDevice(d) && isOnline(d, now)) || null
  const remote = async (command, params = {}) => {
    if (!onlineDevice) { tell('Řídicí jednotka pobočky teď není připojená — na dálku to nejde.', { danger: true }); return false }
    return sendCommand(onlineDevice, command, params)
  }
  return { ...data, cfg, loading, error, devicesFailed, liveError, busy, now, refreshKey, hasUnit, active, onlineDevice, load, sendCommand, lastCommand, remote, ...actions }
}
