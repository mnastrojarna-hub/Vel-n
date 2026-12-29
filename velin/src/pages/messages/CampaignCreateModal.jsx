import { useState, useEffect, useMemo, useRef } from 'react'
import { supabase } from '../../lib/supabase'
import { debugAction, debugLog, debugError } from '../../lib/debugLog'
import Modal from '../../components/ui/Modal'
import Button from '../../components/ui/Button'
import { LoadError } from '../../components/ui/States'
import { CampaignStep2, CampaignStep3, CampaignStep4 } from './CampaignSteps'
import { useIsMobile } from '../../hooks/useIsMobile'
import { CampaignsMobileStep2, CampaignsMobileStep3, CampaignsMobileStep4 } from './CampaignsMobileSteps'
import { CampaignsMobileStepper, CampaignsMobileFooter } from './CampaignsMobileWizard'
import { SMS_PRICE, WA_PRICE, calcSmsSegments, extractVariables, replaceVariables } from './messageHelpers'
import { loadRecipients } from './recipients'
import { tell } from '../../lib/ask'
import { staffErr } from '../../lib/staffError'
import { czk } from '../../lib/format'
import { once } from '../sos/once'

const STEP_LABELS = ['Základní info', 'Příjemci', 'Náhled', 'Odeslání']

export default function CampaignCreateModal({ scheduleOn = false, open, channel, onClose, onCreated }) {
  const isMobile = useIsMobile()
  const [step, setStep] = useState(1)
  const [name, setName] = useState('')
  const [templateId, setTemplateId] = useState('')
  const [segment, setSegment] = useState('all')
  const [filterCountry, setFilterCountry] = useState('')
  const [filterLanguage, setFilterLanguage] = useState('')
  const [recipientCount, setRecipientCount] = useState(0)
  const [recipientCountLoading, setRecipientCountLoading] = useState(false)
  const [countErr, setCountErr] = useState(null)
  const countRun = useRef(0)   // starší počítání nesmí přepsat novější skupinu
  const [templateVars, setTemplateVars] = useState({})
  const [scheduleMode, setScheduleMode] = useState('now')
  const [scheduledAt, setScheduledAt] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [sending, setSending] = useState(false)
  const [templates, setTemplates] = useState([])
  const [sampleRecipients, setSampleRecipients] = useState([])
  const [templatesErr, setTemplatesErr] = useState(null)

  // Load marketing templates on mount/channel change
  const loadTemplates = () => {
    supabase.from('message_templates')
      .select('*')
      .eq('channel', channel)
      .eq('is_marketing', true)
      .eq('is_active', true)
      .order('name')
      .then(({ data, error }) => { setTemplates(data || []); setTemplatesErr(error || null) })
  }
  useEffect(() => { if (open) loadTemplates() }, [channel, open])

  // Count recipients on segment/filter change
  useEffect(() => {
    if (!open) return
    countRecipients()
  }, [segment, filterCountry, filterLanguage, open, channel])

  // Reset on open
  useEffect(() => {
    if (open) {
      setStep(1)
      setName('')
      setTemplateId('')
      setSegment('all')
      setFilterCountry('')
      setFilterLanguage('')
      setRecipientCount(0)
      setTemplateVars({})
      setScheduleMode('now')
      setScheduledAt('')
      setConfirmed(false)
      setSending(false)
      setSampleRecipients([])
    }
  }, [open])

  const selectedTemplate = templates.find(t => t.id === templateId) || null
  const templateBody = selectedTemplate?.body_template || selectedTemplate?.content || ''
  const variables = useMemo(() => extractVariables(templateBody), [templateBody])
  const previewText = useMemo(() => replaceVariables(templateBody, templateVars), [templateBody, templateVars])

  // Stejná pravidla jako server při odeslání (skupina, souhlas s marketingem i s kanálem) — číslo = kolik zpráv odejde
  async function countRecipients() {
    const run = ++countRun.current
    setRecipientCountLoading(true); setCountErr(null)
    try {
      const list = await debugAction('campaignCreate.countRecipients', 'CampaignCreateModal', () =>
        loadRecipients({ channel, segment, country: filterCountry, language: filterLanguage, marketing: true }))
      if (run !== countRun.current) return
      setRecipientCount(list.length)
      setSampleRecipients(list.slice(0, 5))
    } catch (e) {
      debugError('CampaignCreateModal', 'countRecipients', e)
      if (run !== countRun.current) return
      setRecipientCount(0); setSampleRecipients([]); setCountErr(e)
    }
    setRecipientCountLoading(false)
  }

  // Validation per step
  const step1Valid = name.trim() && templateId
  const step2Valid = segment && recipientCount > 0
  const step3Valid = variables.length === 0 || variables.every(v => templateVars[v]?.trim())
  const step4Valid = confirmed && (scheduleMode === 'now' || new Date(scheduledAt) > new Date())   // jen termín v budoucnu

  function canNext() {
    if (step === 1) return step1Valid
    if (step === 2) return step2Valid
    if (step === 3) return step3Valid
    return false
  }

  // Price estimation
  function estimatePrice() {
    if (channel === 'sms') {
      const { segments } = calcSmsSegments(previewText)
      const totalSms = segments * recipientCount
      const price = totalSms * SMS_PRICE
      return `${segments} SMS × ${recipientCount} příjemců = ${totalSms} SMS ≈ ${czk(price, { round: true })}`
    }
    if (channel === 'whatsapp') {
      const price = recipientCount * WA_PRICE
      return `${recipientCount} zpráv ≈ ${czk(price, { round: true })}`
    }
    return `${recipientCount} e-mailů`
  }

  const handleSubmit = (asDraft = false) => once('kampan-odeslat', async () => {
    setSending(true)
    try {
      const segFilter = {}
      if (filterCountry) segFilter.country = filterCountry
      if (filterLanguage) segFilter.language = filterLanguage

      const payload = {
        name: name.trim(),
        channel,
        template_id: templateId,
        segment,
        segment_filter: Object.keys(segFilter).length > 0 ? segFilter : null,
        template_vars: Object.keys(templateVars).length > 0 ? templateVars : null,
        total_recipients: recipientCount,
        sent_count: 0,
        failed_count: 0,
        status: asDraft ? 'draft' : (scheduleMode === 'scheduled' ? 'scheduled' : 'draft'),
        scheduled_at: scheduleMode === 'scheduled' && !asDraft ? new Date(scheduledAt).toISOString() : null,   // místní čas → okamžik (dřív se uložil jako UTC, o 1–2 h jinak)
      }

      debugLog('CampaignCreateModal', 'submit', payload)

      const { data, error } = await debugAction('campaignCreate.insert', 'CampaignCreateModal', () =>
        supabase.from('broadcast_campaigns').insert(payload).select().single()
      )
      if (error) throw error

      // If sending now (not draft, not scheduled), invoke edge function
      if (!asDraft && scheduleMode === 'now') {
        const { error: sendErr } = await supabase.functions.invoke('send-broadcast', {
          body: { campaign_id: data.id }
        })
        if (sendErr) {
          // Velká rozesílka může odpovídat déle, než prohlížeč čeká → netvrdit ani „odesláno“, ani „neodešlo nic“.
          debugError('CampaignCreateModal', 'send-broadcast', sendErr)
          onClose(); onCreated()
          await tell('Kampaň je založená, ale server její odeslání nepotvrdil. Podívejte se do seznamu kampaní, kolik zpráv odešlo, než ji zkusíte poslat znovu.', { title: 'Odeslání kampaně', danger: true })
          return
        }
      }

      onClose()
      onCreated()
      await tell(asDraft ? 'Kampaň uložena jako koncept.' : scheduleMode === 'scheduled' ? (scheduleOn ? 'Kampaň je naplánovaná — v daný čas odejde sama.' : 'Kampaň je uložená s termínem. Sama neodejde, automatické odesílání je vypnuté.') : 'Kampaň odeslána!', { title: 'Kampaň' })
    } catch (e) {
      debugError('CampaignCreateModal', 'submit', e)
      await tell('Chyba: ' + staffErr(e, 'Nepodařilo se vytvořit kampaň'), { title: 'Kampaň', danger: true })
    } finally { setSending(false) }
  })

  if (!open) return null

  // Telefon/tablet: kroky 2–4, ukazatel kroků i tlačítka v mobilním rozvržení (stejné props a akce).
  const Step2 = isMobile ? CampaignsMobileStep2 : CampaignStep2
  const Step3 = isMobile ? CampaignsMobileStep3 : CampaignStep3
  const Step4 = isMobile ? CampaignsMobileStep4 : CampaignStep4
  const fieldH = isMobile ? 44 : undefined

  return (
    <Modal open title="Nová kampaň" onClose={onClose} wide>
      {/* Stepper */}
      {isMobile ? <CampaignsMobileStepper step={step} /> : (
      <div className="flex items-center justify-center gap-2 mb-6">
        {STEP_LABELS.map((label, i) => {
          const num = i + 1
          const isActive = step === num
          const isDone = step > num
          return (
            <div key={num} className="flex items-center gap-2">
              {i > 0 && (
                <div style={{ width: 32, height: 2, background: isDone ? '#1a8a18' : '#d1d5db' }} />
              )}
              <div className="flex items-center gap-1.5">
                <div
                  className="flex items-center justify-center font-bold text-sm"
                  style={{
                    width: 32, height: 32, borderRadius: '50%',
                    background: isDone ? '#1a8a18' : isActive ? '#74FB71' : '#f3f4f6',
                    color: isDone ? '#fff' : isActive ? '#0f1a14' : '#9ca3af',
                    border: isActive ? '2px solid #1a8a18' : '2px solid transparent',
                  }}
                >
                  {isDone ? '✓' : num}
                </div>
                <span
                  className="text-sm font-bold hidden sm:inline"
                  style={{ color: isActive ? '#0f1a14' : isDone ? '#1a8a18' : '#9ca3af', whiteSpace: 'nowrap' }}
                >
                  {label}
                </span>
              </div>
            </div>
          )
        })}
      </div>
      )}

      {/* Step 1 — Základní info */}
      {step === 1 && (
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>
              Název kampaně *
            </label>
            <input
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="Např. Zahájení sezóny 2026"
              className="w-full rounded-btn text-sm outline-none"
              style={{ padding: '8px 12px', background: '#f1faf7', border: '1px solid #d4e8e0', minHeight: fieldH }}
            />
          </div>

          <div>
            <label className="block text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>
              Šablona *
            </label>
            {templatesErr ? <LoadError error={templatesErr} onRetry={loadTemplates} what="šablony" /> : templates.length === 0 ? (
              <div className="rounded-card" style={{ padding: 16, background: '#fffbeb', border: '1px solid #fbbf24', fontSize: 13, color: '#78350f' }}>
                Nejdřív vytvořte marketingovou šablonu v záložce Šablony.
              </div>
            ) : (
              <select
                value={templateId}
                onChange={e => { setTemplateId(e.target.value); setTemplateVars({}) }}
                className="w-full rounded-btn text-sm outline-none cursor-pointer"
                style={{ padding: '8px 12px', background: '#f1faf7', border: '1px solid #d4e8e0', color: '#1a2e22', minHeight: fieldH }}
              >
                <option value="">— Vyberte šablonu —</option>
                {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            )}
          </div>

          {/* Template preview */}
          {selectedTemplate && (
            <div className="rounded-card" style={{ padding: 12, background: '#f8fcfa', border: '1px solid #d4e8e0', fontFamily: 'monospace', fontSize: isMobile ? 13 : 12, whiteSpace: 'pre-wrap', overflowWrap: isMobile ? 'anywhere' : undefined, maxHeight: 180, overflow: 'auto', color: '#1a2e22' }}>
              {templateBody || '(prázdná šablona)'}
            </div>
          )}
        </div>
      )}

      {step === 2 && (
        <Step2 segment={segment} setSegment={setSegment} filterCountry={filterCountry} setFilterCountry={setFilterCountry} filterLanguage={filterLanguage} setFilterLanguage={setFilterLanguage} recipientCountLoading={recipientCountLoading} recipientCount={recipientCount} countErr={countErr} onRetryCount={countRecipients} channel={channel} />
      )}

      {step === 3 && (
        <Step3 variables={variables} templateVars={templateVars} setTemplateVars={setTemplateVars} previewText={previewText} estimatePrice={estimatePrice} sampleRecipients={sampleRecipients} recipientCount={recipientCount} channel={channel} />
      )}

      {step === 4 && (
        <Step4 scheduleOn={scheduleOn} name={name} channel={channel} selectedTemplate={selectedTemplate} recipientCount={recipientCount} estimatePrice={estimatePrice} scheduleMode={scheduleMode} setScheduleMode={setScheduleMode} scheduledAt={scheduledAt} setScheduledAt={setScheduledAt} confirmed={confirmed} setConfirmed={setConfirmed} />
      )}

      {/* Footer buttons */}
      {isMobile ? (
        <CampaignsMobileFooter step={step} setStep={setStep} canNext={canNext()} step4Valid={step4Valid} sending={sending} scheduleMode={scheduleMode} onSubmit={handleSubmit} recipientCount={recipientCount} recipientCountLoading={recipientCountLoading} countErr={countErr} />
      ) : (
      <div className="flex justify-between items-center mt-6 pt-4" style={{ borderTop: '1px solid #e5e7eb' }}>
        <div>
          {step > 1 && (
            <Button onClick={() => setStep(s => s - 1)}>← Zpět</Button>
          )}
        </div>
        <div className="flex gap-2">
          {step === 4 && (
            <Button onClick={() => handleSubmit(true)} disabled={sending}>
              {sending ? 'Ukládám…' : 'Uložit jako koncept'}
            </Button>
          )}
          {step < 4 ? (
            <Button green onClick={() => setStep(s => s + 1)} disabled={!canNext()}>
              Další →
            </Button>
          ) : (
            <Button
              green
              onClick={() => handleSubmit(false)}
              disabled={!step4Valid || sending}
            >
              {sending ? 'Odesílám…' : scheduleMode === 'scheduled' ? 'Naplánovat' : 'Odeslat'}
            </Button>
          )}
        </div>
      </div>
      )}
    </Modal>
  )
}
