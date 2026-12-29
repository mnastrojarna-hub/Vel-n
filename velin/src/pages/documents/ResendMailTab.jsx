import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import { debugAction, debugLog, debugError } from '../../lib/debugLog'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import { generateBookingDoc, bookingDocLang } from '../../lib/docLanguage'
import { isGearSlug, emailTypeForSlug } from './gearEmailTemplates'
import { withBookingKind, kindCol } from './bookingKindQuery'
import { isGearBooking } from '../../lib/bookingKind'
import { staffErr } from '../../lib/staffError'
import { dateText } from '../../lib/format'
import { Loading, LoadError } from '../../components/ui/States'
import { Note } from '../finance/financeUi'

// Mapování jazyka na vlaječku/label pro náhled (informativní).
const LANG_LABEL = { cs: '🇨🇿 Čeština', en: '🇬🇧 English', de: '🇩🇪 Deutsch', es: '🇪🇸 Español', fr: '🇫🇷 Français', nl: '🇳🇱 Nederlands', pl: '🇵🇱 Polski', uk: '🇺🇦 Українська' }
const langLabel = (l) => LANG_LABEL[String(l || 'cs').slice(0, 2)] || (l || 'cs')

const STATUS_LABEL = {
  pending: 'Čeká', reserved: 'Rezervováno', active: 'Aktivní', completed: 'Dokončeno', cancelled: 'Zrušeno',
  new: 'Nová', confirmed: 'Potvrzeno', processing: 'Zpracovává se', shipped: 'Odesláno', delivered: 'Doručeno', returned: 'Vráceno', refunded: 'Refundováno',
}

/**
 * Znovu zaslat e-mail zákazníkovi.
 *
 * Flow dle zadání: vyber zákazníka (jméno/e-mail/telefon) → zobrazí se jeho
 * rezervace + objednávky → vyber jednu → vyber e-mailovou šablonu → odeslat.
 * E-mail odešle edge fn `send-booking-email`, která sama:
 *   - detekuje jazyk zákazníka (bookings.language / shop_orders.language → profiles.language → cs)
 *     a přeloží Velín šablonu + vygeneruje přílohy (smlouva/VOP) v jazyce zákazníka,
 *   - vyzvedne/přiloží aktuální faktury (ZF/DP/KF) a smlouvu/VOP.
 *
 * Volitelný přepínač „Přegenerovat přílohy" před odesláním přepíše stávající
 * doklady aktuálními daty (generate-invoice regenerate:true + generate-document
 * v jazyce rezervace, který staré verze přemaže) — případ aktualizace smlouvy / úpravy rezervace.
 *
 * Výpůjčka výbavy (bookings.booking_kind='gear'): nabízí JEN gear šablony (gear_*, web_gear_*),
 * u motorek a objednávek naopak gear šablony skryje. type = slug bez web_/gear_ prefixu —
 * send-booking-email podle booking_id sám pozná výbavu a vyrenderuje gear_<type>.
 */
