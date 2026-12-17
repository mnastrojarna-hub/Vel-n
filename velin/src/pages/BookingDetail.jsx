import { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { debugAction } from '../lib/debugLog'
import { useDebugMode } from '../hooks/useDebugMode'
import { generateAdvanceInvoice, generatePaymentReceipt, generateFinalInvoice, renderAndStoreInvoicePdf } from '../lib/invoiceUtils'
import Button from '../components/ui/Button'
import StatusBadge, { getDisplayStatus } from '../components/ui/StatusBadge'
import ConfirmDialog from '../components/ui/ConfirmDialog'
import Modal from '../components/ui/Modal'
import BookingLiveMap from './booking/BookingLiveMap'
import BookingDocumentsTab from './booking/BookingDocumentsTab'
import BookingPaymentsTab from './booking/BookingPaymentsTab'
import BookingsCalendar from '../components/fleet/BookingsCalendar'
import BookingModifyModal from './booking/BookingModifyModal'
import DetailTab from './booking/DetailTab'
import ComplaintsTab from './booking/ComplaintsTab'
import { TABS, ACTIONS, CANCEL_REASONS, paymentStatusInfo } from './booking/bookingConstants'
import { sendBookingMessage, logAudit, cancelBookingFromVelin, edgeErrorDetail, paidForRefund } from './booking/bookingMessageHelpers'
import BookingCancelModal from './booking/BookingCancelModal'
import RefundConfirmModal from './booking/RefundConfirmModal'
import { cancelRefundedSoFarCzk, livePaidDocsCzk, manualRefundOpen, manualRefundSentLive } from './booking/manualRefundState'
import PaymentConfirmModal from './booking/PaymentConfirmModal'
import AppInstallBadge, { loadAppInstalls } from '../components/AppInstallBadge'
import BookingDamagePanel from './booking/BookingDamagePanel'
import { kioskReturnedAt } from './booking/kioskReturnHelpers'
import { BOOKING_BRANCH_EMBED } from '../lib/bookingBranch'
import { generateBookingDoc, bookingDocLang } from '../lib/docLanguage'
import { isGearBooking, GEAR_TITLE } from '../lib/bookingKind'
import GearModifyModal from './booking/GearModifyModal'
import { GearOnlyPill } from './booking/GearBookingParts'
// Vratka kryptoměnou (crypto_refunds) — místo „VRÁTIT NA ÚČET“ u krypto platby; bez SQL nic (K4 §4)
import CryptoRefundCard from './booking/CryptoRefundCard'
// Výpůjčka z předplatného: karta + úprava přes admin_subscription_change_booking (bez SQL nic)
import BookingSubscriptionCard from './subscriptions/BookingSubscriptionCard'
import SubBookingChangeModal from './subscriptions/SubBookingChangeModal'
import { SubscriptionTag } from './subscriptions/subscriptionBookings'
import { useBookingCryptoRefunds, cryptoRefundOfCreditNote, bankRemainderOfCreditNote } from './booking/useBookingCryptoRefunds'
import { refreshOpenRefunds } from './booking/refundBadgeStore'
import { SwapChainLine } from './booking/SwapChainInfo'
import { humanizeSubError } from './subscriptions/subscriptionErrors'
import { loadChainRefundCap, isChainReserved, CHAIN_RESERVED_TEXT } from './booking/swapRefundCap'
import { fmtCrypto } from './accounting/crypto/cryptoFormat'
import { gearActivationDocsOk, gearRestoreCheck, bookingDocsStatus, bookingTabs, GEAR_RESTORE_CONFIRM } from './booking/gearBookingActions'
import { staffErr } from '../lib/staffError'

export default function BookingDetail() {
  const debugMode = useDebugMode()
  const { id } = useParams()
  const navigate = useNavigate()
  const [booking, setBooking] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [tab, setTab] = useState('Detail')
  const [confirm, setConfirm] = useState(null)
  const [saving, setSaving] = useState(false)
  const [showCancelModal, setShowCancelModal] = useState(false)
  const [showRefundModal, setShowRefundModal] = useState(false)
  const [showPaymentModal, setShowPaymentModal] = useState(false)
  const [surchargeMode, setSurchargeMode] = useState(false)
  const [cancelReason, setCancelReason] = useState('')
  const [cancelReasonCustom, setCancelReasonCustom] = useState('')
  const [showModifyModal, setShowModifyModal] = useState(false)
  const [plainModify, setPlainModify] = useState(false)   // výpůjčka z předplatného: běžná úprava (místo / doprava / výbava)
  const [promoUsage, setPromoUsage] = useState([])
  const [voucherUsed, setVoucherUsed] = useState(null)
  const [hasCreditNote, setHasCreditNote] = useState(false)
  const [creditNotes, setCreditNotes] = useState([])
  // Navazující rezervace (prodloužení): rezervace, které navazují na tuto
  const [extendedBy, setExtendedBy] = useState([])
  // Indikátor „zákazník má nainstalovanou appku" (app_installations, aktivní do 30 dní)
  const [appInstall, setAppInstall] = useState(null)
  const cryptoRefunds = useBookingCryptoRefunds(id, creditNotes)

  useEffect(() => {
    const uid = booking?.user_id
    if (!uid) { setAppInstall(null); return }
    loadAppInstalls(supabase, [uid]).then(m => setAppInstall(m[uid] || null), () => setAppInstall(null))
  }, [booking?.user_id])

  // Refy pro realtime subscription — callback se vytvoří jen jednou (deps [id]),
  // takže potřebuje vždy aktuální stav (status/platba) i příznak probíhajícího uložení.
  const bookingRef = useRef(null)
  const savingRef = useRef(false)
  useEffect(() => { bookingRef.current = booking }, [booking])
  useEffect(() => { savingRef.current = saving }, [saving])

  useEffect(() => { loadBooking() }, [id])

  // Prodloužení: zjisti, jestli na tuto rezervaci navazuje jiná (extends_booking_id → tato).
  // Jen zobrazení — při chybě (např. sloupec ještě nenasazen) se badge prostě neukáže.
  useEffect(() => {
    if (!id) return
    supabase.from('bookings').select('id, start_date, end_date, status')
      .eq('extends_booking_id', id).neq('status', 'cancelled')
      .then(({ data }) => setExtendedBy(data || []), () => setExtendedBy([]))
  }, [id])

  // Realtime: tabulka `bookings` je v supabase_realtime publikaci, ale detail rezervace
  // se dosud načítal jen jednou při otevření. Když admin nechal kartu otevřenou,
  // potvrzení platby ze Stripe webhooku, storno z appky i auto-přechody z cronu se
  // nikdy nepropsaly — Velín ukazoval „zamrzlý" stav z okamžiku vytvoření.
  // Přihlásíme se na UPDATE/DELETE právě této rezervace a při změně stavu/platby
  // znovu načteme (loadBooking navíc spustí self-heal pending+paid → reserved/active).
  useEffect(() => {
    if (!id) return
    const channel = supabase.channel(`booking-detail-${id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'bookings', filter: `id=eq.${id}` }, (payload) => {
        // Nereagujeme na vlastní právě probíhající uložení (optimistický update už proběhl)
        // — jinak by reload přepsal rozdělané editace v detailu.
        if (savingRef.current) return
        const cur = bookingRef.current
        const n = payload.new || {}
        if (!cur) return
        if (n.status !== cur.status || n.payment_status !== cur.payment_status) loadBooking()
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'bookings', filter: `id=eq.${id}` }, () => {
        setBooking(null)
        setError('Rezervace byla mezitím smazána.')
      })
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [id])

  async function loadBooking() {
    setLoading(true)
    const result = await debugAction('booking.load', 'BookingDetail', () =>
      supabase.from('bookings')
        .select(`*, ${BOOKING_BRANCH_EMBED}, motorcycles!moto_id(id, model, spz, status, branch_id, tracking_unit, branches(name, type)), profiles(id, full_name, email, phone, city, language)`)
        .eq('id', id).single()
    , { booking_id: id })
    if (result?.error) setError(result.error.message)
    else {
      const d = result?.data
      if (d) {
        const normDate = v => v && v.length > 10 ? new Date(v).toLocaleDateString('sv-SE') : v
        if (d.start_date) d.start_date = normDate(d.start_date)
        if (d.end_date) d.end_date = normDate(d.end_date)
        if (d.original_start_date) d.original_start_date = normDate(d.original_start_date)
        if (d.original_end_date) d.original_end_date = normDate(d.original_end_date)
      }
      if (d && d.status === 'pending' && d.payment_status === 'paid') {
        const today = new Date().toISOString().slice(0, 10)
        const startLocal = d.start_date ? d.start_date.slice(0, 10) : ''
        // Výpůjčku výbavy Velín z prohlížeče NIKDY neaktivuje (aktivuje až předání: protokol / šatna) → jen reserved
        const newStatus = startLocal <= today && !isGearBooking(d) ? 'active' : 'reserved'
        const update = { status: newStatus }
        if (newStatus === 'active') update.picked_up_at = new Date().toISOString()
        else update.confirmed_at = new Date().toISOString()
        const { error: fixErr } = await supabase.from('bookings').update(update).eq('id', d.id)
        if (!fixErr) {
          d.status = newStatus
          if (newStatus === 'active') d.picked_up_at = update.picked_up_at
          else d.confirmed_at = update.confirmed_at
          Promise.allSettled([
            generateBookingDoc('rental_contract', d.id, bookingDocLang(d)),
            generateBookingDoc('vop', d.id, bookingDocLang(d)),
          ]).catch(() => {})
        }
      }
      if (d && (d.status === 'active' || d.status === 'reserved') && d.payment_status === 'paid') {
        const { data: genDocs } = await supabase.from('generated_documents').select('id').eq('booking_id', d.id).limit(1)
        if (!genDocs || genDocs.length === 0) {
          Promise.allSettled([
            generateBookingDoc('rental_contract', d.id, bookingDocLang(d)),
            generateBookingDoc('vop', d.id, bookingDocLang(d)),
          ]).catch(() => {})
        }
      }
      // Storno bez vratky: paid + cancelled by paymentStatusInfo odvodilo „Čeká na
      // vrácení". Když ale záznam storna nese vratku 0 (admin „Nevracet peníze",
      // příp. zákaznické storno <48 h), žádné vrácení se nechystá → refund_none.
      if (d && d.status === 'cancelled' && d.payment_status === 'paid') {
        try {
          const { data: cans } = await supabase.from('booking_cancellations')
            .select('refund_amount').eq('booking_id', d.id)
            .order('created_at', { ascending: false }).limit(1)
          if (cans && cans.length) d.refund_none = Number(cans[0].refund_amount || 0) === 0
        } catch { /* bez záznamu ponech odvozené chování */ }
      }
      setBooking(d)
    }
    setLoading(false)
    supabase.from('promo_code_usage').select('*, promo_codes(code, type, value)').eq('booking_id', id)
      .then(({ data }) => { if (data) setPromoUsage(data) }).catch(() => {})
    supabase.from('vouchers').select('code, amount, currency, status').eq('booking_id', id).limit(1)
      .then(({ data }) => { if (data && data.length) setVoucherUsed(data[0]) }).catch(() => {})
    // Plné řádky dobropisů (ne jen bool): manuální vratka (stripe_refund_id NULL)
    // = „Vrátit X Kč na účet zákazníka" — banner + akce „Vratka odeslána".
    supabase.from('invoices').select('id, number, total, stripe_refund_id, notes, issue_date, pdf_path')
      .eq('booking_id', id).eq('type', 'credit_note').neq('status', 'cancelled')
      .order('created_at', { ascending: false })
      .then(({ data }) => { setCreditNotes(data || []); setHasCreditNote(!!(data && data.length)) }).catch(() => {})
  }

  async function changeStatus(newStatus) {
    setSaving(true)

    // Kontrola dokladů před aktivací — výpůjčka výbavy: jen doklad totožnosti + 18+ (bez ŘP)
    if (newStatus === 'active' && booking?.user_id && isGearBooking(booking)) {
      if (!(await gearActivationDocsOk(booking.id)) && !window.confirm('POZOR: Zákazník nemá doklad totožnosti (OP líc + rub nebo pas) nebo mu není 18 let! Opravdu chcete výpůjčku aktivovat?')) {
        setSaving(false); return
      }
    } else if (newStatus === 'active' && booking?.user_id) {
      const { data: prof } = await supabase.from('profiles')
        .select('license_group, docs_verified_at, docs_verification_status')
        .eq('id', booking.user_id).single()
      const docsOk = prof?.license_group?.length > 0 && (prof?.docs_verified_at || prof?.docs_verification_status === 'verified')
      if (!docsOk) {
        if (!window.confirm('POZOR: Zákazník nemá ověřené doklady! Opravdu chcete aktivovat rezervaci bez dokladů?')) {
          setSaving(false); return
        }
      }
    }

    const now = new Date().toISOString()
    const update = { status: newStatus }
    if (newStatus === 'reserved') update.confirmed_at = now
    if (newStatus === 'active') update.picked_up_at = now
    // Samoobsluha: motorka už stojí v kóji (vráceno na kiosku, automatika nedokončila) → reálný čas
    // zavření kóje podle hodin jednotky (booking_kiosk_returns parked/skipped) místo „teď“ (2026-10-06)
    if (newStatus === 'completed') update.returned_at = (await kioskReturnedAt(id)) || now

    const result = await debugAction(`booking.status.${newStatus}`, 'BookingDetail', () =>
      supabase.from('bookings').update(update).eq('id', id)
    , { booking_id: id, newStatus })
    if (result?.error) { setError(result.error.message); setSaving(false); return }
    await logAudit(`booking_${newStatus}`, { booking_id: id })

    const emailBody = {
      booking_id: id, customer_email: booking.profiles?.email, customer_name: booking.profiles?.full_name,
      motorcycle: booking.motorcycles?.model, start_date: booking.start_date, end_date: booking.end_date, total_price: booking.total_price,
    }
    const invoiceErrors = []
    try {
      if (newStatus === 'reserved') {
        try { await generateAdvanceInvoice(id, 'booking') } catch (e) { invoiceErrors.push(`ZF: ${e.message}`) }
        try { await generatePaymentReceipt(id, 'booking') } catch (e) { invoiceErrors.push(`DP: ${e.message}`) }
        Promise.allSettled([
          generateBookingDoc('rental_contract', id, bookingDocLang(booking)),
          generateBookingDoc('vop', id, bookingDocLang(booking)),
          supabase.functions.invoke('send-booking-email', { body: { ...emailBody, type: 'booking_reserved' } }),
        ]).catch(() => {})
      } else if (newStatus === 'active') {
        try {
          const { data: existingInv } = await supabase.from('invoices').select('type').eq('booking_id', id)
            .in('type', ['advance', 'proforma', 'payment_receipt']).neq('status', 'cancelled')
          if (!(existingInv || []).some(i => i.type === 'advance' || i.type === 'proforma')) {
            try { await generateAdvanceInvoice(id, 'booking') } catch (e) { invoiceErrors.push(`ZF: ${e.message}`) }
          }
          if (!(existingInv || []).some(i => i.type === 'payment_receipt')) {
            try { await generatePaymentReceipt(id, 'booking') } catch (e) { invoiceErrors.push(`DP: ${e.message}`) }
          }
        } catch (e) { console.error('[Invoice] check existing:', e.message) }
        // Výpůjčka výbavy: tištěný předávací protokol je motorkový (Motocykl/VIN/km) → nevzniká;
        // výbava se předává elektronickým protokolem (velikosti + podpis), smlouvu vybere edge podle druhu.
        Promise.allSettled([
          generateBookingDoc('rental_contract', id, bookingDocLang(booking)),
          generateBookingDoc('vop', id, bookingDocLang(booking)),
          ...(isGearBooking(booking) ? [] : [generateBookingDoc('handover_protocol', id, bookingDocLang(booking))]),
        ]).catch(() => {})
      } else if (newStatus === 'completed') {
        try {
          const { data: existingInv } = await supabase.from('invoices').select('type').eq('booking_id', id)
            .in('type', ['advance', 'proforma', 'payment_receipt']).neq('status', 'cancelled')
          if (!(existingInv || []).some(i => i.type === 'advance' || i.type === 'proforma')) {
            try { await generateAdvanceInvoice(id, 'booking') } catch (e) { invoiceErrors.push(`ZF: ${e.message}`) }
          }
          if (!(existingInv || []).some(i => i.type === 'payment_receipt')) {
            try { await generatePaymentReceipt(id, 'booking') } catch (e) { invoiceErrors.push(`DP: ${e.message}`) }
          }
        } catch (e) { console.error('[Invoice] check existing (completed):', e.message) }
        try { await generateFinalInvoice(id) } catch (e) { invoiceErrors.push(`KF: ${e.message}`) }
        supabase.functions.invoke('send-booking-email', { body: { ...emailBody, type: 'booking_completed' } }).catch(() => {})
      }
    } catch (e) { console.error('[Auto-triggers]', e.message) }

    if (invoiceErrors.length > 0) setError(`Stav změněn, ale generování faktur selhalo: ${invoiceErrors.join('; ')}`)
    await sendBookingMessage(newStatus, booking)
    setBooking(b => ({ ...b, ...update }))
    setConfirm(null); setSaving(false)
  }

  // refund = { amount } ze storno modalu (výše vratky v Kč zvolená adminem;
  // undefined u nezaplacené rezervace).
  async function handleCancel(refund) {
    setSaving(true)
    const reasonObj = CANCEL_REASONS.find(r => r.value === cancelReason)
    const reason = cancelReason === 'admin' ? cancelReasonCustom : (reasonObj?.label || cancelReason)
    if (!reason) { setError('Vyplňte důvod zrušení'); setSaving(false); return }

    const result = await debugAction('booking.cancel', 'BookingDetail',
      () => cancelBookingFromVelin(booking, reason, cancelReason, { refundAmount: refund?.amount }),
      { booking_id: id, reason, source: cancelReason, refund_amount: refund?.amount })
    if (result?.error) { setError(result.error); setSaving(false); return }
    setBooking(b => ({ ...b, ...(result.updatePayload || {}) }))
    setShowCancelModal(false); setCancelReason(''); setCancelReasonCustom('')
    // Reload z DB: u rezervace bez Stripe platby (QR/převod/hotově) vystavil
    // process-refund právě MANUÁLNÍ dobropis — bez znovunačtení creditNotes by se
    // banner „VRÁTIT NA ÚČET" a tlačítko „Vratka odeslána" ukázaly až po ručním
    // refreshi stránky.
    await loadBooking()
    setSaving(false)
  }

  async function handleSave() {
    setSaving(true); setError(null)
    const { start_date, end_date, total_price, extras, notes, moto_id, user_id } = booking
    const saveData = { start_date, end_date, total_price, extras, notes, moto_id, user_id }
    const { data: dbBooking } = await supabase.from('bookings')
      .select('start_date, end_date, total_price, pickup_method, pickup_address, return_method, return_address, original_start_date, original_end_date, modification_history, motorcycles!moto_id(model)').eq('id', id).single()
    if (dbBooking) {
      const toLD = d => d ? new Date(d).toLocaleDateString('sv-SE') : ''
      const dateChanged = toLD(dbBooking.start_date) !== toLD(start_date) || toLD(dbBooking.end_date) !== toLD(end_date)
      if (dateChanged) {
        if (!dbBooking.original_start_date) { saveData.original_start_date = toLD(dbBooking.start_date); saveData.original_end_date = toLD(dbBooking.end_date) }
        const history = Array.isArray(dbBooking.modification_history) ? [...dbBooking.modification_history] : []
        history.push({ at: new Date().toISOString(), from_start: toLD(dbBooking.start_date), from_end: toLD(dbBooking.end_date), to_start: toLD(start_date), to_end: toLD(end_date), source: 'admin' })
        saveData.modification_history = history
      }
    }
    const saveResult = await debugAction('booking.save', 'BookingDetail', () => supabase.from('bookings').update(saveData).eq('id', id), saveData)
    if (saveResult?.error) { setError(saveResult.error.message); setSaving(false); return }
    await logAudit('booking_updated', { booking_id: id })
    // booking_modified email se posílá automaticky DB triggerem trg_booking_modified_email
    // (po UPDATE bookings) — netřeba volat send-booking-email z Velinu. Trigger detekuje
    // změnu polí (moto, datumy, cena, místo, čas) a pošle mail s diff tabulkou + autoGenerateAttachments
    // fetchne již existující DP úpravy / dobropis.
    setSaving(false)
  }

  const set = (k, v) => setBooking(b => ({ ...b, [k]: v }))
  function handleAction(action) {
    if (action.status === 'cancelled') { setShowCancelModal(true); return }
    // „Potvrdit vrácení" u zrušené rezervace → modal s volbou výše vratky.
    if (action.cancelledRefund) { setShowRefundModal(true); return }
    // „Potvrdit doplatek" (úprava zaplacené rezervace): potvrzuje se JEN nezaplacená
    // část (doplatek) — původní platba zůstává. RPC confirm_booking_surcharge pak
    // odešle odložený booking_modified mail. Rozlišeno od potvrzení celé rezervace.
    if (action.surcharge) { setSurchargeMode(true); setShowPaymentModal(true); return }
    // „Potvrdit platbu" u nezaplacené Nadcházející/Aktivní rezervace (např. obnovená
    // zrušená rezervace → reserved+unpaid) → stejný ruční platební modal jako u pending.
    if (action.confirmPayment) { setSurchargeMode(false); setShowPaymentModal(true); return }
    // Potvrzení NEZAPLACENÉ rezervace → ruční potvrzení platby (parita se Stripe):
    // vyber způsob platby (QR/převod/hotově…), VS, datum, č. transakce → confirm_payment.
    if (booking.payment_status !== 'paid' && booking.status === 'pending') { setSurchargeMode(false); setShowPaymentModal(true); return }
    setConfirm(action)
  }

  // Obnovení ZRUŠENÉ rezervace → Čeká na platbu (pending) + Nezaplaceno. Podmínky:
  // termín nesmí být v minulosti (dnešek a budoucnost OK) a motorku mezitím nesmí
  // nikdo zabookovat na daný termín ani jeho část. Kolizi kontrolujeme tady ZÁMĚRNĚ —
  // DB trigger check_booking_overlap se spouští jen při UPDATE start_date/end_date/moto_id,
  // samotnou změnu statusu cancelled→reserved nehlídá. (Vozík check_trailer_overlap
  // a per-user check_user_booking_overlap na status reagují — jejich chybu zobrazíme.)
  // Záměrně BEZ mailů a generování dokladů — rezervace je nezaplacená, ZF/DP/smlouva
  // vzniknou standardní cestou až při potvrzení platby. `restored_at` je marker pro
  // cron auto_cancel_expired_pending() (a abandoned mail): obnovenou pending+unpaid
  // rezervaci NIKDY neruší automaticky — created_at je hodiny starý, bez markeru by
  // ji cron do 2 minut zase zrušil. Obnovenou rezervaci řeší admin ručně.
  async function handleRestore() {
    setSaving(true); setError(null)
    try {
      const today = new Date().toLocaleDateString('sv-SE')
      const startLocal = (booking.start_date || '').slice(0, 10)
      const endLocal = (booking.end_date || '').slice(0, 10) || startLocal
      if (!startLocal || startLocal < today) {
        setError('Rezervaci nelze obnovit — termín zapůjčení je v minulosti.')
        setConfirm(null); setSaving(false); return
      }
      // Výpůjčka z předplatného (P11a 2.10): obnovení obchází pravidla tarifu → jen vědomě s důvodem (audit)
      let subOverrideNote = null
      if (booking.subscription_id) {
        subOverrideNote = window.prompt('Výpůjčka z předplatného — obnovení ve Velínu NEkontroluje pravidla tarifu (pauza, počet, platnost). Zákazník si ji může obnovit sám (s kontrolou), nebo vytvořte novou. Pro vědomé přebití napište důvod:')
        if (!subOverrideNote || !subOverrideNote.trim()) { setConfirm(null); setSaving(false); return }
      }
      // Výpůjčka výbavy nemá motorku (moto_id NULL → dotaz níže by spadl na 22P02): místo kolize
      // motorky se ověří otevření pobočky (chyba) a volná výbava na skladu (varování, obsluha rozhodne).
      if (isGearBooking(booking)) {
        const chk = await gearRestoreCheck(booking, startLocal, endLocal)
        if (chk.error || (chk.warning && !window.confirm(`${chk.warning}\n\nPřesto obnovit?`))) {
          if (chk.error) setError(chk.error)
          setConfirm(null); setSaving(false); return
        }
      }
      // Živá rezervace (pending/reserved/active) stejné motorky překrývající se byť jen
      // jedním dnem — včetně případu, kdy je kus u jiné rezervace přiřazen jako vozík
      // (trailer_moto_id). Sdílený den = kolize (shodně s check_booking_overlap).
      const endNext = new Date(endLocal); endNext.setDate(endNext.getDate() + 1)
      const endExclusive = endNext.toLocaleDateString('sv-SE')
      const { data: conflicts, error: confErr } = isGearBooking(booking) ? { data: [], error: null } : await supabase.from('bookings')
        .select('id, start_date, end_date, status')
        .neq('id', id)
        .in('status', ['pending', 'reserved', 'active'])
        .or(`moto_id.eq.${booking.moto_id},trailer_moto_id.eq.${booking.moto_id}`)
        .lt('start_date', endExclusive)
        .gte('end_date', startLocal)
        .limit(1)
      if (confErr) { setError(confErr.message); setConfirm(null); setSaving(false); return }
      if (conflicts && conflicts.length > 0) {
        const c = conflicts[0]
        const fmt = d => d ? new Date(d).toLocaleDateString('cs-CZ') : '—'
        setError(`Rezervaci nelze obnovit — motorka je mezitím zabookovaná ${fmt(c.start_date)} – ${fmt(c.end_date)} (rezervace #${c.id.slice(-8).toUpperCase()}).`)
        setConfirm(null); setSaving(false); return
      }

      const update = {
        status: 'pending',
        payment_status: 'unpaid',
        restored_at: new Date().toISOString(),
        cancelled_at: null,
        cancelled_by: null,
        cancelled_by_source: null,
        cancellation_reason: null,
        cancellation_notified: false,
      }
      const res = await debugAction('booking.restore', 'BookingDetail', () =>
        supabase.from('bookings').update(update).eq('id', id)
      , { booking_id: id })
      if (res?.error) { setError(res.error.message); setConfirm(null); setSaving(false); return }
      await logAudit('booking_restored', { booking_id: id, restored_to: 'pending/unpaid', ...(subOverrideNote ? { subscription_override: subOverrideNote.trim() } : {}) })
      setConfirm(null)
      await loadBooking()
    } catch (e) { setError(e.message) }
    setSaving(false)
  }

  // Manuální vratka odeslána — rezervace bez Stripe platby má po úpravě/stornu
  // vystavený dobropis (stripe_refund_id NULL) a payment_status='refund_pending';
  // po ručním odeslání peněz na účet zákazníka admin potvrdí a stav přejde na
  // 'refunded'. Auditní stopa s částkou a číslem dobropisu.
  async function confirmManualRefundSent() {
    setSaving(true); setError(null)
    try {
      const cn = creditNotes.find(c => !c.stripe_refund_id)
      // část dobropisu vracená kryptoměnou se převodem neposílá (bez krypto vratek = celý dobropis jako dosud)
      const amount = cn ? bankRemainderOfCreditNote(cn, cryptoRefunds.rows) : null
      // Částečná vratka (živé dobropisy — karta i převod — < celková cena) → 'partial_refund', plná → 'refunded' (i4).
      // i5r2: živá rezervace vždy 'partial_refund'; zrušená porovnává se zaplacenými doklady (DP), bez nich s cenou.
      // i6r1 (W3): dobropisy, DP i stav znovu z DB a zápis jen nad přečteným stavem (ne seznam z načtení stránky).
      const res = await debugAction('booking.manual_refund_sent', 'BookingDetail', async () => {
        try { return { data: await manualRefundSentLive(supabase, { ...booking, id }), error: null } }
        catch (e) { return { data: null, error: { message: e.message } } }
      }, { booking_id: id, amount })
      if (res?.error) { setError(res.error.message); setSaving(false); await loadBooking(); return }
      await logAudit('booking_manual_refund_sent', { booking_id: id, amount, credit_note: cn?.number || null })
      setConfirm(null)
      await loadBooking()
    } catch (e) { setError(e.message) }
    setSaving(false)
  }

  // „Potvrdit vrácení" u ZRUŠENÉ rezervace (Čeká na vrácení / Částečně vráceno):
  // zvolená částka = CELKOVÁ vratka storna (P2), provede vratku ROZDÍLU (Stripe reálně vrátí; u QR/převodu/hotově
  // vystaví dobropis a peníze posílá admin převodem), aktualizuje záznam storna,
  // označí stav platby a pošle storno mail ze šablony s přiloženým dobropisem.
  async function confirmCancelledRefund(refund) {
    setSaving(true); setError(null)
    try {
      const total = Math.max(0, Math.round(Number(booking.total_price) || 0))
      // P2 (majitel 2026-11-08): zadaná částka = CELKOVÁ vratka k tomuto stornu, nikdy víc, než zákazník zaplatil
      // (živé doklady o platbě; bez nich cena rezervace). Pošle se jen rozdíl proti už vrácenému k tomuto stornu
      // (dobropisy storna) — zaplaceno 3 000, zadáno 2 000, už odešlo 1 000 → odejde 1 000. Server navíc vrací
      // nejvýš dosud nevrácenou část platby.
      const paidDocs = await livePaidDocsCzk(supabase, id)
      let cap = paidDocs != null && paidDocs > 0 ? Math.round(paidDocs) : total
      const done = await cancelRefundedSoFarCzk(supabase, id)
      if (done == null) { setError('Dosavadní vratky k tomuto stornu se nepodařilo načíst — zkuste to znovu.'); setSaving(false); return }
      // Výměna motorky: platby celého pronájmu jsou na této části — strop jako server (process-refund/chain.ts):
      // nejvýš to, co nedrží navazující části. Mimo řetěz null = beze změny.
      const chainCap = await loadChainRefundCap(id)
      if (chainCap?.limited) cap = Math.min(cap, done + chainCap.remaining)
      const target = Math.min(cap, Math.max(0, Math.round(Number(refund?.amount) || 0)))
      let chainNote = null
      // Už vrácené vzít zpět nejde: záznam storna nese skutečný součet vratek storna.
      let amt = Math.max(target, done)
      const delta = target - done

      // 1) Vratka/dobropis přes process-refund (idempotentní) — jen ROZDÍL. Opakované potvrzení téže
      //    celkové částky (rozdíl 0) nic znovu nevrací ani nevystaví další dobropis.
      if (delta > 0) {
        // u výměny motorky vždy s částkou — „celý zůstatek“ by na serveru mohl být víc, než obsluha v dialogu viděla
        const full = target >= cap && done === 0 && !chainCap?.limited
        // cancel_total: server pozná duplicitu podle součtu vratek storna (ne podle stejné částky) a rozdíl
        // ořízne, aby celkem nepřekročil zadanou částku.
        const res = await debugAction('booking.refund_confirm.process', 'BookingDetail', () =>
          supabase.functions.invoke('process-refund', {
            body: { booking_id: id, reason: 'cancellation', ...(full ? {} : { amount: delta, cancel_total: target }) },
          })
        , { booking_id: id, amount: delta, target })
        if (res?.error) {
          const detail = await edgeErrorDetail(res.error)
          setError(isChainReserved(detail) ? CHAIN_RESERVED_TEXT : 'Vratka selhala: ' + detail); setSaving(false); return
        }
        if (res?.data && res.data.success === false) {
          setError(res.data.code === 'chain_reserved' ? CHAIN_RESERVED_TEXT : 'Vratka selhala: ' + staffErr(res.data)); setSaving(false); return
        }
        // Skutečně vrácený součet k tomuto stornu ze Stripe (cancel_refunded_total) má přednost.
        const sum = Math.round(Number(res?.data?.cancel_refunded_total))
        if (Number.isFinite(sum) && sum > 0) amt = Math.min(cap, sum)
        // Výměna motorky: server vratku zkrátil (část plateb kryje navazující část) → záznam storna, mail i hláška
        // nesou skutečně vrácenou částku, ne zadanou.
        const got = Math.round(Number(res?.data?.amount_refunded ?? res?.data?.amount))
        if (chainCap && Number.isFinite(got) && got >= 0 && got < delta) {
          if (!(Number.isFinite(sum) && sum > 0)) amt = done + got
          chainNote = `Vratka byla zkrácena: místo ${delta.toLocaleString('cs-CZ')} Kč se vrací ${got.toLocaleString('cs-CZ')} Kč — po výměně motorky kryje zbytek plateb navazující část pronájmu. Má-li zákazník dostat víc, stornujte nebo upravte i navazující část.`
        }
      }
      const pct = total > 0 ? Math.round(amt / total * 100) : 0

      // 2) Záznam storna nese skutečně potvrzenou výši vratky (badge „bez vratky"
      //    z něj čte refund_amount = 0).
      try {
        const { data: lastCan } = await supabase.from('booking_cancellations')
          .select('id').eq('booking_id', id).order('created_at', { ascending: false }).limit(1)
        if (lastCan?.length) {
          await supabase.from('booking_cancellations').update({ refund_amount: amt, refund_percent: pct }).eq('id', lastCan[0].id)
        } else {
          const { data: { user } } = await supabase.auth.getUser()
          await supabase.from('booking_cancellations').insert({ booking_id: id, cancelled_by: user?.id || null, reason: booking.cancellation_reason || 'Storno (Velín)', refund_amount: amt, refund_percent: pct })
        }
      } catch { /* auditní záznam — neblokuje potvrzení */ }

      // 3) Stav platby: u MANUÁLNÍ vratky (bez Stripe refundu) označí potvrzení
      //    rovnou finální stav (admin peníze posílá/poslal převodem); u Stripe
      //    nastavil stav process-refund/webhook — nepřepisovat.
      let manual = false
      try {
        const { data: fresh } = await supabase.from('bookings').select('payment_status, stripe_refund_id').eq('id', id).single()
        if (fresh && !fresh.stripe_refund_id) {
          manual = amt > 0
          const newStatus = amt <= 0 ? 'paid' : (amt >= total ? 'refunded' : 'partial_refund')
          if (fresh.payment_status !== newStatus) await supabase.from('bookings').update({ payment_status: newStatus }).eq('id', id)
        }
      } catch { /* ponech stávající stav */ }

      // 4) Storno mail ze šablony + dobropis v příloze. skip_refund: vratka je
      //    vyřízená v kroku 1, mail už žádnou nespouští (recovery attach smyčka
      //    v edge fn dobropis jen dohledá/dorendruje); force: storno mail mohl
      //    odejít už při zrušení — tenhle jde vědomě znovu s dobropisem.
      const mailRes = await debugAction('booking.refund_confirm.email', 'BookingDetail', () =>
        supabase.functions.invoke('send-cancellation-email', {
          body: {
            booking_id: id,
            customer_email: booking.profiles?.email || booking.customer_email,
            customer_name: booking.profiles?.full_name || booking.customer_name,
            motorcycle: booking.motorcycles?.model,
            start_date: booking.start_date, end_date: booking.end_date,
            cancellation_reason: booking.cancellation_reason || 'Storno rezervace',
            cancelled_by_source: booking.cancelled_by_source || 'velin',
            source: booking.booking_source || 'app',
            refund_amount: amt, refund_percent: pct,
            skip_refund: true, force: true, ...(manual ? { manual_refund: true } : {}),
          },
        })
      , { booking_id: id, amount: amt, percent: pct })
      if (mailRes?.error) setError((chainNote ? chainNote + ' ' : '') + 'Vratka zpracována, ale odeslání emailu selhalo: ' + await edgeErrorDetail(mailRes.error))
      else { await supabase.from('bookings').update({ cancellation_notified: true }).eq('id', id); if (chainNote) setError(chainNote) }

      await logAudit('booking_refund_confirmed', { booking_id: id, amount: amt, percent: pct })
      setShowRefundModal(false)
      await loadBooking()
    } catch (e) { setError(e.message) }
    setSaving(false)
  }

  // Potvrzení DOPLATKU za úpravu rezervace — nezaplacená část se označí jako
  // uhrazená a RPC odešle odložený booking_modified mail (+ in-app zprávu).
  async function confirmSurchargePayment(payment) {
    setSaving(true); setError(null)
    try {
      const res = await debugAction('booking.confirm_surcharge', 'BookingDetail', () =>
        supabase.rpc('confirm_booking_surcharge', {
          p_booking_id: id, p_method: payment.method, p_vs: payment.vs,
          p_paid_date: payment.paid_date, p_transaction_ref: payment.transaction_ref,
        })
      , { booking_id: id, method: payment.method })
      if (res?.error) { setError(res.error.message); setSaving(false); return }
      if (res?.data && res.data.success === false) { setError(staffErr(res.data, 'Potvrzení doplatku selhalo')); setSaving(false); return }
      await logAudit('booking_surcharge_confirmed', {
        booking_id: id, amount: res?.data?.amount, method: payment.method,
        vs: payment.vs, paid_date: payment.paid_date, transaction_ref: payment.transaction_ref,
      })
      setShowPaymentModal(false); setSurchargeMode(false)
      await loadBooking()
    } catch (e) { setError(e.message) }
    setSaving(false)
  }

  // Ruční potvrzení platby — projde STEJNÉ flow jako Stripe webhook (confirm_payment RPC
  // + booking_reserved mail). Navíc zapíše ručně zadané platební údaje do rezervace a do
  // ZF/DP. ZF+DP vygenerujeme a uložíme jejich PDF, aby je send-booking-email znovupoužil
  // jako přílohu (místo regenerace bez ručních údajů).
  async function confirmManualPayment(payment) {
    setSaving(true); setError(null)
    try {
      // 1) Reference transakce na rezervaci (payment_method nastaví confirm_payment).
      if (payment.transaction_ref) {
        try { await supabase.from('bookings').update({ payment_reference: payment.transaction_ref }).eq('id', id) } catch { /* nepovinné */ }
      }

      // 2) confirm_payment — payment_status='paid', přechod stavu + timestamps + DB triggery
      //    (přístupové kódy, účetní záznam). Stejné RPC jako Stripe webhook.
      const cp = await debugAction('booking.confirm_payment_manual', 'BookingDetail', () =>
        supabase.rpc('confirm_payment', { p_booking_id: id, p_method: payment.method })
      , { booking_id: id, method: payment.method })
      if (cp?.error) { setError(cp.error.message); setSaving(false); return }
      if (cp?.data && cp.data.success === false) { setError(staffErr(cp.data, 'Potvrzení platby selhalo')); setSaving(false); return }

      // 3) Cílový stav (stejná logika jako confirm_payment): dnes a dříve → active, jinak reserved.
      const today = new Date().toISOString().slice(0, 10)
      const startLocal = booking.start_date ? booking.start_date.slice(0, 10) : today
      // výbava se platbou neaktivuje (až předáním) → zpráva „potvrzeno“, ne „vydáno“
      const newStatus = startLocal <= today && !isGearBooking(booking) ? 'active' : 'reserved'

      // 4) Doklady ZF + DP s ručními platebními údaji (dedup proti existujícím).
      //    Pokud admin vybral existující ZF, DP se na ni naváže; jinak vznikne nová ZF
      //    a DP se naváže na ni (spárování platby a dokladů).
      const invoiceErrors = []
      let advanceId = payment.advance_invoice_id || null
      let advanceNumber = payment.advance_number || null
      try {
        const { data: existingInv } = await supabase.from('invoices').select('id, type')
          .eq('booking_id', id).in('type', ['advance', 'proforma', 'payment_receipt']).neq('status', 'cancelled')
        if (!(existingInv || []).some(i => i.type === 'advance' || i.type === 'proforma')) {
          try {
            const zf = await generateAdvanceInvoice(id, 'booking', payment)
            await renderAndStoreInvoicePdf(zf.id)
            advanceId = zf.id; advanceNumber = zf.number
          } catch (e) { invoiceErrors.push(`ZF: ${e.message}`) }
        }
        if (!(existingInv || []).some(i => i.type === 'payment_receipt')) {
          try {
            // DP nese stejné VS jako ZF a naváže se na ni (original_invoice_id + poznámka).
            const dpPayment = { ...payment, vs: payment.vs || advanceNumber, advance_invoice_id: advanceId, advance_number: advanceNumber }
            const dp = await generatePaymentReceipt(id, 'booking', dpPayment)
            await renderAndStoreInvoicePdf(dp.id)
          } catch (e) { invoiceErrors.push(`DP: ${e.message}`) }
        }
      } catch (e) { console.error('[manualPay] invoices:', e.message) }

      // 5) Potvrzovací e-mail. NOVÝ FLOW (WEB, platba PŘED doklady): pokud zákazník ještě
      //    nedokončil krok dokladů (čísla) a doklady nejsou ověřené, pošli JEN potvrzení
      //    platby `invoice_payment_receipt` (ZF+DP). Kompletní `web_booking_reserved`
      //    (smlouva+VOP+kódy) dorazí po dokladech přes reserved cron. Doklady OK (přihlášený
      //    s ověřenými doklady / dokončený krok) → booking_reserved rovnou. APP beze změny.
      let mailType = 'booking_reserved'
      if ((booking.booking_source || 'app') === 'web') {
        // REAL-TIME stav dokladů: NEČTI ze zastaralého `booking` z mountu — QR/převod se
        // potvrzuje ručně klidně hodinu po platbě a zákazník mohl doklady mezitím dokončit.
        // Nejdřív čerstvě přečti `docs_completed_at` (vyplněná čísla = povinná část smlouvy),
        // teprve když chybí, ověř scan přes check_booking_docs_status.
        let docsOk = false
        try {
          const { data: fresh } = await supabase.from('bookings').select('docs_completed_at').eq('id', id).maybeSingle()
          docsOk = !!fresh?.docs_completed_at
        } catch { /* ignore → padne na docs-check níže */ }
        if (!docsOk) {
          try {
            // výpůjčka výbavy: kontrola PODLE REZERVACE (jen doklad totožnosti + 18+), motorka beze změny
            const { data: ds } = await bookingDocsStatus(booking)
            docsOk = (ds == null)
          } catch { /* ponech false → invoice_payment_receipt */ }
        }
        // docsOk → zákazník má vše splněné (čísla vyplněná NEBO scan ověřený) → kompletní
        // web_booking_reserved (smlouva+VOP+kódy; kódy se vykreslí, jsou-li uvolněné).
        // Jinak invoice_payment_receipt (ZF+DP + výzva doplnit údaje). Reserved cron
        // dohlídne pozdější doplnění dokladů; message_log dedup zabrání duplicitě.
        mailType = docsOk ? 'booking_reserved' : 'invoice_payment_receipt'
      }
      supabase.functions.invoke('send-booking-email', { body: {
        type: mailType, booking_id: id,
        customer_email: booking.profiles?.email, customer_name: booking.profiles?.full_name,
        motorcycle: booking.motorcycles?.model, start_date: booking.start_date, end_date: booking.end_date,
        total_price: booking.total_price, source: booking.booking_source || 'app',
      } }).catch(() => {})

      await logAudit('booking_payment_confirmed_manual', {
        booking_id: id, method: payment.method, vs: payment.vs,
        paid_date: payment.paid_date, transaction_ref: payment.transaction_ref,
      })
      await sendBookingMessage(newStatus, booking)

      if (invoiceErrors.length > 0) setError(`Platba potvrzena, ale generování dokladů selhalo: ${invoiceErrors.join('; ')}`)
      setShowPaymentModal(false)
      await loadBooking()
    } catch (e) {
      setError(e.message)
    }
    setSaving(false)
  }

  if (loading && !booking) return <div className="flex justify-center py-16"><div className="animate-spin rounded-full h-8 w-8 border-t-2 border-brand-gd" /></div>
  if (!booking) return <div className="p-4" style={{ color: '#1a2e22' }}>{error || 'Rezervace nenalezena'}</div>

  const actionsRaw = (booking.status === 'completed' && booking.sos_replacement && !booking.ended_by_sos)
    ? ACTIONS.completed_sos_replacement || [] : ACTIONS[booking.status] || []
  // „Obnovit" u zrušené rezervace jen když termín zapůjčení není v minulosti
  // (dnešek a budoucnost OK) — jinak nemá obnovení smysl a tlačítko se skryje.
  const todayLocal = new Date().toLocaleDateString('sv-SE')
  const actions = actionsRaw
    .filter(a => !a.restore || (booking.start_date || '').slice(0, 10) >= todayLocal)
    // „Přijmout zpět" u Nadcházející rezervace jen když termín už začal (viz ACTIONS)
    .filter(a => !a.started || (booking.start_date || '').slice(0, 10) <= todayLocal)
  // Nezaplacený doplatek za úpravu (zaplacená rezervace) → samostatná akce.
  const surchargeDue = Number(booking.mod_surcharge_due) || 0
  const actionsWithSurcharge = (surchargeDue > 0 && ['reserved', 'active'].includes(booking.status))
    ? [{ label: `Potvrdit doplatek (${surchargeDue.toLocaleString('cs-CZ')} Kč)`, status: 'confirm_surcharge', green: true, surcharge: true }, ...actions]
    : actions
  // „Potvrdit platbu" u NEZAPLACENÉ Nadcházející/Aktivní rezervace — typicky zrušená
  // rezervace obnovená tlačítkem Obnovit (reserved+unpaid), kterou zákazník mezitím
  // zaplatil převodem. U status='pending' modal otevírá už akce „Potvrdit" (handleAction);
  // pro reserved/active dosud žádná cesta k potvrzení platby neexistovala. confirm_payment
  // RPC status mimo pending/cancelled nemění — rezervace zůstane reserved/active, jen paid.
  const actionsWithPayment = (booking.payment_status === 'unpaid' && ['reserved', 'active'].includes(booking.status))
    ? [{ label: 'Potvrdit platbu', status: 'confirm_payment', green: true, confirmPayment: true }, ...actionsWithSurcharge]
    : actionsWithSurcharge
  // Manuální vratka (bez Stripe platby): refund_pending bez stripe_refund_id +
  // dobropis bez Stripe refund id = peníze se vrací PŘEVODEM NA ÚČET zákazníka.
  // i4: i vedle vratky kartou (doplatek převodem u kartové rezervace) — manualRefundState.js
  const manualRefundCn = manualRefundOpen(booking, creditNotes)
  const manualRefundDue = manualRefundCn ? Math.abs(Number(manualRefundCn.total) || 0) : 0
  // Dobropis vyřizovaný krypto vratkou: místo „VRÁTIT NA ÚČET“ / „Vratka odeslána“ (převod) karta Vratka kryptoměnou.
  const cryptoCnRefund = cryptoRefundOfCreditNote(manualRefundCn, cryptoRefunds.rows)
  // Kryptem jde vrátit jen to, co kryptem přišlo — zbytek dobropisu (nad krypto vratky) se dál vrací převodem na účet.
  const bankRefundDue = cryptoCnRefund ? bankRemainderOfCreditNote(manualRefundCn, cryptoRefunds.rows) : manualRefundDue
  const openCryptoRefunds = cryptoRefunds.rows.filter(f => ['awaiting_address', 'ready'].includes(f.status))
  const actionsWithRefund = bankRefundDue > 0
    ? [{ label: `Vratka odeslána (${bankRefundDue.toLocaleString('cs-CZ')} Kč)`, status: 'confirm_manual_refund', green: true, refund: true }, ...actionsWithPayment]
    : actionsWithPayment
  // „Potvrdit vrácení" u ZRUŠENÉ rezervace čekající na vrácení / částečně
  // vrácené (vedle „Obnovit") — otevře modal s volbou výše vratky v % / Kč
  // (RefundConfirmModal): provede vratku, pošle storno mail s dobropisem a
  // označí stav. U zrušených nahrazuje prosté „Vratka odeslána" (to zůstává
  // pro manuální vratky z úprav u nezrušených rezervací).
  const payKey = paymentStatusInfo(booking).key
  const canConfirmRefund = booking.status === 'cancelled' && ['refund_pending', 'partial_refund'].includes(payKey)
  const actionsAll = canConfirmRefund
    ? [{ label: booking.payment_status === 'partial_refund' ? 'Potvrdit částečné vrácení' : 'Potvrdit vrácení', status: 'confirm_cancelled_refund', green: true, cancelledRefund: true }, ...actionsWithRefund.filter(a => !a.refund || booking.stripe_refund_id)]
    : actionsWithRefund

  return (
    <div>
      {/* Štítky stavu se zalamují do dalších řádků (dřív přetékaly mimo obrazovku — mobil i desktop při mnoha štítcích) */}
      <div className="flex flex-wrap items-center gap-3 gap-y-2 mb-5">
        <button onClick={() => navigate('/rezervace')} className="cursor-pointer max-lg:min-w-[40px] max-lg:min-h-[40px] max-lg:-ml-2" style={{ background: 'none', border: 'none', fontSize: 18, color: '#1a2e22' }}>←</button>
        <h2 className="font-extrabold text-lg" style={{ color: '#0f1a14' }}>{isGearBooking(booking) ? GEAR_TITLE : 'Rezervace'}</h2>
        <span className="text-sm font-mono" style={{ color: '#1a2e22' }}>#{id?.slice(-8).toUpperCase()}</span>
        {isGearBooking(booking) && <GearOnlyPill fs="text-sm" />}
        <StatusBadge status={getDisplayStatus(booking)} />
        {booking.booking_source && (
          <span className="inline-flex items-center gap-1 rounded-btn text-sm font-extrabold tracking-wide uppercase"
            style={{ padding: '3px 8px', background: booking.booking_source === 'web' ? '#dbeafe' : '#dcfce7', color: booking.booking_source === 'web' ? '#2563eb' : '#16a34a' }}>
            {booking.booking_source === 'web' ? 'WEB' : 'APP'}
            {booking.created_via_ai && (
              <span title="Vytvořeno přes AI asistenta" style={{ background: '#fef3c7', color: '#92400e', padding: '1px 5px', borderRadius: 6, fontSize: 11, fontWeight: 800 }}>🤖 AI</span>
            )}
          </span>
        )}
        <AppInstallBadge install={appInstall} />
        {booking.payment_status && (() => {
          const pay = paymentStatusInfo(booking)
          return (
            <span className="inline-block rounded-btn text-sm font-extrabold tracking-wide uppercase"
              style={{ padding: '3px 8px', background: pay.bg, color: pay.color }}>
              {pay.label}
            </span>
          )
        })()}
        {/* Klikací pilulky prodloužení: pod lg výška ≥ 36 px pro prst (desktop beze změny) */}
        {booking.extends_booking_id && (
          <span onClick={() => navigate(`/rezervace/${booking.extends_booking_id}`)}
            className="inline-block rounded-btn text-sm font-extrabold tracking-wide uppercase cursor-pointer max-lg:inline-flex max-lg:items-center max-lg:min-h-[36px]"
            style={{ padding: '3px 8px', background: '#e0e7ff', color: '#4338ca', border: '1px solid #c7d2fe' }}
            title="Navazující rezervace stejného zákazníka na stejnou motorku — jde o úpravu/prodloužení původní rezervace, ne o novou. Kliknutím otevřeš původní.">
            PRODLOUŽENÍ · #{booking.extends_booking_id.slice(-8).toUpperCase()}
          </span>
        )}
        {extendedBy.length > 0 && (
          <span onClick={() => navigate(`/rezervace/${extendedBy[0].id}`)}
            className="inline-block rounded-btn text-sm font-extrabold tracking-wide uppercase cursor-pointer max-lg:inline-flex max-lg:items-center max-lg:min-h-[36px]"
            style={{ padding: '3px 8px', background: '#e0e7ff', color: '#4338ca', border: '1px solid #c7d2fe' }}
            title={`Na tuto rezervaci navazuje prodloužení #${extendedBy[0].id.slice(-8).toUpperCase()} (${extendedBy.length}×). Kliknutím otevřeš navazující.`}>
            PRODLOUŽENO · #{extendedBy[0].id.slice(-8).toUpperCase()}
          </span>
        )}
        {surchargeDue > 0 && (
          <span className="inline-block rounded-btn text-sm font-extrabold tracking-wide uppercase"
            style={{ padding: '3px 8px', background: '#fef3c7', color: '#b45309', border: '1px solid #fcd34d' }}
            title="Úprava rezervace čeká na doplatek — po připsání potvrď tlačítkem Potvrdit doplatek; teprve pak zákazníkovi odejde potvrzení úpravy">
            DOPLATEK — ČEKÁ · {surchargeDue.toLocaleString('cs-CZ')} Kč{booking.mod_surcharge_vs ? ` · VS ${booking.mod_surcharge_vs}` : ''}
          </span>
        )}
        {openCryptoRefunds.map(f => (
          <span key={f.id} className="inline-block rounded-btn text-sm font-extrabold tracking-wide uppercase"
            style={{ padding: '3px 8px', background: '#dc2626', color: '#fff' }}
            title="Platba kryptoměnou — vratku pošli ručně ze své peněženky ve stejné minci na adresu od zákazníka a potvrď ji v kartě Vratka kryptoměnou níže (s ID transakce)">
            {f.due_at && Date.parse(f.due_at) < Date.now() ? '! ' : ''}VRÁTIT KRYPTEM · {fmtCrypto(f.amount_crypto, f.asset)}
          </span>
        ))}
        {bankRefundDue > 0 && (
          <span className="inline-block rounded-btn text-sm font-extrabold tracking-wide uppercase"
            style={{ padding: '3px 8px', background: '#fee2e2', color: '#dc2626', border: '1px solid #fca5a5' }}
            title={`Rezervace bez Stripe platby — vratku z úpravy/storna pošli ručně PŘEVODEM na účet zákazníka (do 14 dnů) a potvrď tlačítkem Vratka odeslána. Dobropis ${manualRefundCn?.number || ''}`}>
            VRÁTIT NA ÚČET · {bankRefundDue.toLocaleString('cs-CZ')} Kč
          </span>
        )}
        {booking.pay_channel === 'qr' && booking.payment_status !== 'paid' && (
          <span className="inline-block rounded-btn text-sm font-extrabold tracking-wide uppercase"
            style={{ padding: '3px 8px', background: '#fef3c7', color: '#b45309', border: '1px solid #fcd34d' }}
            title="Zákazník zvolil platbu QR / bankovním převodem — zkontroluj připsání na účtu a potvrď platbu">
            QR/PŘEVOD — ČEKÁ{booking.payment_vs ? ` · VS ${booking.payment_vs}` : ''}
          </span>
        )}
        <SubscriptionTag b={booking} className="inline-block rounded-btn text-sm font-extrabold tracking-wide uppercase px-2 py-0.5" />
        {hasCreditNote && (
          <span className="inline-block rounded-btn text-sm font-extrabold tracking-wide uppercase"
            style={{ padding: '3px 8px', background: '#fee2e2', color: '#dc2626', border: '1px solid #fca5a5' }}>
            DOBROPIS
          </span>
        )}
        <span className="text-sm" style={{ color: '#1a2e22' }}>Vytvořena: {booking.created_at ? new Date(booking.created_at).toLocaleString('cs-CZ') : '—'}</span>
      </div>
      <SwapChainLine booking={booking} />
      <div className="flex gap-2 mb-5 flex-wrap">
        {bookingTabs(TABS, booking).map(t => (
          <button key={t} onClick={() => setTab(t)} className="rounded-btn text-sm font-extrabold uppercase tracking-wide cursor-pointer"
            style={{ padding: '8px 18px', background: tab === t ? '#74FB71' : '#f1faf7', color: '#1a2e22', border: 'none', boxShadow: tab === t ? '0 4px 16px rgba(116,251,113,.35)' : 'none' }}>{t}</button>
        ))}
      </div>
      {debugMode && (
      <div className="mb-3 p-3 rounded-card" style={{ background: '#fffbeb', border: '1px solid #fbbf24', fontSize: 13, fontFamily: 'monospace', color: '#78350f' }}>
        <strong>DIAGNOSTIKA BookingDetail (#{id?.slice(-8)})</strong><br/>
        <div>booking: status={booking.status}, payment={booking.payment_status}, price={booking.total_price} Kč</div>
        <div>customer: {booking.profiles?.full_name || '—'} ({booking.profiles?.email || '—'})</div>
        <div>moto: {booking.motorcycles?.model || '—'} ({booking.motorcycles?.spz || '—'})</div>
        <div>dates: {booking.start_date} → {booking.end_date}</div>
        <div>promo_usage: {promoUsage.length}, voucher: {voucherUsed ? voucherUsed.code : 'žádný'}</div>
        {error && <div style={{ color: '#dc2626' }}>ERROR: {error}</div>}
      </div>
      )}
      {tab === 'Detail' && cryptoRefunds.rows.map(f => (
        <CryptoRefundCard key={f.id} refund={f} onChanged={() => { loadBooking(); cryptoRefunds.reload(); refreshOpenRefunds() }} />
      ))}
      {tab === 'Detail' && <BookingDamagePanel booking={booking} onSaved={loadBooking} />}
      {tab === 'Detail' && <DetailTab booking={booking} set={set} error={humanizeSubError(error)} saving={saving} actions={actionsAll} onAction={handleAction} navigate={navigate} promoUsage={promoUsage} voucherUsed={voucherUsed} onModify={() => setShowModifyModal(true)} />}
      {tab === 'Detail' && <BookingSubscriptionCard booking={booking} />}
      {showModifyModal && booking && (isGearBooking(booking)
        ? <GearModifyModal booking={booking} onClose={() => setShowModifyModal(false)} onSaved={() => { setShowModifyModal(false); loadBooking() }} />
        : booking.subscription_id && !plainModify
          ? <SubBookingChangeModal booking={booking} onClose={() => setShowModifyModal(false)} onSaved={() => { setShowModifyModal(false); loadBooking() }} onPlain={() => setPlainModify(true)} />
          : <BookingModifyModal booking={booking} onClose={() => { setShowModifyModal(false); setPlainModify(false) }} onSaved={() => { setShowModifyModal(false); setPlainModify(false); loadBooking() }} />)}
      {tab === 'Mapa a poloha' && <BookingLiveMap bookingId={id} booking={booking} />}
      {tab === 'Kalendář motorky' && booking.motorcycles?.id && <BookingsCalendar motoId={booking.motorcycles.id} />}
      {tab === 'Dokumenty' && <BookingDocumentsTab bookingId={id} userId={booking?.user_id} />}
      {tab === 'Platby' && <BookingPaymentsTab bookingId={id} />}
      {tab === 'Reklamace' && <ComplaintsTab bookingId={id} booking={booking} setBooking={setBooking} />}
      {confirm && <ConfirmDialog open title={`${confirm.label}?`}
        message={confirm.refund
          ? 'Potvrď, že vratka byla ODESLÁNA převodem na účet zákazníka — rezervace se označí jako Vráceno (u částečné vratky jako Částečně vráceno).'
          : confirm.restore
            ? (isGearBooking(booking) ? GEAR_RESTORE_CONFIRM
              : 'Rezervace se obnoví do stavu Čeká na platbu / Nezaplaceno (bez automatického zrušení — platbu potvrď tlačítkem Potvrdit, nebo rezervaci zruš ručně). Před obnovením se ověří, že motorka není na termín (ani jeho část) mezitím zabookovaná.')
            : `Změnit stav na "${confirm.label}"?`}
        danger={confirm.danger}
        onConfirm={() => confirm.refund ? confirmManualRefundSent() : confirm.restore ? handleRestore() : changeStatus(confirm.status)}
        onCancel={() => setConfirm(null)} />}
      <BookingCancelModal open={showCancelModal} onClose={() => setShowCancelModal(false)} cancelReason={cancelReason} setCancelReason={setCancelReason} cancelReasonCustom={cancelReasonCustom} setCancelReasonCustom={setCancelReasonCustom} onCancel={handleCancel} saving={saving} error={error} bookingId={booking.id}
        paid={paidForRefund(booking.payment_status)} totalPrice={booking.total_price} />
      <RefundConfirmModal open={showRefundModal} onClose={() => { setShowRefundModal(false); setError(null) }}
        bookingId={booking.id} totalPrice={booking.total_price} defaultAmount={manualRefundDue > 0 && !booking.stripe_refund_id ? manualRefundDue : booking.total_price}
        saving={saving} error={error} onConfirm={confirmCancelledRefund} />
      <PaymentConfirmModal open={showPaymentModal} onClose={() => { setShowPaymentModal(false); setSurchargeMode(false); setError(null) }}
        onConfirm={surchargeMode ? confirmSurchargePayment : confirmManualPayment} saving={saving} error={error}
        total={surchargeMode ? surchargeDue : booking?.total_price} bookingId={id} payChannel={booking?.pay_channel} paymentVs={booking?.payment_vs}
        surcharge={surchargeMode} surchargeVs={booking?.mod_surcharge_vs} />
    </div>
  )
}
