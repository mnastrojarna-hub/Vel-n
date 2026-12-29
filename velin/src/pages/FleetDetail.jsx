import { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { purgeWebCache } from '../lib/webCache'
import { debugAction, debugLog } from '../lib/debugLog'
import { useDebugMode } from '../hooks/useDebugMode'
import Button from '../components/ui/Button'
import StatusBadge from '../components/ui/StatusBadge'
import ConfirmDialog from '../components/ui/ConfirmDialog'
import Tabs, { useTabParam } from '../components/ui/Tabs'
import { Loading, LoadError, Empty } from '../components/ui/States'
import { staffErr } from '../lib/staffError'
import MotoActionModal from '../components/fleet/MotoActionModal'
import BookingsCalendar from '../components/fleet/BookingsCalendar'
import ServiceTab from '../components/fleet/ServiceTab'
import PricingTab from '../components/fleet/PricingTab'
import MotoMap from '../components/shared/MotoMap'
import InfoTab from './FleetDetailInfoTab'
import { PerformanceTab } from './FleetDetailPhotos'
import { autoTranslateRow } from '../lib/autoTranslate'
import { fetchBlockingBookings, blockingBookingsMessage } from '../components/fleet/bookingGuard'

const TABS = [
  { key: 'udaje', label: 'Údaje' }, { key: 'rezervace', label: 'Rezervace' }, { key: 'cenik', label: 'Ceník' },
  { key: 'servis', label: 'Servis' }, { key: 'mapa', label: 'Mapa' }, { key: 'vykon', label: 'Výkon' },
]
const TAB_KEYS = TABS.map(t => t.key)

export default function FleetDetail() {
  const debugMode = useDebugMode()
  const { id } = useParams()
  const navigate = useNavigate()
  const [moto, setMoto] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [loadError, setLoadError] = useState(null)   // výpadek ≠ „motorka nenalezena“
  const [tab, setTab] = useTabParam(TAB_KEYS, { page: 'FleetDetail' })
  const [confirm, setConfirm] = useState(null)
  const [showActionModal, setShowActionModal] = useState(false)
  // Nájezd naposledy načtený z DB — „Uložit“ posílá mileage jen při změně (kiosk / protokol / přesun
  // ho mezitím mohl zvýšit a starý formulář by ho přepsal); nižší hodnota = korekce s auditem.
  const loadedKm = useRef(null)
  const busyRef = useRef(false)   // vyřazení / smazání jen jednou i při dvojkliku

  useEffect(() => { loadMoto() }, [id])

  // Realtime: stav / pobočka / kóje motorky se změní i mimo tuto obrazovku
  // (DB trigger, cron, jiný admin) → hlavička a status se obnoví hned.
  useEffect(() => {
    let timer = null
    const channel = supabase.channel(`fleet-detail-${id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'motorcycles', filter: `id=eq.${id}` }, () => {
        clearTimeout(timer)
        timer = setTimeout(() => {
          supabase.from('motorcycles').select('*, branches(id, name)').eq('id', id).single()
            .then(({ data }) => { if (data) { loadedKm.current = data.mileage ?? null; setMoto(prev => prev ? { ...prev, ...data } : data) } })
        }, 500)
      })
      .subscribe()
    return () => { clearTimeout(timer); supabase.removeChannel(channel) }
  }, [id])

  async function loadMoto() {
    setLoading(true); setLoadError(null)
    const result = await debugAction('fleet.load', 'FleetDetail', () =>
      supabase.from('motorcycles').select('*, branches(id, name)').eq('id', id).maybeSingle()
    , { moto_id: id })
    if (result?.error) setLoadError(result.error)
    else { setMoto(result?.data); loadedKm.current = result?.data?.mileage ?? null }
    setLoading(false)
  }

  async function handleSave() {
    setSaving(true); setError(null)
    const _today = new Date().toLocaleDateString('sv-SE')
    if (moto.acquired_at && moto.acquired_at > _today) {
      setError('Datum pořízení nesmí být v budoucnu.')
      setSaving(false)
      return
    }
    const normalize = v => typeof v === 'string' ? v.replace(',', '.').trim() : v
    const toInt = v => {
      const s = normalize(v)
      if (s === null || s === undefined || s === '') return null
      const n = Number(s)
      return Number.isFinite(n) ? Math.round(n) : null
    }
    const toNum = v => {
      const s = normalize(v)
      if (s === null || s === undefined || s === '') return null
      const n = Number(s)
      return Number.isFinite(n) ? n : null
    }
    const {
      // Identifikace + zařazení
      // branch_id se tu NEukládá — pobočka se mění jen „Přesunout“ (RPC admin_move_motorcycle, stav tachometru)
      model, spz, vin, brand, category, color, year, acquired_at, stk_valid_until, sort_order,
      // Provoz
      mileage, purchase_mileage, tracking_unit, status, purchase_price, insurance_price,
      // Motor / výkon
      engine_cc, engine_type, transmission, drivetrain,
      power_kw, power_hp, torque_nm, top_speed_kmh,
      // Spotřeba / palivo
      fuel_type, fuel_consumption_l100km, fuel_tank_l,
      // Brzdy / hmotnost / rozměry / komfort
      brake_type, has_abs, has_asc, weight_kg, seat_height_mm, seats_count,
      is_trailer,
      // Oprávnění + délka pronájmu
      license_required, license_groups, min_rental_days, max_rental_days,
      // Texty (auto-překládají se po uložení)
      description, features,
      // Výběr parametrů do krátkého popisu na webu
      short_desc_fields,
    } = moto
    const newKm = toInt(mileage)
    const baseKm = loadedKm.current == null ? null : Number(loadedKm.current)
    const kmChanged = newKm != null && newKm !== baseKm
    const kmLower = kmChanged && baseKm != null && newKm < baseKm
    const updateData = {
      model, spz, vin,
      brand: brand?.trim() || null,
      category, color,
      year: toInt(year),
      acquired_at,
      stk_valid_until: stk_valid_until || null,
      sort_order: toInt(sort_order),
      ...(kmChanged && !kmLower ? { mileage: newKm } : {}),
      purchase_mileage: toInt(purchase_mileage),
      tracking_unit: tracking_unit || 'km',
      status,
      purchase_price: toNum(purchase_price) ?? 0,
      insurance_price: toNum(insurance_price) ?? 0,
      engine_cc: toInt(engine_cc),
      engine_type,
      transmission: transmission || null,
      drivetrain: drivetrain || null,
      power_kw: toNum(power_kw),
      power_hp: toInt(power_hp),
      torque_nm: toNum(torque_nm),
      top_speed_kmh: toInt(top_speed_kmh),
      fuel_type: fuel_type || null,
      fuel_consumption_l100km: toNum(fuel_consumption_l100km),
      fuel_tank_l: toNum(fuel_tank_l),
      brake_type: brake_type || null,
      has_abs, has_asc,
      is_trailer: !!is_trailer,
      weight_kg: toInt(weight_kg),
      seat_height_mm: seat_height_mm || null,
      seats_count: toInt(seats_count),
      license_required: license_required || null,
      license_groups: Array.isArray(license_groups)
        ? license_groups.map(x => String(x).toUpperCase()).filter(Boolean)
        : (license_required ? [String(license_required).toUpperCase()] : []),
      min_rental_days: toInt(min_rental_days),
      max_rental_days: toInt(max_rental_days),
      description,
      features: Array.isArray(features) ? features.map(s => s?.trim()).filter(Boolean) : features,
      short_desc_fields: Array.isArray(short_desc_fields) ? short_desc_fields.filter(Boolean) : [],
    }
    const result = await debugAction('fleet.save', 'FleetDetail', () =>
      supabase.from('motorcycles').update(updateData).eq('id', id)
    , updateData)
    if (result?.error) setError('Změny se neuložily: ' + staffErr(result.error))
    else {
      if (kmChanged && !kmLower) loadedKm.current = newKm
      if (kmLower) {   // snížení nájezdu jen přes RPC (audit + historie stavů tachometru, min. purchase_mileage)
        const { data: cor, error: corErr } = await supabase.rpc('correct_motorcycle_mileage', { p_moto_id: id, p_km: newKm, p_note: 'Úprava nájezdu v detailu motorky' })
        if (corErr) setError('Nájezd se nepodařilo snížit: ' + staffErr(corErr))
        else { loadedKm.current = cor?.mileage ?? newKm; set('mileage', cor?.mileage ?? newKm) }
      }
      purgeWebCache()
      await logAudit('motorcycle_updated', { moto_id: id })
    }
    // Auto-překlad textových polí motorky pro web (na pozadí, neblokuje UI).
    // Web čte translations jsonb: `description` přes localized(), `features` (text[])
    // přes localizedList(). pickTranslatableFields() pole `features` spojí do \n-stringu.
    if (!result?.error) {
      autoTranslateRow({ table: 'motorcycles', id, row: { description, features: updateData.features } })
    }
    setSaving(false)
  }

  // společný obal: jednou i při dvojkliku, chyba se ukáže a stav motorky se tváří dál podle skutečnosti
  async function once(fn) {
    if (busyRef.current) return
    busyRef.current = true; setError(null)
    try { await fn() } catch (e) { setError(staffErr(e)) } finally { busyRef.current = false }
  }

  const handleDeactivate = () => once(async () => {
    const newStatus = moto.status === 'unavailable' ? 'active' : 'unavailable'
    // Vyřazení NESMÍ rušit rezervace. Pokud má motorka aktivní/nadcházející/pending
    // rezervaci, deaktivaci zablokuj — admin každou vyřeší individuálně (úprava
    // rezervace dle dohody se zákazníkem). Aktivace zpět žádné brání.
    if (newStatus !== 'active') {
      const blocking = await fetchBlockingBookings(id)
      if (blocking.length > 0) {
        setError(blockingBookingsMessage(blocking))
        return
      }
    }
    const res = await debugAction('fleet.toggleStatus', 'FleetDetail', () =>
      supabase.from('motorcycles').update({ status: newStatus }).eq('id', id)
    , { moto_id: id, newStatus })
    if (res?.error) throw res.error
    await logAudit('motorcycle_status_changed', { moto_id: id, status: newStatus })
    purgeWebCache()
    setMoto(m => ({ ...m, status: newStatus }))
  })

  const handleDelete = () => once(async () => {
    // Motorku s aktivní/nadcházející/pending rezervací NELZE smazat — smazáním by
    // se ztratila i zákaznická rezervace. Admin musí každou rezervaci nejdřív
    // vyřešit individuálně (úprava rezervace dle dohody se zákazníkem).
    setConfirm(null)
    const blocking = await fetchBlockingBookings(id)
    if (blocking.length > 0) {
      setError(blockingBookingsMessage(blocking))
      return
    }
    const res = await debugAction('fleet.delete', 'FleetDetail', () =>
      supabase.from('motorcycles').delete().eq('id', id)
    , { moto_id: id })
    if (res?.error) throw new Error('Motorku nejde smazat: ' + staffErr(res.error))
    await logAudit('motorcycle_deleted', { moto_id: id })
    purgeWebCache()
    navigate('/flotila')
  })

  async function logAudit(action, details) {
    try { const { data: { user } } = await supabase.auth.getUser(); await supabase.from('admin_audit_log').insert({ admin_id: user?.id, action, new_data: details }) } catch {}
  }

  const set = (k, v) => setMoto(m => ({ ...m, [k]: v }))

  if (loading && !moto) return <Loading />
  if (loadError && !moto) return <LoadError error={loadError} onRetry={loadMoto} what="motorku" />
  if (!moto) return <Empty action={<Button small onClick={() => navigate('/flotila')}>Zpět na flotilu</Button>}>Motorka nenalezena — nejspíš byla smazaná.</Empty>

  return (
    <div>
      {/* Mobil/tablet (max-lg): hlavička se zalamuje; na telefonu (max-sm) název přes celý 1. řádek, stav + SPZ + Správa pod ním */}
      <div className="flex items-center gap-3 mb-5 max-lg:flex-wrap max-lg:gap-y-2">
        <button onClick={() => navigate('/flotila')} className="cursor-pointer max-lg:w-10 max-lg:h-10 max-lg:shrink-0" style={{ background: 'none', border: 'none', fontSize: 18, color: '#1a2e22' }}>←</button>
        <h2 className="font-extrabold text-lg max-sm:basis-[calc(100%-52px)] max-lg:min-w-0" style={{ color: '#0f1a14' }}>{moto.model}</h2>
        <StatusBadge status={moto.status} />
        <span className="text-sm font-mono" style={{ color: '#1a2e22' }}>{moto.spz}</span>
        <button onClick={() => setShowActionModal(true)}
          className="rounded-btn text-sm font-extrabold uppercase cursor-pointer ml-auto max-lg:min-h-[40px]"
          style={{ padding: '6px 14px', background: '#dbeafe', color: '#2563eb', border: 'none' }}>
          Správa motorky
        </button>
      </div>
      <Tabs tabs={TABS} active={tab} onChange={setTab} />
      <LoadError error={loadError} onRetry={loadMoto} what="aktuální stav motorky" />
      {/* DIAGNOSTIKA */}
      {debugMode && (
      <div className="mb-3 p-3 rounded-card" style={{ background: '#fffbeb', border: '1px solid #fbbf24', fontSize: 13, fontFamily: 'monospace', color: '#78350f' }}>
        <strong>DIAGNOSTIKA FleetDetail (#{id?.slice(-8)})</strong><br/>
        <div>moto: {moto.model} ({moto.spz}), status={moto.status}, category={moto.category || '—'}</div>
        <div>branch: {moto.branches?.name || '—'}, mileage: {moto.mileage?.toLocaleString('cs-CZ') || 0} {moto.tracking_unit === 'mh' ? 'MH' : 'km'}</div>
        <div>year: {moto.year || '—'}, engine: {moto.engine_cc || '—'}cc, power: {moto.power_kw || '—'}kW</div>
        <div>STK: {moto.stk_valid_until || '—'}, tab: {tab}</div>
        {error && <div style={{ color: '#dc2626', whiteSpace: 'pre-line' }}>{error}</div>}
      </div>
      )}

      {tab === 'udaje' && <InfoTab moto={moto} set={set} error={error} saving={saving} onSave={handleSave} onDeactivate={handleDeactivate} onDelete={() => setConfirm({ type: 'delete' })} onOpenService={() => setTab('servis')} onMotoReload={loadMoto} />}
      {tab === 'rezervace' && <BookingsCalendar motoId={id} onSwitchTab={setTab} />}
      {tab === 'cenik' && <PricingTab motoId={id} />}
      {tab === 'servis' && <ServiceTab motoId={id} motoMileage={moto.mileage} purchaseMileage={moto.purchase_mileage} trackingUnit={moto.tracking_unit || 'km'} logAudit={logAudit} />}
      {tab === 'mapa' && <MotoMap singleMotoId={id} />}
      {tab === 'vykon' && <PerformanceTab motoId={id} />}
      <ConfirmDialog open={confirm?.type === 'delete'} title="Smazat motorku?" message="Tato akce je nevratná." danger onConfirm={handleDelete} onCancel={() => setConfirm(null)} />
      <MotoActionModal open={showActionModal} moto={moto} onClose={() => setShowActionModal(false)} onUpdated={() => { loadMoto(); setShowActionModal(false) }} />
    </div>
  )
}
