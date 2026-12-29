// Dokumenty → Vygenerované dokumenty: ruční vygenerování dokumentu ze šablony k rezervaci motorky.
import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import Button from '../../components/ui/Button'
import Modal from '../../components/ui/Modal'
import { uploadHtmlAsPdf } from '../../lib/htmlToPdf'
import { withBookingKind } from './bookingKindQuery'
import { loadCompanyInfo, companyDocVars } from '../../lib/company'
import { fillDocVars } from '../../lib/htmlEscape'
import { Loading, LoadError } from '../../components/ui/States'
import { Note, must } from '../finance/financeUi'
import { staffErr } from '../../lib/staffError'

export default function GenerateDocModal({ onClose, onGenerated }) {
  const [templates, setTemplates] = useState([])
  const [bookings, setBookings] = useState([])
  const [selectedTemplate, setSelectedTemplate] = useState('')
  const [selectedBooking, setSelectedBooking] = useState('')
  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [err, setErr] = useState(null)
  const [success, setSuccess] = useState(false)
  const [loadErr, setLoadErr] = useState(null)
  const [tries, setTries] = useState(0)

  useEffect(() => {
    Promise.all([
      supabase.from('document_templates').select('id, name, type, content_html')
        .in('type', ['vop', 'rental_contract', 'handover_protocol']).order('type'),
      // Bez výpůjček výbavy: tenhle ruční generátor plní jen proměnné motorky — smlouvu o nájmu výbavy
      // (gear_rental_contract) generuje edge generate-document (příloha „Smlouva“, Přegenerovat přílohy).
      withBookingKind((withKind) => {
        const q = supabase.from('bookings')
          .select('id, start_date, end_date, total_price, profiles(full_name, email, phone, street, city, zip), motorcycles!moto_id(model, spz)')
          .neq('status', 'cancelled')
        return (withKind ? q.neq('booking_kind', 'gear') : q).order('created_at', { ascending: false }).limit(30)
      }),
    ]).then(([t, b]) => {
      if (t.error || b.error) throw t.error || b.error
      setTemplates(t.data || [])
      setBookings(b.data || [])
    }).catch(setLoadErr).finally(() => setLoading(false))
  }, [tries])

  async function handleGenerate() {
    if (!selectedTemplate || !selectedBooking) return setErr('Vyberte šablonu a rezervaci.')
    setGenerating(true); setErr(null); setSuccess(false)
    try {
      const template = templates.find(t => t.id === selectedTemplate)
      const booking = bookings.find(b => b.id === selectedBooking)
      if (!template || !booking) return setErr('Šablona nebo rezervace nebyla nalezena.')

      await loadCompanyInfo()
      const vars = {
        customer_name: booking.profiles?.full_name || '',
        customer_email: booking.profiles?.email || '',
        customer_phone: booking.profiles?.phone || '',
        customer_address: [booking.profiles?.street, booking.profiles?.city, booking.profiles?.zip].filter(Boolean).join(', ') || '',
        moto_model: booking.motorcycles?.model || '',
        moto_spz: booking.motorcycles?.spz || '',
        start_date: booking.start_date ? new Date(booking.start_date).toLocaleDateString('cs-CZ') : '',
        end_date: booking.end_date ? new Date(booking.end_date).toLocaleDateString('cs-CZ') : '',
        total_price: (booking.total_price || 0).toLocaleString('cs-CZ') + ' Kč',
        booking_number: booking.id?.slice(-8).toUpperCase() || '',
        contract_date: new Date().toLocaleDateString('cs-CZ'),
        ...companyDocVars(), // provozovatel = aktuální app_settings.company_info, jinak OPERATOR
      }

      const filledHtml = fillDocVars(template.content_html || '', vars)

      // Render HTML → PDF v prohlížeči a upload do Storage. Při selhání PDF
      // konverze fallbackuje na .html (uploadHtmlAsPdf vrátí path s odpovídající příponou).
      // Každé vygenerování = NOVÝ soubor (dřív stejná cesta + upsert → nová verze tiše přepsala
      // soubor dříve vystaveného dokumentu téže rezervace; starší řádek pak ukazoval na nový obsah).
      const targetPath = `generated/${template.id}_${selectedBooking}_${Date.now()}.pdf`
      const finalPath = await uploadHtmlAsPdf(supabase, targetPath, filledHtml, {
        filename: `${TYPE_LABELS[template.type] || 'dokument'}.pdf`,
      })

      const { data: { user } } = await supabase.auth.getUser()
      await must(supabase.from('generated_documents').insert({
        template_id: template.id,
        booking_id: selectedBooking,
        customer_id: booking.profiles?.id || null,
        filled_data: vars,
        pdf_path: finalPath,
        generated_by: user?.id,
      }))

      setSuccess(true)
      setTimeout(() => onGenerated(), 1000)
    } catch (e) { setErr(staffErr(e, 'Dokument se nepodařilo vygenerovat. Zkuste to znovu.')) }
    setGenerating(false)
  }

  const TYPE_LABELS = { vop: 'VOP', rental_contract: 'Nájemní smlouva', handover_protocol: 'Předávací protokol' }

  return (
    <Modal open title="Vygenerovat dokument ze šablony" onClose={onClose}>
      {loading ? <Loading compact /> : loadErr ? <LoadError error={loadErr} what="šablony a rezervace" onRetry={() => { setLoadErr(null); setLoading(true); setTries(t => t + 1) }} /> : (
        <div className="space-y-4">
          <div>
            <Label>Šablona (smluvní text) *</Label>
            <select value={selectedTemplate} onChange={e => setSelectedTemplate(e.target.value)}
              className="w-full rounded-btn text-sm outline-none"
              style={{ padding: '8px 12px', background: '#f1faf7', border: '1px solid #d4e8e0' }}>
              <option value="">— Vyberte šablonu —</option>
              {templates.map(t => (
                <option key={t.id} value={t.id}>{TYPE_LABELS[t.type] || t.type} — {t.name}</option>
              ))}
            </select>
          </div>
          <div>
            <Label>Rezervace *</Label>
            <select value={selectedBooking} onChange={e => setSelectedBooking(e.target.value)}
              className="w-full rounded-btn text-sm outline-none"
              style={{ padding: '8px 12px', background: '#f1faf7', border: '1px solid #d4e8e0' }}>
              <option value="">— Vyberte rezervaci —</option>
              {bookings.map(b => (
                <option key={b.id} value={b.id}>
                  {b.profiles?.full_name || '—'} — {b.motorcycles?.model || '—'} ({b.start_date || '—'})
                </option>
              ))}
            </select>
          </div>
        </div>
      )}
      {err && <div className="mt-3"><Note>{err}</Note></div>}
      {success && <p className="text-sm mt-3" style={{ color: '#1a8a18' }}>Dokument úspěšně vygenerován.</p>}
      <div className="flex justify-end gap-3 mt-5">
        <Button onClick={onClose}>Zavřít</Button>
        <Button green onClick={handleGenerate} disabled={generating || !selectedTemplate || !selectedBooking}>
          {generating ? 'Generuji…' : 'Vygenerovat'}
        </Button>
      </div>
    </Modal>
  )
}

function Label({ children }) {
  return <label className="block text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>{children}</label>
}