const PROTOCOL_SLUGS = ['handover_protocol_sent', 'damage_protocol_sent', 'handover_protocol_gear_sent', 'web_handover_protocol_gear_sent']
export default function ResendMailTab() {
  const [query, setQuery] = useState('')
  const [searching, setSearching] = useState(false)
  const [customers, setCustomers] = useState([])
  const [selectedCustomer, setSelectedCustomer] = useState(null)

  const [bookings, setBookings] = useState([])
  const [orders, setOrders] = useState([])
  const [loadingItems, setLoadingItems] = useState(false)
  const [itemsErr, setItemsErr] = useState(null)
  const [selected, setSelected] = useState(null) // { kind:'booking'|'order', data }

  const [templates, setTemplates] = useState([])
  const [tplErr, setTplErr] = useState(null)
  const [slug, setSlug] = useState('')
  const [regenAttach, setRegenAttach] = useState(false)

  const [sending, setSending] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => { debugLog('tab.mount', 'ResendMailTab'); loadTemplates() }, [])

  async function loadTemplates() {
    try {
      const { data, error: err } = await supabase.from('email_templates').select('slug, name, active, attachments').eq('active', true).order('name')
      if (err) throw err
      setTplErr(null)
      // Protokolové maily nejdou smysluplně přeposlat — přílohu protokolu předává
      // odesílací flow ve Velíně přes attachment_paths, tady by odešly bez ní.
      setTemplates((data || []).filter(t => !PROTOCOL_SLUGS.includes(t.slug)))
    } catch (e) { debugError('ResendMailTab', 'loadTemplates', e); setTplErr(e) }
  }

  async function handleSearch(e) {
    e?.preventDefault?.()
    const q = query.trim()
    if (q.length < 2) { setError('Zadejte alespoň 2 znaky (jméno, e-mail nebo telefon).'); return }
    setError(null); setResult(null); setSearching(true); setSelectedCustomer(null); setSelected(null)
    try {
      const like = `%${q}%`
      const { data, error: err } = await debugAction('profiles.search', 'ResendMailTab', () =>
        supabase.from('profiles').select('id, full_name, email, phone, language').or(`full_name.ilike.${like},email.ilike.${like},phone.ilike.${like}`).limit(25))
      if (err) throw err
      setCustomers(data || [])
      if (!(data || []).length) setError('Žádný zákazník nenalezen.')
    } catch (e) { setError(staffErr(e, 'Hledání se nepodařilo. Zkuste to znovu.')) }
    setSearching(false)
  }

  async function selectCustomer(c) {
    setSelectedCustomer(c); setSelected(null); setResult(null); setError(null); setItemsErr(null); setLoadingItems(true)
    try {
      const [bRes, oRes] = await Promise.all([
        // booking_kind = výpůjčka výbavy (migrace 20261023a) — bez sloupce se dotaz zopakuje bez něj (bookingKindQuery)
        withBookingKind((withKind) => supabase.from('bookings').select(`id, start_date, end_date, total_price, status, booking_source, language${kindCol(withKind)}, motorcycles!moto_id(model), branch:branches!bookings_branch_id_fkey(name)`).eq('user_id', c.id).order('start_date', { ascending: false }).limit(50)),
        supabase.from('shop_orders').select('id, order_number, total, status, language, created_at').eq('customer_id', c.id).order('created_at', { ascending: false }).limit(50),
      ])
      if (bRes.error || oRes.error) throw bRes.error || oRes.error
      setBookings(bRes.data || [])
      setOrders(oRes.data || [])
    } catch (e) { setBookings([]); setOrders([]); setItemsErr(e) }
    setLoadingItems(false)
  }

  // Jazyk, který edge fn pravděpodobně použije (mirror živé detect_customer_language:
  // rezervace/objednávka → profil → cs; audit 2026-10-10 — profil až jako záloha).
  function effectiveLang() {
    if (selected?.data?.language) return selected.data.language
    return selectedCustomer?.language || 'cs'
  }

  // Vrací názvy příloh, které se nepřegenerovaly (volání funkce chybu nevyhazuje, jen ji vrátí v odpovědi).
  async function regenerateAttachments() {
    const inv = (body) => supabase.functions.invoke('generate-invoice', { body: { ...body, regenerate: true, send_email: false } })
    const id = selected.data.id
    let tasks
    if (selected.kind === 'booking') {
      // smlouva/VOP v jazyce zákazníka — bez jazyka by česká verze přepsala (smazala) zákaznickou
      const lang = bookingDocLang(selected.data, selectedCustomer?.language)
      tasks = [
        ['zálohová faktura', inv({ booking_id: id, type: 'advance' })],
        ['doklad o platbě', inv({ booking_id: id, type: 'payment_receipt' })],
        ['smlouva', generateBookingDoc('rental_contract', id, lang)],
        ['VOP', generateBookingDoc('vop', id, lang)],
      ]
      // KF (konečná faktura) vystavuje DB trigger s číslem KF-… — generate-invoice
      // s type='final' by vyrobil JINÝ doklad (prefix FV, přepočítané položky).
      // Pro přílohu jen dorenderujeme PDF stávající KF z uložených položek.
      if (selected.data.status === 'completed') {
        tasks.push(['konečná faktura', supabase.functions.invoke('generate-invoice', { body: { render_existing: true, booking_id: id, type: 'final', send_email: false } })])
      }
    } else {
      tasks = [
        ['zálohová faktura', inv({ order_id: id, type: 'shop_proforma', source: 'shop' })],
        ['doklad o platbě', inv({ order_id: id, type: 'payment_receipt', source: 'shop' })],
        ['konečná faktura', inv({ order_id: id, type: 'shop_final', source: 'shop' })],
      ]
    }
    const res = await Promise.allSettled(tasks.map(t => t[1]))
    // skipped = doklad se u této rezervace nevystavuje (nulová částka…), není to chyba
    return tasks.filter((t, i) => {
      const r = res[i]
      return r.status === 'rejected' || r.value?.error || (r.value?.data?.success === false && !r.value.data.skipped)
    }).map(t => t[0])
  }

  async function handleSend() {
    if (!selected) { setError('Vyberte rezervaci nebo objednávku.'); return }
    if (!slug) { setError('Vyberte e-mailovou šablonu.'); return }
    const email = selectedCustomer?.email
    if (!email) { setError('Zákazník nemá uložený e-mail.'); return }
    setSending(true); setError(null); setResult(null)
    let warnings = []
    try {
      if (regenAttach) {
        try { warnings = await regenerateAttachments() } catch (e) { warnings.push(staffErr(e, 'přílohy se nepodařilo přegenerovat')) }
      }
      // type = logický typ; source rozhodne web_/app variantu (edge fn fallbackuje na base slug).
      // Gear šablona → bez gear_ prefixu (edge gear variantu vybere podle rezervace sama).
      const type = emailTypeForSlug(slug)
      // Platební QR šablony umí naplnit JEN edge `qr-payment` (částka, účet, IBAN, VS,
      // QR kód, ZF v příloze) — přes send-booking-email by odešly s prázdnými placeholdery.
      if (type === 'booking_qr_payment' || type === 'booking_qr_payment_surcharge') {
        if (selected.kind !== 'booking') throw new Error('Šablona platebních údajů jde poslat jen k rezervaci.')
        const surcharge = type === 'booking_qr_payment_surcharge'
        const { data, error: err } = await debugAction('functions.qr-payment', 'ResendMailTab', () =>
          supabase.functions.invoke('qr-payment', { body: { booking_id: selected.data.id, surcharge, locale: effectiveLang() } }), { type })
        if (err) throw err
        if (!data?.success) {
          const msg = {
            already_paid: 'Rezervace je už zaplacená — platební údaje nedávají smysl.',
            not_web_booking: 'Platba QR / převodem funguje jen pro webové rezervace.',
            no_surcharge_pending: 'Rezervace nemá evidovaný doplatek k úhradě.',
          }[data?.error]
          throw new Error(msg || staffErr(data, 'Platební údaje se nepodařilo připravit — zkuste to znovu.'))
        }
        setResult({ ok: true, email, lang: effectiveLang(), warnings })
        setSending(false)
        return
      }
      let body
      if (selected.kind === 'booking') {
        const b = selected.data
        const source = slug.startsWith('web_') ? 'web' : (b.booking_source || 'app')
        body = {
          type, booking_id: b.id, source,
          customer_email: email, customer_name: selectedCustomer.full_name,
          motorcycle: isGearBooking(b) ? '' : (b.motorcycles?.model || ''), start_date: b.start_date, end_date: b.end_date, total_price: b.total_price,
        }
      } else {
        const o = selected.data
        // E-shop/voucher objednávky jsou webové; edge fn fallbackuje na base slug, když web_ varianta chybí.
        body = {
          type, order_id: o.id, source: 'web',
          customer_email: email, customer_name: selectedCustomer.full_name,
          order_number: o.order_number, total_price: o.total,
        }
      }
      const { data, error: err } = await debugAction('functions.send-booking-email', 'ResendMailTab', () =>
        supabase.functions.invoke('send-booking-email', { body }), { type, slug })
      if (err) throw err
      if (data && data.success === false) throw new Error(staffErr(data, 'E-mail se nepodařilo odeslat — zkuste to znovu.'))
      setResult({ ok: true, email, lang: effectiveLang(), warnings })
    } catch (e) {
      debugError('ResendMailTab', 'handleSend', e)
      setError(e.staff || staffErr(e, 'E-mail se nepodařilo odeslat. Zkuste to znovu.'))
    }
    setSending(false)
  }

  // Šablony podle vybrané položky: výpůjčka výbavy jen gear_*, ostatní bez gear_*.
  const gearSel = selected?.kind === 'booking' && isGearBooking(selected.data)
  const shownTemplates = templates.filter(t => (gearSel ? isGearSlug(t.slug) : !isGearSlug(t.slug)))
  useEffect(() => {
    if (slug && !shownTemplates.some(t => t.slug === slug)) setSlug('')
  }, [selected, templates]) // eslint-disable-line react-hooks/exhaustive-deps

  const inputStyle = { padding: '9px 12px', background: '#f1faf7', border: '1px solid #b6dccb', borderRadius: 10, color: '#0f1a14' }
  const rowSel = (isSel) => ({ background: isSel ? '#dcfce7' : '#f1faf7', border: isSel ? '2px solid #74FB71' : '1px solid transparent', cursor: 'pointer' })

  return (
    <div className="space-y-5">
      <Card>
        <h3 className="text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>Znovu zaslat e-mail</h3>
        <p style={{ fontSize: 13, color: '#1a2e22', marginBottom: 12 }}>
          Najděte zákazníka, vyberte jeho rezervaci nebo objednávku a e-mailovou šablonu. Mail se odešle v jazyce zákazníka s aktuálními přílohami.
          Hodí se pro aktualizaci smlouvy, telefonickou úpravu rezervace nebo úpravu na místě.
        </p>
        <form onSubmit={handleSearch} className="flex gap-2 flex-wrap">
          <input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder="Jméno, e-mail nebo telefon zákazníka…"
            className="flex-1 text-sm outline-none" style={{ ...inputStyle, minWidth: 280 }} />
          <Button green type="submit" disabled={searching}>{searching ? 'Hledám…' : 'Hledat'}</Button>
        </form>
      </Card>

      {error && <Note onClose={() => setError(null)}>{error}</Note>}

      {customers.length > 0 && !selectedCustomer && (
        <Card>
          <h4 className="text-sm font-extrabold uppercase tracking-wide mb-3" style={{ color: '#1a2e22' }}>Zákazníci ({customers.length})</h4>
          {customers.map(c => (
            // < 1024 px: jméno, e-mail a telefon pod sebou (dlouhý e-mail jinak vytlačí štítek jazyka mimo kartu)
            <div key={c.id} onClick={() => selectCustomer(c)} className="flex items-center gap-3 p-3 rounded-lg mb-2 hover:shadow-sm transition-shadow" style={rowSel(false)}>
              <div className="flex-1 max-lg:min-w-0">
                <span className="text-sm font-bold max-lg:block">{c.full_name || '(bez jména)'}</span>
                <span className="text-sm ml-3 max-lg:ml-0 max-lg:block max-lg:[overflow-wrap:anywhere]" style={{ color: '#1a2e22' }}>{c.email || '—'}</span>
                {c.phone && <span className="text-sm ml-3 max-lg:ml-0 max-lg:block" style={{ color: '#6b7280' }}>{c.phone}</span>}
              </div>
              <Badge label={langLabel(c.language)} color="#1a2e22" bg="#e2f5ec" />
            </div>
          ))}
        </Card>
      )}

      {selectedCustomer && (
        <Card>
          <div className="flex items-center justify-between mb-3 max-lg:flex-wrap max-lg:gap-x-3">
            <h4 className="text-sm font-extrabold uppercase tracking-wide max-lg:[overflow-wrap:anywhere]" style={{ color: '#1a2e22' }}>
              {selectedCustomer.full_name} · {selectedCustomer.email}
            </h4>
            <button onClick={() => { setSelectedCustomer(null); setSelected(null) }} className="text-sm font-bold cursor-pointer max-lg:min-h-[40px]" style={{ color: '#2563eb', background: 'none', border: 'none' }}>← Zpět na výsledky</button>
          </div>

          {loadingItems ? <Loading compact /> : itemsErr ? <LoadError error={itemsErr} what="rezervace a objednávky" onRetry={() => selectCustomer(selectedCustomer)} /> : (
            <>
              <div className="text-xs font-bold uppercase tracking-wide mb-2" style={{ color: '#6b7280' }}>Rezervace ({bookings.length})</div>
              {bookings.length === 0 ? <p style={{ fontSize: 13, color: '#9ca3af', marginBottom: 10 }}>Žádné rezervace</p> : bookings.map(b => {
                const isSel = selected?.kind === 'booking' && selected.data.id === b.id
                return (
                  <div key={b.id} onClick={() => setSelected({ kind: 'booking', data: b })} className="flex items-center gap-3 p-3 rounded-lg mb-2 transition-shadow max-lg:flex-wrap max-lg:gap-y-1.5" style={rowSel(isSel)}>
                    <span style={{ fontSize: 16 }}>{isGearBooking(b) ? '🧥' : '🏍️'}</span>
                    <span className="text-sm font-bold font-mono">{b.id.slice(-8).toUpperCase()}</span>
                    <span className="text-sm">{isGearBooking(b) ? `Výpůjčka výbavy${b.branch?.name ? ` · ${b.branch.name}` : ''}` : (b.motorcycles?.model || '—')}</span>
                    <span className="text-sm" style={{ color: '#1a2e22' }}>{dateText((b.start_date || '').slice(0, 10))} → {dateText((b.end_date || '').slice(0, 10))}</span>
                    <Badge label={STATUS_LABEL[b.status] || b.status} color="#1a2e22" bg="#e2f5ec" />
                    <span className="text-sm font-bold ml-auto">{Number(b.total_price || 0).toLocaleString('cs-CZ')} Kč</span>
                  </div>
                )
              })}

              {orders.length > 0 && <div className="text-xs font-bold uppercase tracking-wide mt-3 mb-2" style={{ color: '#6b7280' }}>Objednávky e-shop ({orders.length})</div>}
              {orders.map(o => {
                const isSel = selected?.kind === 'order' && selected.data.id === o.id
                return (
                  <div key={o.id} onClick={() => setSelected({ kind: 'order', data: o })} className="flex items-center gap-3 p-3 rounded-lg mb-2 transition-shadow max-lg:flex-wrap max-lg:gap-y-1.5" style={rowSel(isSel)}>
                    <span style={{ fontSize: 16 }}>📦</span>
                    <span className="text-sm font-bold font-mono">{o.order_number || o.id.slice(-8).toUpperCase()}</span>
                    <span className="text-sm" style={{ color: '#1a2e22' }}>{dateText((o.created_at || '').slice(0, 10))}</span>
                    <Badge label={STATUS_LABEL[o.status] || o.status} color="#1a2e22" bg="#e2f5ec" />
                    <span className="text-sm font-bold ml-auto">{Number(o.total || 0).toLocaleString('cs-CZ')} Kč</span>
                  </div>
                )
              })}
            </>
          )}
        </Card>
      )}

      {selected && (
        <Card>
          <h4 className="text-sm font-extrabold uppercase tracking-wide mb-3" style={{ color: '#1a2e22' }}>Odeslání e-mailu</h4>
          <div className="flex flex-col gap-3">
            <div>
              <label className="text-xs font-bold uppercase tracking-wide block mb-1" style={{ color: '#6b7280' }}>E-mailová šablona</label>
              <select value={slug} onChange={e => setSlug(e.target.value)} className="w-full text-sm outline-none" style={inputStyle}>
                <option value="">— vyberte šablonu —</option>
                {shownTemplates.map(t => <option key={t.slug} value={t.slug}>{t.name} ({t.slug})</option>)}
              </select>
              {tplErr && <div className="mt-2"><LoadError error={tplErr} what="šablony" onRetry={loadTemplates} /></div>}
              {gearSel && !tplErr && (
                <div className="text-xs mt-1" style={{ color: '#6b7280' }}>
                  {shownTemplates.length > 0
                    ? 'Výpůjčka výbavy — nabízejí se jen šablony „Půjčení výbavy“ (gear_…).'
                    : 'Výpůjčka výbavy — žádná aktivní šablona „Půjčení výbavy“ (gear_…) není. Zkontrolujte Dokumenty → E-mailové šablony.'}
                </div>
              )}
            </div>

            <label className="flex items-center gap-2 cursor-pointer" style={{ fontSize: 13, color: '#1a2e22' }}>
              <input type="checkbox" checked={regenAttach} onChange={e => setRegenAttach(e.target.checked)} />
              <span>Přegenerovat přílohy před odesláním (aktuální smlouva / DP / ZF{selected.kind === 'booking' && selected.data.status === 'completed' ? ' / KF' : ''}) — přepíše staré verze</span>
            </label>

            <div className="flex items-center gap-3 flex-wrap p-3 rounded-lg" style={{ background: '#f1faf7' }}>
              <span style={{ fontSize: 13, color: '#1a2e22' }}>Příjemce: <strong>{selectedCustomer.email}</strong></span>
              <span style={{ fontSize: 13, color: '#1a2e22' }}>Jazyk mailu: <strong>{langLabel(effectiveLang())}</strong></span>
            </div>

            <div>
              <Button green onClick={handleSend} disabled={sending || !slug}>{sending ? 'Odesílám…' : 'Odeslat e-mail'}</Button>
            </div>
          </div>

          {result?.ok && (
            <div className="p-3 rounded-card mt-3" style={{ background: '#dcfce7', color: '#166534', fontSize: 13 }}>
              ✓ E-mail odeslán na <strong>{result.email}</strong> ({langLabel(result.lang)}). Najdete ho v záložce „Zaslané maily“.
              {result.warnings?.length > 0 && <div style={{ color: '#92400e', marginTop: 6 }}>Nepřegenerovaly se: {result.warnings.join(', ')}</div>}
            </div>
          )}
        </Card>
      )}
    </div>
  )
}
