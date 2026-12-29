import { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { debugAction } from '../lib/debugLog'
import { useDebugMode } from '../hooks/useDebugMode'
import Tabs, { useTabParam } from '../components/ui/Tabs'
import { Loading, LoadError } from '../components/ui/States'
import { ask } from '../lib/ask'
import { dateTimeText } from '../lib/format'
import { staffErr } from '../lib/staffError'
import CustomerDocumentsTab from './customer/CustomerDocumentsTab'
import CustomerSOSTab from './customer/CustomerSOSTab'
import CustomerScoreWidget from './customer/CustomerScoreWidget'
import { ScoreBadge } from './customer/CustomerScoreParts'
import CustomerComplaintsTab from './customer/CustomerComplaintsTab'
import ProfileTab from './CustomerProfileTab'
import { CustomerBookings, CustomerReviews } from './CustomerSubTabs'
import { ResetPasswordModal, BlockCustomerModal } from './customer/CustomerActionModals'
import { deleteCustomer } from './customer/deleteCustomer'
import AppInstallBadge, { loadAppInstalls } from '../components/AppInstallBadge'
import { profileChanges } from '../lib/customerProfileSave'
import CustomerSubscriptionCard from './subscriptions/CustomerSubscriptionCard'   // karta Předplatné (bez SQL nic)

const TABS = [
  { key: 'profil', label: 'Profil' }, { key: 'skore', label: 'Skóre' }, { key: 'rezervace', label: 'Rezervace' }, { key: 'dokumenty', label: 'Dokumenty' },
  { key: 'hodnoceni', label: 'Hodnocení' }, { key: 'sos', label: 'SOS' }, { key: 'reklamace', label: 'Reklamace' },
]

export default function CustomerDetail() {
  const debugMode = useDebugMode()
  const { id } = useParams()
  const navigate = useNavigate()
  const [customer, setCustomer] = useState(null)
  // Profil z načtení / posledního uložení — „Uložit změny“ posílá jen rozdíl (lib/customerProfileSave)
  const [original, setOriginal] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [loadError, setLoadError] = useState(null)
  const [tab, setTab] = useTabParam(TABS.map(t => t.key), { page: 'CustomerDetail' })
  const [deleting, setDeleting] = useState(false)
  const [showResetPw, setShowResetPw] = useState(false)
  const [confirmBlock, setConfirmBlock] = useState(false)
  // Indikátor „zákazník má nainstalovanou appku" (app_installations, aktivní do 30 dní)
  const [appInstall, setAppInstall] = useState(null)

  useEffect(() => { loadCustomer() }, [id])

  // Návrat na Profil (např. po nahrání dokladů v záložce Dokumenty): bez neuložených
  // úprav se profil načte znovu, ať karta dokladů ukáže čísla a platnosti z OCR
  useEffect(() => {
    if (tab === 'profil' && original && Object.keys(profileChanges(customer, original)).length === 0) loadCustomer()
  }, [tab])

  useEffect(() => {
    if (!id) { setAppInstall(null); return }
    loadAppInstalls(supabase, [id]).then(m => setAppInstall(m[id] || null), () => setAppInstall(null))
  }, [id])

  async function loadCustomer() {
    setLoading(true); setLoadError(null)
    try {
      const result = await debugAction('customer.load', 'CustomerDetail', () =>
        supabase.from('profiles').select('*').eq('id', id).single()
      , { customer_id: id })
      if (result?.error) setLoadError(result.error)
      else { setCustomer(result?.data); setOriginal(result?.data) }
    } catch (e) {
      setLoadError(e)
    }
    setLoading(false)
  }

  const savingRef = useRef(false)   // dvojí kliknutí neuloží dvakrát
  async function handleSave() {
    if (savingRef.current) return
    savingRef.current = true; setSaving(true)
    try { await saveChanges() } catch (e) { setError(staffErr(e)) } finally { savingRef.current = false; setSaving(false) }
  }

  async function saveChanges() {
    setError(null)
    const updateData = profileChanges(customer, original)
    if (Object.keys(updateData).length === 0) return
    if (updateData.reliability_score) {
      // skóre a hodnocení mohla mezitím uložit záložka Skóre — z profilu se mění jen poznámka
      const { data: fresh, error: fErr } = await supabase.from('profiles').select('reliability_score').eq('id', id).single()
      if (fErr) { setError(staffErr(fErr)); return }
      updateData.reliability_score = { ...(fresh?.reliability_score || {}), notes: updateData.reliability_score.notes }
    }
    const result = await debugAction('customer.save', 'CustomerDetail', () =>
      supabase.from('profiles').update(updateData).eq('id', id)
    , updateData)
    if (result?.error) setError(staffErr(result.error))
    else {
      applySaved(updateData)
      await logAudit('customer_updated', { customer_id: id, fields: Object.keys(updateData) })
    }
  }

  // Změna profilu uložená mimo „Uložit změny“ (blokace, odebrání dokladu) — do stavu i do originálu
  function applySaved(patch) {
    setCustomer(c => ({ ...c, ...patch }))
    setOriginal(o => ({ ...o, ...patch }))
  }

  // Smazání: jedno potvrzení, běží jen jednou (dřív šlo dvojklikem spustit dvakrát)
  const deletingRef = useRef(false)
  async function handleDelete() {
    if (deletingRef.current) return
    deletingRef.current = true
    try {
      if (!(await ask('Tato akce je nevratná. Profil zákazníka bude trvale odstraněn.', { title: 'Smazat zákazníka?', danger: true, confirmLabel: 'Smazat zákazníka' }))) return
      setDeleting(true); setError(null)
      const why = await deleteCustomer(id)
      if (why) { setError(why); return }
      await logAudit('customer_deleted', { customer_id: id })
      navigate('/zakaznici')
    } catch (e) { setError(staffErr(e)) } finally { deletingRef.current = false; setDeleting(false) }
  }

  async function logAudit(action, details) {
    try {
      const { data: { user } } = await supabase.auth.getUser()
      await supabase.from('admin_audit_log').insert({
        admin_id: user?.id, action, new_data: details,
      })
    } catch {}
  }

  async function handleToggleBlock(blockReason) {
    const isBlocking = !customer.is_blocked
    const updateData = {
      is_blocked: isBlocking,
      blocked_at: isBlocking ? new Date().toISOString() : null,
      blocked_reason: isBlocking ? blockReason : null,
    }
    const result = await debugAction('customer.block', 'CustomerDetail', () =>
      supabase.from('profiles').update(updateData).eq('id', id)
    , updateData)
    if (result?.error) { setError(staffErr(result.error)); setConfirmBlock(false); return }
    applySaved(updateData)
    await logAudit(isBlocking ? 'customer_blocked' : 'customer_unblocked', { customer_id: id, reason: blockReason })
    setConfirmBlock(false)
  }

  const set = (k, v) => setCustomer(c => ({ ...c, [k]: v }))

  if (loading && !customer) return <Loading />
  if (loadError && !customer) return loadError.code === 'PGRST116' ? <div className="p-4" style={{ color: '#1a2e22' }}>Zákazník nenalezen</div>
    : <LoadError error={loadError} onRetry={loadCustomer} what="zákazníka" />
  if (!customer) return <div className="p-4" style={{ color: '#1a2e22' }}>Zákazník nenalezen</div>

  return (
    <div>
      {/* < 1024 px: hlavička se zalomí (dlouhé jméno + odznaky), šipka zpět má dotykovou plochu 40 px
          a zůstává vedle jména; na desktopu je obal `contents` = rozvržení beze změny */}
      <div className="flex items-center gap-3 mb-5 max-lg:flex-wrap max-lg:gap-x-2 max-lg:gap-y-1">
        <div className="flex items-center gap-1 min-w-0 lg:contents">
        <button onClick={() => navigate('/zakaznici')} className="cursor-pointer max-lg:w-10 max-lg:h-10 max-lg:-ml-2 max-lg:shrink-0" style={{ background: 'none', border: 'none', fontSize: 18, color: '#1a2e22' }}>←</button>
        <h2 className="font-extrabold text-lg max-lg:min-w-0 max-lg:break-words" style={{ color: '#0f1a14' }}>{customer.full_name || 'Zákazník'}</h2>
        </div>
        <ScoreBadge userId={id} />
        <AppInstallBadge install={appInstall} />
      </div>

      {/* Blocked banner */}
      {customer.is_blocked && (
        <div className="p-3 rounded-card mb-4 flex items-center gap-3 max-sm:flex-wrap" style={{ background: '#fee2e2', border: '2px solid #dc2626' }}>
          <span style={{ fontSize: 20 }}>🚫</span>
          {/* Telefon: ikona + text na prvním řádku, tlačítko Odblokovat pod nimi vpravo */}
          <div className="max-sm:min-w-0 max-sm:basis-[calc(100%-44px)] max-sm:break-words">
            <div className="text-sm font-bold" style={{ color: '#dc2626' }}>Zákazník je ZABLOKOVANÝ</div>
            {customer.blocked_reason && <div className="text-sm" style={{ color: '#7f1d1d' }}>Důvod: {customer.blocked_reason}</div>}
            {customer.blocked_at && <div className="text-sm" style={{ color: '#7f1d1d' }}>Od: {dateTimeText(customer.blocked_at)}</div>}
          </div>
          <div className="flex-1" />
          <button onClick={() => setConfirmBlock(true)}
            className="rounded-btn text-sm font-extrabold uppercase tracking-wide cursor-pointer max-lg:min-h-[40px]"
            style={{ padding: '6px 14px', background: '#dcfce7', color: '#1a8a18', border: 'none' }}>
            Odblokovat
          </button>
        </div>
      )}

      {/* Admin akce */}
      <div className="flex gap-2 mb-4">
        <button
          onClick={() => setShowResetPw(true)}
          className="rounded-btn text-sm font-extrabold uppercase tracking-wide cursor-pointer max-lg:min-h-[40px]"
          style={{ padding: '8px 16px', background: '#fef3c7', color: '#b45309', border: 'none' }}
        >
          Nové heslo
        </button>
      </div>

      {/* Záložky se zalamují do více řádků v každé šířce — na mobilu i na menším notebooku
          (1024–~1100 px) by jinak „Reklamace" utekla za pravý okraj; při 1440 px se vejdou na jeden řádek */}
      <Tabs tabs={TABS} active={tab} onChange={setTab} />

      {/* DIAGNOSTIKA */}
      {debugMode && (
      <div className="mb-3 p-3 rounded-card" style={{ background: '#fffbeb', border: '1px solid #fbbf24', fontSize: 13, fontFamily: 'monospace', color: '#78350f' }}>
        <strong>DIAGNOSTIKA CustomerDetail (#{id?.slice(-8)})</strong><br/>
        <div>profile: {customer.full_name || '—'} ({customer.email || '—'})</div>
        <div>phone: {customer.phone || '—'}, city: {customer.city || '—'}, country: {customer.country || '—'}</div>
        <div>license_group: {(customer.license_group || []).join(', ') || 'žádné'}, marketing_consent: {String(!!customer.marketing_consent)}</div>
        <div>reliability_score: {typeof customer.reliability_score === 'object' ? JSON.stringify(customer.reliability_score) : customer.reliability_score || '—'}</div>
        <div>tab: {tab}</div>
        {error && <div style={{ color: '#dc2626' }}>ERROR: {error}</div>}
      </div>
      )}

      {/* smazání, blokace i obnovení profilu se ukazují u záložky Profil; chyba musí být vidět i jinde */}
      {tab !== 'profil' && error && <p className="text-sm mb-3" style={{ color: '#dc2626' }}>{error}</p>}
      <LoadError error={loadError} onRetry={loadCustomer} what="aktuální údaje zákazníka" />
      {tab === 'profil' && <CustomerSubscriptionCard customer={customer} />}
      {tab === 'profil' && (
        <ProfileTab
          customer={customer}
          original={original}
          set={set}
          error={error}
          saving={saving}
          deleting={deleting}
          onSave={handleSave}
          onDelete={handleDelete}
          onBlock={() => setConfirmBlock(true)}
          onDocsPatched={applySaved}
        />
      )}
      {tab === 'skore' && <CustomerScoreWidget userId={id} />}
      {tab === 'rezervace' && <CustomerBookings userId={id} />}
      {tab === 'dokumenty' && <CustomerDocumentsTab userId={id} />}
      {tab === 'hodnoceni' && <CustomerReviews userId={id} />}
      {tab === 'sos' && <CustomerSOSTab userId={id} />}
      {tab === 'reklamace' && <CustomerComplaintsTab userId={id} />}

      {showResetPw && <ResetPasswordModal userId={id} onClose={() => setShowResetPw(false)} />}
      {confirmBlock && <BlockCustomerModal blocked={!!customer.is_blocked} onConfirm={handleToggleBlock} onClose={() => setConfirmBlock(false)} />}
    </div>
  )
}
