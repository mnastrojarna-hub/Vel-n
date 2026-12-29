import { useState, useEffect, useMemo, useRef } from 'react'
import { supabase } from '../../lib/supabase'
import { debugAction } from '../../lib/debugLog'
import Modal from '../../components/ui/Modal'
import Button from '../../components/ui/Button'
import BookingStep3 from './BookingStep3'
import { latePickupDiscount } from '../../lib/latePickup'
import { Loading, LoadError } from '../../components/ui/States'
import { czk, dateText, plural } from '../../lib/format'
import { staffErr } from '../../lib/staffError'
import { fetchAllRows } from '../../lib/branchFleet'
import { STATUS_MAP } from '../../components/ui/StatusBadge'
import { useIsMobile } from '../../hooks/useIsMobile'
import { newBookingState } from './newBookingRow'
import GearNewBookingFlow from './GearNewBookingFlow'
import { applySubscriptionToNewBooking, createSubscriptionBooking } from '../subscriptions/SubBookingOption'

const STEP_LABELS = ['Termín', 'Motorka', 'Zákazník & shrnutí']
// „Jen výbava“ = výpůjčka výbavy bez motorky (booking_kind 'gear', GearNewBookingFlow → admin_create_gear_booking)
const GEAR_STEP_LABELS = ['Termín', 'Výbava', 'Zákazník & shrnutí']
const DAY_NAMES = ['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne']
const MONTH_NAMES = ['Leden', 'Únor', 'Březen', 'Duben', 'Květen', 'Červen', 'Červenec', 'Srpen', 'Září', 'Říjen', 'Listopad', 'Prosinec']
const DAY_KEYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']

function fmtDate(d) { return d ? d.toLocaleDateString('cs-CZ') : '—' }
function isoDate(d) {
  if (!d) return ''
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}
// Mobil/tablet, krok 2: seznam motorek nemá vlastní scroll (roluje celý modal), proto lišta Zpět/Pokračovat
// drží u spodního okraje modalu — jinak by „Pokračovat“ bylo až pod celým seznamem. Odsazení = vnitřní
// odsazení Modalu (telefon 16 px, jinak 28 px), stejně jako stickyBarCls v Dokumentech. Desktop beze změny.
const STEP2_BAR_TOUCH = ' sticky z-[6] -bottom-4 sm:-bottom-7 -mx-4 -mb-4 sm:-mx-7 sm:-mb-7 px-4 sm:px-7 py-3 bg-white border-t border-[#e2ece7]'
function sameDay(a, b) { return a && b && isoDate(a) === isoDate(b) }
function inRange(d, from, to) { return d >= from && d <= to }

export default function NewBookingModal({ onClose, onSaved }) {
  const [step, setStep] = useState(1)
  const [mode, setMode] = useState('moto')   // 'moto' | 'gear' (Jen výbava)
  const gearMode = mode === 'gear'
  const stepLabels = gearMode ? GEAR_STEP_LABELS : STEP_LABELS
  const [err, setErr] = useState(null)
  const [saving, setSaving] = useState(false)
  const isMobile = useIsMobile() // < 1024 px: chyba vytvoření u tlačítka (BookingStep3), seznam motorek bez vnitřního scrollu
  const stepsRef = useRef(null) // ukazatel kroků — přes něj se najde posuvný modal
  // Mobil/tablet: po změně kroku modal nahoru — seznam motorek už nemá vlastní scroll, takže krok 2 by jinak
  // začínal uprostřed seznamu (odrolováno z kalendáře kroku 1) bez hlavičky a výběru pobočky. Desktop beze změny.
  useEffect(() => {
    const box = isMobile && stepsRef.current?.closest('.mg-modal')
    if (box) box.scrollTop = 0
  }, [step]) // eslint-disable-line react-hooks/exhaustive-deps

  const [calMonth, setCalMonth] = useState(() => { const n = new Date(); return { m: n.getMonth(), y: n.getFullYear() } })
  const [startDate, setStartDate] = useState(null)
  const [endDate, setEndDate] = useState(null)
  const [calStep, setCalStep] = useState(1)

  const [allMotos, setAllMotos] = useState([])
  const [motoPrices, setMotoPrices] = useState({})
  const [bookings, setBookings] = useState([])
  const [selectedMoto, setSelectedMoto] = useState(null)
  const [loadingMotos, setLoadingMotos] = useState(true)
  const [loadingBookings, setLoadingBookings] = useState(false)
  const [queryError, setQueryError] = useState(null)          // motorky / ceník — bez nich by cena vyšla špatně
  const [bookingsError, setBookingsError] = useState(null)    // obsazenost v termínu
  const [listsError, setListsError] = useState(null)          // zákazníci / pobočky
  const [branches, setBranches] = useState([])
  const [branchFilter, setBranchFilter] = useState('')
  const [customers, setCustomers] = useState([])
  const [noPayment, setNoPayment] = useState(false)
  const [useSub, setUseSub] = useState(false)   // „Čerpat z předplatného“ (jen předplatitel, po nasazení SQL)
  const [subOpts, setSubOpts] = useState({ override: false, note: '' })   // vědomé přebití pravidel tarifu (P13 C3)
  const [subDone, setSubDone] = useState(null)  // vytvořeno s přebitím → shrnutí přebitých pravidel před zavřením

  // Load motorcycles, prices, branches, customers on mount
  async function loadLists() {
    setListsError(null)
    try {
      // všichni zákazníci (databáze vrací nejvýš 1 000 řádků na dotaz)
      setCustomers(await fetchAllRows(() => supabase.from('profiles').select('id, full_name, email, phone, language').order('full_name').order('id')))
      const { data, error } = await supabase.from('branches').select('id, name').order('name')
      if (error) throw error
      setBranches(data || [])
    } catch (e) { setListsError(e) }
  }
  async function loadMotos() {
      setLoadingMotos(true); setQueryError(null)
      try {
        const [motosRes, pricesRes, branchesRes] = await Promise.all([
          supabase.from('motorcycles').select('id, model, spz, category, image_url, status, branch_id, license_required, price_mon, price_tue, price_wed, price_thu, price_fri, price_sat, price_sun').order('model'),
          supabase.from('moto_day_prices').select('*'),
          supabase.from('branches').select('id, name, type'),
        ])
        if (motosRes.error || pricesRes.error) throw motosRes.error || pricesRes.error
        const motoList = motosRes.data || []
        const branchMap = {}; const branchType = {}; (branchesRes.data || []).forEach(b => { branchMap[b.id] = b.name; branchType[b.id] = b.type })
        // branch_type → BookingStep3 ukáže upozornění na výdej kioskem až od 12:00 (samoobsluha + sleva)
        const motosWithBranch = motoList.map(m => ({ ...m, branch_name: branchMap[m.branch_id] || null, branch_type: branchType[m.branch_id] || null }))
        setAllMotos(motosWithBranch)
        const pm = {}; (pricesRes.data || []).forEach(p => { pm[p.moto_id] = p })
        setMotoPrices(pm)
      } catch (e) {
        console.error('[NewBooking] init failed:', e)
        setQueryError(e)
      }
      setLoadingMotos(false)
  }
  useEffect(() => { loadLists(); loadMotos() }, [])

  // Load overlapping bookings when dates change
  function loadOverlaps() {
    if (!startDate || !endDate) { setBookings([]); return }
    setLoadingBookings(true)
    supabase.from('bookings')
      .select('id, moto_id, start_date, end_date, status')
      .in('status', ['reserved', 'active', 'pending'])
      .lte('start_date', isoDate(endDate))
      .gte('end_date', isoDate(startDate))
      .then(({ data, error }) => {
        setBookingsError(error || null)
        setBookings(data || [])
        setLoadingBookings(false)
      }, error => { setBookingsError(error); setLoadingBookings(false) })
  }
  useEffect(loadOverlaps, [startDate, endDate])   // eslint-disable-line react-hooks/exhaustive-deps

  const motos = useMemo(() => allMotos.filter(m => m.status === 'active'), [allMotos])
  const occupiedMotoIds = useMemo(() => new Set(bookings.map(b => b.moto_id)), [bookings])

  const MOTO_DAY_MAP = { 0: 'price_sun', 1: 'price_mon', 2: 'price_tue', 3: 'price_wed', 4: 'price_thu', 5: 'price_fri', 6: 'price_sat' }
  const PRICES_DAY_MAP = { 0: 'price_sunday', 1: 'price_monday', 2: 'price_tuesday', 3: 'price_wednesday', 4: 'price_thursday', 5: 'price_friday', 6: 'price_saturday' }

  function calcPrice(motoId) {
    if (!startDate || !endDate) return null
    const dp = motoPrices[motoId]
    const moto = allMotos.find(m => m.id === motoId)
    let total = 0; const cur = new Date(startDate); const end = new Date(endDate)
    while (cur <= end) {
      const dow = cur.getDay()
      const price = (dp && Number(dp[PRICES_DAY_MAP[dow]])) || (moto && Number(moto[MOTO_DAY_MAP[dow]])) || 0
      total += price
      cur.setDate(cur.getDate() + 1)
    }
    return total
  }

  // Cena 1. dne (stejný zdroj jako calcPrice) — pro slevu 50 % při pozdním vyzvednutí.
  function firstDayPrice(motoId) {
    if (!startDate) return 0
    const dp = motoPrices[motoId]
    const moto = allMotos.find(m => m.id === motoId)
    const dow = startDate.getDay()
    return (dp && Number(dp[PRICES_DAY_MAP[dow]])) || (moto && Number(moto[MOTO_DAY_MAP[dow]])) || 0
  }

  const days = startDate && endDate ? Math.max(1, Math.round((endDate - startDate) / 86400000) + 1) : 0
  const totalPrice = selectedMoto ? calcPrice(selectedMoto.id) : null
  const filteredMotos = branchFilter ? motos.filter(m => m.branch_id === branchFilter) : motos
  const availableMotos = filteredMotos.filter(m => !occupiedMotoIds.has(m.id))
  const unavailableMotos = filteredMotos.filter(m => occupiedMotoIds.has(m.id))
  const statusCounts = useMemo(() => {
    const counts = {}
    allMotos.forEach(m => { counts[m.status] = (counts[m.status] || 0) + 1 })
    return counts
  }, [allMotos])

  function handleCalClick(date) {
    if (calStep === 1) { setStartDate(date); setEndDate(null); setCalStep(2); setSelectedMoto(null) }
    else if (date < startDate) { setStartDate(date); setEndDate(null); setCalStep(2); setSelectedMoto(null) }
    else { setEndDate(date); setCalStep(1); setSelectedMoto(null) }
  }

  function renderCalendar() {
    const { m, y } = calMonth; const firstDay = new Date(y, m, 1)
    let startIdx = firstDay.getDay() - 1; if (startIdx < 0) startIdx = 6
    const daysInMonth = new Date(y, m + 1, 0).getDate()
    const today = new Date(); today.setHours(0, 0, 0, 0)
    const cells = []; for (let i = 0; i < startIdx; i++) cells.push(null)
    for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(y, m, d))
    return (
      <div>
        <div className="flex items-center justify-between mb-3">
          <button onClick={() => setCalMonth(p => p.m === 0 ? { m: 11, y: p.y - 1 } : { m: p.m - 1, y: p.y })} className="cursor-pointer text-sm font-bold max-lg:min-h-[40px] max-lg:min-w-[44px]" style={{ background: '#f1faf7', border: '1px solid #d4e8e0', borderRadius: 8, padding: '4px 10px', color: '#1a2e22' }}>←</button>
          <span className="font-extrabold text-sm" style={{ color: '#0f1a14' }}>{MONTH_NAMES[m]} {y}</span>
          <button onClick={() => setCalMonth(p => p.m === 11 ? { m: 0, y: p.y + 1 } : { m: p.m + 1, y: p.y })} className="cursor-pointer text-sm font-bold max-lg:min-h-[40px] max-lg:min-w-[44px]" style={{ background: '#f1faf7', border: '1px solid #d4e8e0', borderRadius: 8, padding: '4px 10px', color: '#1a2e22' }}>→</button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 3 }}>
          {DAY_NAMES.map(n => <div key={n} className="text-sm font-bold text-center" style={{ color: '#1a2e22', padding: 4 }}>{n}</div>)}
          {cells.map((date, i) => {
            if (!date) return <div key={`e${i}`} />
            const past = date < today; const isStart = sameDay(date, startDate); const isEnd = sameDay(date, endDate)
            const isInRange = startDate && endDate && inRange(date, startDate, endDate); const isSelected = isStart || isEnd
            let bg = '#fff', color = '#0f1a14', border = '1px solid #e5e7eb', fontWeight = 500
            if (past) { color = '#d1d5db'; border = '1px solid #f3f4f6' }
            else if (isSelected) { bg = '#74FB71'; color = '#0f1a14'; border = '1px solid #3dba3a'; fontWeight = 800 }
            else if (isInRange) { bg = '#d1fae5'; border = '1px solid #a7f3d0' }
            return (<button key={i} disabled={past} onClick={() => handleCalClick(date)} className="cursor-pointer text-sm text-center" style={{ background: bg, color, border, borderRadius: 6, padding: '7px 0', fontWeight, opacity: past ? 0.4 : 1 }}>{date.getDate()}</button>)
          })}
        </div>
      </div>
    )
  }

  const busyRef = useRef(false)   // druhý klik nesmí založit druhou rezervaci
  async function handleCreate({ selectedCustomer, pickupTime, notes }) {
    if (saving || busyRef.current) return
    setErr(null); if (!selectedCustomer || !selectedMoto || !startDate || !endDate) { setErr('Vyplňte všechna pole'); return }
    if (useSub && subOpts.override && !subOpts.note.trim()) { setErr('Při přebití pravidel tarifu doplňte důvod.'); return }
    busyRef.current = true; setSaving(true)
    try {
      if (selectedMoto.license_required !== 'N') {
        // `*` kvůli booking_kind: výpůjčka jen výbavy se s motorkou téhož zákazníka smí překrývat (DESIGN §1.9)
        const { data: overlapping, error: ovErr } = await supabase.from('bookings').select('*, motorcycles!moto_id(model, license_required)').eq('user_id', selectedCustomer.id).in('status', ['pending', 'reserved', 'active']).lte('start_date', isoDate(endDate)).gte('end_date', isoDate(startDate))
        if (ovErr) throw ovErr
        const nonKids = (overlapping || []).filter(b => b.booking_kind !== 'gear' && b.motorcycles?.license_required !== 'N')
        if (nonKids.length > 0) throw new Error(`Zákazník má překrývající se rezervaci: ${nonKids[0].motorcycles?.model || ''} (${dateText(nonKids[0].start_date)} – ${dateText(nonKids[0].end_date)})`)
      }
      // Sleva 50 % na 1. den (vyzvednutí >= 12:00, 2+ dní) — parita s webem/appkou;
      // bez ní zákazník platil přes Velín víc než za stejnou rezervaci online.
      const logCreated = async (bookingId, extra = {}) => {
        const { data: { user } } = await supabase.auth.getUser()
        await supabase.from('admin_audit_log').insert({ admin_id: user?.id, action: 'booking_created_admin', new_data: { booking_id: bookingId, moto: selectedMoto.model, customer: selectedCustomer.full_name, no_payment: noPayment, subscription: useSub, ...extra } })
      }
      // Předplatné, druhá vlna (P13 C3): jedno volání serveru — rezervace vznikne rovnou potvrzená za 0 Kč, bez mezistavu
      // „čekající nezaplacená“ a bez e-mailu o nezaplacené rezervaci. Chybí-li RPC, pokračuje se dosavadní cestou níže.
      if (useSub) {
        const sb = await createSubscriptionBooking({
          userId: selectedCustomer.id, motoId: selectedMoto.id, start: isoDate(startDate), end: isoDate(endDate),
          pickupTime, notes, override: subOpts.override, note: subOpts.note,
          deliveryPaid: !!subOpts.deliveryPaid, paymentMethod: subOpts.deliveryMethod || 'cash',
        })
        if (!sb.missing) {
          // placené přistavení: server nic nezaložil — nabídnout potvrzení „zákazník zaplatil“ (delivery_paid)
          if (!sb.ok && sb.deliveryDue != null) setSubOpts(o => ({ ...o, deliveryDue: sb.deliveryDue }))
          if (!sb.ok) throw new Error(`Z předplatného nelze: ${sb.text}`)
          try { await logCreated(sb.bookingId, sb.overridden.length ? { overridden: sb.overridden, override_note: subOpts.note.trim() } : {}) } catch { /* audit je best-effort */ }
          if (sb.overridden.length || sb.conditionalUntil || sb.total > 0) { setSubDone(sb); return }
          onSaved(); return
        }
        setSubOpts({ override: false, note: '' })   // RPC v databázi není → dosavadní cesta (bez možnosti přebití)
      }
      const lateDiscount = latePickupDiscount(startDate, endDate, pickupTime, firstDayPrice(selectedMoto.id))
      const bookingData = { user_id: selectedCustomer.id, moto_id: selectedMoto.id, start_date: isoDate(startDate), end_date: isoDate(endDate), pickup_time: pickupTime, total_price: Math.max(0, (totalPrice || 0) - lateDiscount), late_pickup_discount_amount: lateDiscount, ...(useSub ? {} : newBookingState(noPayment)), notes: notes || null }
      // Předplatné: čekající nezaplacená → apply_subscription_to_booking (server přecení na 0 Kč a potvrdí), bez slevy za pozdní vyzvednutí
      if (useSub) Object.assign(bookingData, { status: 'pending', payment_status: 'unpaid', total_price: totalPrice || 0, late_pickup_discount_amount: 0 })
      const result = await debugAction('bookings.create', 'NewBookingModal', () => supabase.from('bookings').insert(bookingData).select().single(), bookingData)
      if (result?.error) throw result.error
      if (useSub) {
        const ap = await applySubscriptionToNewBooking(result.data.id)
        if (!ap.ok) {
          await supabase.from('bookings').delete().eq('id', result.data.id)
          throw new Error(`Z předplatného nelze: ${ap.text} Rezervace nebyla vytvořena — zrušte volbu „Čerpat z předplatného“ pro běžnou rezervaci.`)
        }
      }
      try { await logCreated(result.data?.id) } catch { /* audit je best-effort — rezervace už existuje */ }
      onSaved()
    } catch (e) { setErr(staffErr(e)) } finally { busyRef.current = false; setSaving(false) }
  }

  return (
    <Modal open title="Nová rezervace" onClose={saving ? () => {} : subDone ? onSaved : onClose} wide>
      {subDone && (
        <div>
          <div className="p-3 rounded-lg mb-4" style={{ background: '#dcfce7', color: '#166534', fontSize: 14, fontWeight: 700 }}>Rezervace z předplatného je vytvořená a potvrzená ({subDone.total > 0 ? `nájem a výbava 0 Kč, přistavení ${czk(subDone.total, { round: true })} zaplaceno` : '0 Kč'}).</div>
          {subDone.conditionalUntil && (
            <div className="p-3 rounded-lg mb-4" style={{ background: '#fef3c7', border: '1px solid #fcd34d', color: '#92400e', fontSize: 13 }}>
              Výpůjčka přesahuje zaplacené období předplatného (do {subDone.conditionalUntil}) — platí jen tehdy, když se předplatné obnoví; jinak ji server zruší.
            </div>
          )}
          {subDone.overridden.length > 0 && (
          <div className="p-3 rounded-lg mb-4" style={{ background: '#fef3c7', border: '1px solid #fcd34d', color: '#92400e', fontSize: 13 }}>
            <div className="font-extrabold uppercase tracking-wide text-xs mb-1">Vědomě přebitá pravidla tarifu</div>
            <ul style={{ margin: 0, paddingLeft: 18 }}>{subDone.overridden.map((t, i) => <li key={i}>{t}</li>)}</ul>
            {subDone.extraDays && <div className="mt-1">Nad limit tarifu: <strong>{subDone.extraDays}</strong>.</div>}
            <div className="mt-2">Důvod: <strong>{subOpts.note.trim()}</strong> — zapsáno v časové ose předplatného.</div>
          </div>
          )}
          <div className="flex justify-end"><Button green onClick={onSaved}>Hotovo</Button></div>
        </div>
      )}
      {!subDone && <>
      {/* kroky — na úzkém displeji se zalomí (jinak přetékaly mimo modal) */}
      <div ref={stepsRef} className="flex items-center gap-2 mb-5 max-lg:flex-wrap max-lg:gap-y-2">
        {stepLabels.map((label, i) => (
          <div key={i} className="flex items-center gap-2">
            <div className="flex items-center gap-1 cursor-pointer" onClick={() => { if (i + 1 < step) setStep(i + 1) }}>
              <div className="text-sm font-extrabold rounded-full flex items-center justify-center" style={{ width: 22, height: 22, background: step > i + 1 ? '#74FB71' : step === i + 1 ? '#0f1a14' : '#e5e7eb', color: step === i + 1 ? '#fff' : step > i + 1 ? '#0f1a14' : '#9ca3af' }}>{step > i + 1 ? '✓' : i + 1}</div>
              <span className="text-sm font-bold uppercase tracking-wide whitespace-nowrap" style={{ color: step === i + 1 ? '#0f1a14' : '#1a2e22' }}>{label}</span>
            </div>
            {i < stepLabels.length - 1 && <div className="max-sm:!w-3" style={{ width: 24, height: 1, background: '#d4e8e0' }} />}
          </div>
        ))}
      </div>
      {/* mobil/tablet v kroku 3: chyba u tlačítka „Vytvořit…“ — tady nahoře by byla mimo odrolovaný výřez */}
      {err && !(isMobile && step === 3) && <div className="p-3 rounded-lg mb-4" style={{ background: '#fee2e2', color: '#dc2626', fontSize: 13 }}>{err}</div>}

      {step >= 2 && <LoadError error={listsError} onRetry={loadLists} what="seznam zákazníků a poboček" />}

      {step === 1 && (
        <div>
          <p className="text-sm mb-3" style={{ color: '#1a2e22' }}>{calStep === 1 ? 'Vyberte datum vyzvednutí:' : 'Vyberte datum vrácení:'}</p>
          {renderCalendar()}
          {startDate && (
            <div className="mt-4 p-3 rounded-lg" style={{ background: '#f1faf7', border: '1px solid #d4e8e0' }}>
              <div className="flex gap-6">
                <div><span className="text-sm font-bold uppercase" style={{ color: '#1a2e22' }}>Vyzvednutí</span><div className="text-sm font-bold" style={{ color: '#0f1a14' }}>{fmtDate(startDate)}</div></div>
                <div><span className="text-sm font-bold uppercase" style={{ color: '#1a2e22' }}>Vrácení</span><div className="text-sm font-bold" style={{ color: endDate ? '#0f1a14' : '#d1d5db' }}>{endDate ? fmtDate(endDate) : 'Vyberte…'}</div></div>
                {days > 0 && <div><span className="text-sm font-bold uppercase" style={{ color: '#1a2e22' }}>Dní</span><div className="text-sm font-bold" style={{ color: '#1a8a18' }}>{days}</div></div>}
              </div>
            </div>
          )}
          <div className="flex justify-end mt-4"><Button green onClick={() => { setErr(null); setStep(2) }} disabled={!startDate || !endDate}>Pokračovat →</Button></div>
        </div>
      )}

      {step === 2 && (
        <div className="flex items-center gap-2 mb-3 flex-wrap">
          {[['moto', 'Motorka'], ['gear', 'Jen výbava']].map(([m, l]) => (
            <button key={m} onClick={() => { setMode(m); setErr(null) }}
              className="rounded-btn text-sm font-extrabold uppercase tracking-wide cursor-pointer max-lg:min-h-[40px]"
              style={{ padding: '6px 14px', border: '1px solid #d4e8e0', background: mode === m ? '#74FB71' : '#f1faf7', color: '#1a2e22' }}>{l}</button>
          ))}
          {gearMode && <span className="text-sm" style={{ color: '#4a6357' }}>Výpůjčka výbavy bez motorky — doklady jen OP/pas + 18 let.</span>}
        </div>
      )}

      {gearMode && step >= 2 && (
        <GearNewBookingFlow step={step} setStep={setStep} startDate={startDate} endDate={endDate} isoDate={isoDate} customers={customers} onSaved={onSaved} />
      )}

      {!gearMode && step === 2 && (
        <div>
          <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
            <p className="text-sm font-bold" style={{ color: '#1a2e22' }}>Volné motorky pro {fmtDate(startDate)} – {fmtDate(endDate)} ({plural(days, 'den', 'dny', 'dní')})</p>
            <div className="flex items-center gap-3">
              <select value={branchFilter} onChange={e => setBranchFilter(e.target.value)} className="text-sm font-bold cursor-pointer" style={{ padding: '5px 10px', borderRadius: 8, border: '1px solid #d4e8e0', background: '#f1faf7', color: '#1a2e22' }}>
                <option value="">Všechny pobočky</option>
                {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
              <span className="text-sm font-bold" style={{ color: '#1a8a18' }}>{availableMotos.length} volných</span>
            </div>
          </div>
          {(loadingMotos || loadingBookings) ? (
            <Loading compact />
          ) : queryError || bookingsError ? (
            // bez ceníku by cena vyšla špatně a bez obsazenosti by se nabízela i půjčená motorka
            <LoadError error={queryError || bookingsError} onRetry={() => { if (queryError) loadMotos(); if (bookingsError) loadOverlaps() }} what="motorky, ceník a obsazenost" />
          ) : (
            // mobil/tablet: bez vnitřního posuvníku — roluje jen modal (vnořený scroll se na telefonu na šířku zasekával)
            <div style={isMobile ? undefined : { maxHeight: 380, overflowY: 'auto' }}>
              {availableMotos.length === 0 && (
                <div className="py-6 text-center">
                  <p className="text-sm" style={{ color: '#1a2e22' }}>Žádná motorka není volná v tomto termínu</p>
                  {allMotos.length === 0 && <p className="text-xs mt-2" style={{ color: '#888' }}>Ve flotile není žádná motorka</p>}
                  {allMotos.length > 0 && motos.length === 0 && (
                    <p className="text-xs mt-2" style={{ color: '#888' }}>
                      Žádná motorka teď není v provozu ({Object.entries(statusCounts).map(([s, c]) => `${STATUS_MAP[s]?.label || s}: ${c}`).join(', ')}).
                    </p>
                  )}
                  {motos.length > 0 && <p className="text-xs mt-2" style={{ color: '#888' }}>V provozu: {motos.length} · rezervací v termínu: {bookings.length}</p>}
                </div>
              )}
              {availableMotos.map(m => {
                const price = calcPrice(m.id); const isSelected = selectedMoto?.id === m.id
                return (
                  // telefon: menší náhled a mezery, ať zbude místo na název motorky
                  <div key={m.id} className="flex items-center gap-4 max-sm:gap-2.5 p-3 rounded-lg mb-2 cursor-pointer" onClick={() => setSelectedMoto(m)} style={{ background: isSelected ? '#eafbe9' : '#f8faf9', border: isSelected ? '2px solid #74FB71' : '1px solid #e5e7eb' }}>
                    {m.image_url ? <img src={m.image_url} alt={m.model} className="max-sm:shrink-0 max-sm:!w-12 max-sm:!h-9" style={{ width: 72, height: 48, objectFit: 'cover', borderRadius: 8 }} /> : <div className="max-sm:shrink-0 max-sm:!w-12 max-sm:!h-9" style={{ width: 72, height: 48, borderRadius: 8, background: '#f1faf7', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22 }}>🏍️</div>}
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-bold" style={{ color: '#0f1a14' }}>{m.model}</div>
                      <div className="text-sm" style={{ color: '#1a2e22' }}>{m.spz || '—'} · {m.category || '—'} · ŘP: {m.license_required || '—'}</div>
                      {m.branch_name && <div className="text-xs" style={{ color: '#888' }}>{m.branch_name}</div>}
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-extrabold" style={{ color: '#1a8a18' }}>{price ? czk(price) : '—'}</div>
                      <div className="text-sm" style={{ color: '#1a2e22' }}>{plural(days, 'den', 'dny', 'dní')}</div>
                    </div>
                    {isSelected && <div style={{ fontSize: 16, color: '#1a8a18' }}>✓</div>}
                  </div>
                )
              })}
              {unavailableMotos.length > 0 && (
                <>
                  <div className="text-sm font-bold uppercase tracking-wide mt-4 mb-2" style={{ color: '#dc2626' }}>Obsazené v tomto termínu ({unavailableMotos.length})</div>
                  {unavailableMotos.map(m => (
                    <div key={m.id} className="flex items-center gap-4 p-3 rounded-lg mb-2" style={{ background: '#fafafa', border: '1px solid #f3f4f6', opacity: 0.5 }}>
                      <div style={{ width: 72, height: 48, borderRadius: 8, background: '#f3f4f6', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22 }}>🏍️</div>
                      <div className="flex-1"><div className="text-sm font-bold" style={{ color: '#1a2e22' }}>{m.model}</div><div className="text-sm" style={{ color: '#1a2e22' }}>{m.spz || '—'} · Obsazená</div></div>
                    </div>
                  ))}
                </>
              )}
            </div>
          )}
          <div className={'flex justify-between mt-4' + (isMobile ? STEP2_BAR_TOUCH : '')}>
            <Button onClick={() => setStep(1)}>← Zpět</Button>
            <Button green onClick={() => { setErr(null); setStep(3) }} disabled={!selectedMoto || !!queryError || !!bookingsError}>Pokračovat →</Button>
          </div>
        </div>
      )}

      {!gearMode && step === 3 && <BookingStep3 selectedMoto={selectedMoto} startDate={startDate} endDate={endDate} days={days} totalPrice={totalPrice} firstDayPrice={selectedMoto ? firstDayPrice(selectedMoto.id) : 0} customers={customers} onBack={() => setStep(2)} onCreate={handleCreate} err={isMobile ? err : null} saving={saving} noPayment={noPayment} setNoPayment={setNoPayment} useSub={useSub} setUseSub={setUseSub} subOpts={subOpts} setSubOpts={setSubOpts} />}
      </>}
    </Modal>
  )
}
