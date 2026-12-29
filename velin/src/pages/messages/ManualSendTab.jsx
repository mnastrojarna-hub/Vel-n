import { useState, useEffect, useRef, useMemo } from 'react'
import { supabase } from '../../lib/supabase'
import { debugAction, debugLog, debugError } from '../../lib/debugLog'
import { useDebugMode } from '../../hooks/useDebugMode'
import { useIsMobile } from '../../hooks/useIsMobile'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import { LoadError } from '../../components/ui/States'
import RadioOption from './RadioOption'
import ManualSendPreview from './ManualSendPreview'
import ManualSendMobile from './ManualSendMobile'
import { BulkSegmentSelector, SingleCustomerField } from './CustomerSearchField'
import { CHANNEL_LABELS, CHAR_LIMITS, calcSmsSegments, extractVariables, likeTerm, replaceVariables } from './messageHelpers'
import { loadRecipients } from './recipients'
import { edgeErr } from './edgeErr'
import { ask } from '../../lib/ask'
import { once } from '../sos/once'

export default function ManualSendTab({ channel }) {
  const debugMode = useDebugMode()
  const isMobile = useIsMobile()

  // Send type: 'single' | 'bulk'
  const [sendType, setSendType] = useState('single')

  // Customer search + selection (single mode)
  const [customerSearch, setCustomerSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [customers, setCustomers] = useState([])
  const [loadingCustomers, setLoadingCustomers] = useState(false)
  const [customersErr, setCustomersErr] = useState(null)
  const [selectedCustomer, setSelectedCustomer] = useState(null)
  const searchTimer = useRef(null)

  // Bulk mode state
  const [isAd, setIsAd] = useState(true)   // reklama = jen se souhlasem (výchozí); provozní sdělení = všichni
  const [bulkSegment, setBulkSegment] = useState('all')
  const [bulkCountry, setBulkCountry] = useState('')
  const [bulkLanguage, setBulkLanguage] = useState('')
  const [bulkRecipientCount, setBulkRecipientCount] = useState(0)
  const [bulkCountLoading, setBulkCountLoading] = useState(false)
  const [bulkCountErr, setBulkCountErr] = useState(null)
  const countRun = useRef(0)   // starší počítání nesmí přepsat novější skupinu

  // Mode: 'template' | 'custom'
  const [mode, setMode] = useState('custom')

  // Templates
  const [templates, setTemplates] = useState([])
  const [templatesErr, setTemplatesErr] = useState(null)
  const [selectedTemplateId, setSelectedTemplateId] = useState('')
  const [templateVars, setTemplateVars] = useState({})

  // Custom text
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')

  // Send state
  const [sending, setSending] = useState(false)
  const [result, setResult] = useState(null)

  // Load templates on channel change
  useEffect(() => {
    loadTemplates()
    resetForm()
  }, [channel])

  // Count bulk recipients when segment/filters change
  useEffect(() => {
    if (sendType === 'bulk') countBulkRecipients()
  }, [bulkSegment, bulkCountry, bulkLanguage, sendType, channel, isAd])

  async function countBulkRecipients() {
    const run = ++countRun.current
    setBulkCountLoading(true); setBulkCountErr(null)
    try {
      const list = await loadRecipients({ channel, segment: bulkSegment, country: bulkCountry, language: bulkLanguage, marketing: isAd })
      if (run === countRun.current) setBulkRecipientCount(list.length)
    } catch (e) {
      debugError('ManualSendTab', 'countBulkRecipients', e)
      if (run === countRun.current) { setBulkRecipientCount(0); setBulkCountErr(e) }
    }
    if (run === countRun.current) setBulkCountLoading(false)
  }

  // Debounce customer search (300ms)
  useEffect(() => {
    clearTimeout(searchTimer.current)
    if (!customerSearch.trim()) {
      setDebouncedSearch('')
      setCustomers([])
      return
    }
    searchTimer.current = setTimeout(() => setDebouncedSearch(customerSearch), 300)
    return () => clearTimeout(searchTimer.current)
  }, [customerSearch])

  // Fetch customers on debounced search
  useEffect(() => {
    if (debouncedSearch.trim()) searchCustomers(debouncedSearch)
  }, [debouncedSearch])

  async function searchCustomers(q) {
    setLoadingCustomers(true); setCustomersErr(null)
    try {
      const { data, error } = await debugAction('manualSend.searchCustomers', 'ManualSendTab', () =>
        supabase.from('profiles')
          .select('id, full_name, email, phone')
          .or(`full_name.ilike.%${likeTerm(q)}%,email.ilike.%${likeTerm(q)}%,phone.ilike.%${likeTerm(q)}%`)
          .order('full_name')
          .limit(20)
      )
      if (error) throw error
      setCustomers(data || [])
    } catch (e) {
      debugError('ManualSendTab', 'searchCustomers', e)
      setCustomers([]); setCustomersErr(e)
    }
    setLoadingCustomers(false)
  }

  async function loadTemplates() {
    try {
      const { data, error } = await debugAction('manualSend.loadTemplates', 'ManualSendTab', () =>
        supabase.from('message_templates')
          .select('*')
          .eq('channel', channel)
          .eq('is_active', true)
          .order('name')
      )
      if (error) throw error
      setTemplates(data || []); setTemplatesErr(null)
    } catch (e) {
      debugError('ManualSendTab', 'loadTemplates', e)
      setTemplates([]); setTemplatesErr(e)
    }
  }

  function resetForm() {
    setSendType('single')
    setSelectedCustomer(null)
    setCustomerSearch('')
    setCustomers([])
    setIsAd(true)
    setBulkSegment('all')
    setBulkCountry('')
    setBulkLanguage('')
    setBulkRecipientCount(0)
    setMode('custom')
    setSelectedTemplateId('')
    setTemplateVars({})
    setSubject('')
    setBody('')
    setResult(null)
  }

  function selectCustomer(c) {
    setSelectedCustomer(c)
    setCustomerSearch('')
    setCustomers([])
  }

  function clearCustomer() {
    setSelectedCustomer(null)
    setCustomerSearch('')
  }

  // Selected template object
  const selectedTemplate = templates.find(t => t.id === selectedTemplateId) || null

  // Variables from selected template
  const templateText = selectedTemplate?.body_template || selectedTemplate?.content || ''
  const templateVariables = useMemo(() => extractVariables(templateText), [templateText])

  // Live preview of template with variables filled in
  const templatePreview = useMemo(() => replaceVariables(templateText, templateVars), [templateText, templateVars])
  function pickTemplate(id) {
    const tpl = templates.find(t => t.id === id)
    setSelectedTemplateId(id); setTemplateVars({})
    if (channel === 'email' && tpl) setSubject(tpl.subject_template || tpl.subject || '')
  }

  // Text, který se odešle
  const finalText = mode === 'template' ? templatePreview : body

  // SMS segment calculation
  const smsInfo = channel === 'sms' ? calcSmsSegments(finalText) : null

  // Validation
  const recipientValid = sendType === 'bulk'
    ? bulkRecipientCount > 0
    : selectedCustomer && (channel === 'email' ? !!selectedCustomer.email : !!selectedCustomer.phone)
  const contentValid = mode === 'template'
    ? !!selectedTemplate && templatePreview.trim().length > 0
    : body.trim().length > 0
  const emailSubjectValid = channel !== 'email' || subject.trim().length > 0
  const canSend = recipientValid && contentValid && emailSubjectValid && !sending

  // Recipient missing field warning
  const recipientWarning = sendType === 'single' && selectedCustomer && !recipientValid
    ? (channel === 'email' ? 'Zákazník nemá e-mail' : 'Zákazník nemá telefonní číslo')
    : null

  // E-mail ze zdejší šablony jde jako hotový text: server (send-email) zná podle kódu jen šablony z Dokumentů.
  const payloadFor = (c) => ({
    channel,
    to: channel === 'email' ? c.email : c.phone,
    customer_id: c.id,
    subject: channel === 'email' ? subject : undefined,
    template_slug: mode === 'template' && selectedTemplate ? selectedTemplate.slug || selectedTemplate.name : undefined,
    template_vars: mode === 'template' ? templateVars : undefined,
    raw_body: mode === 'custom' ? body.trim() : channel === 'email' ? finalText : undefined,
    body: finalText,
  })
  const fnName = channel === 'email' ? 'send-email' : 'send-message'

  async function sendBulk() {
    const recipients = await loadRecipients({ channel, segment: bulkSegment, country: bulkCountry, language: bulkLanguage, marketing: isAd })
    let sentOk = 0, sentFail = 0, lastErr = null
    for (const r of recipients) {
      const payload = payloadFor(r)
      if (!payload.to) { sentFail++; continue }
      try {
        const { data, error } = await supabase.functions.invoke(fnName, { body: payload })
        if (error || data?.success === false) { sentFail++; lastErr = error || data } else sentOk++
      } catch (e) { sentFail++; lastErr = e }
    }
    if (lastErr) debugError('ManualSendTab', 'sendBulk', lastErr)
    return { ok: sentFail === 0, all: sentOk === 0 && sentFail > 0, msg: `Hromadné odeslání — odesláno: ${sentOk}, nepodařilo se: ${sentFail}` }
  }

  const handleSend = () => once('zpravy-odeslat', async () => {
    if (!canSend) return
    // Hromadné odeslání se před spuštěním potvrzuje
    if (sendType === 'bulk' && !(await ask(`Opravdu odeslat ${CHANNEL_LABELS[channel]} zprávu ${bulkRecipientCount} příjemcům?${isAd ? '' : '\nJde o provozní sdělení — odejde i zákazníkům bez souhlasu s marketingem. Reklama tak odejít nesmí.'}`, { title: 'Hromadné odeslání', confirmLabel: 'Odeslat' }))) return

    setSending(true)
    setResult(null)
    try {
      if (sendType === 'bulk') {
        const res = await sendBulk()
        setResult(res)
        if (res.all) { setSending(false); return }   // neodešlo nic → rozepsaná zpráva zůstane
      } else {
        const payload = payloadFor(selectedCustomer)
        debugLog('ManualSendTab', 'handleSend', payload)
        const { data, error } = await debugAction('manualSend.invoke', 'ManualSendTab', () =>
          supabase.functions.invoke(fnName, { body: payload })
        , payload)
        if (error) throw error
        if (data?.success === false) throw new Error(data.error || '')
        setResult({ ok: true, msg: 'Zpráva odeslána!' })
      }

      // Reset form after success
      setSelectedCustomer(null)
      setCustomerSearch('')
      setMode('custom')
      setSelectedTemplateId('')
      setTemplateVars({})
      setSubject('')
      setBody('')
    } catch (e) {
      debugError('ManualSendTab', 'handleSend', e)
      setResult({ ok: false, msg: await edgeErr(e, 'Zprávu se nepodařilo odeslat.') })
    }
    setSending(false)
  })

  // Telefon/tablet (≤ 1023 px): vlastní rozvržení nad stejným stavem a odesíláním; desktop níže beze změny
  if (isMobile) {
    return (
      <ManualSendMobile
        channel={channel} debugMode={debugMode} sendType={sendType} setSendType={setSendType}
        bulk={{ isAd, setIsAd, bulkSegment, setBulkSegment, bulkCountry, setBulkCountry, bulkLanguage, setBulkLanguage, bulkCountLoading, bulkRecipientCount, bulkCountErr, onRetryCount: countBulkRecipients }}
        single={{ selectedCustomer, clearCustomer, customerSearch, setCustomerSearch, customers, loadingCustomers, customersErr, selectCustomer, recipientWarning }}
        mode={mode} setMode={setMode} templates={templates} templatesErr={templatesErr} onRetryTemplates={loadTemplates}
        selectedTemplateId={selectedTemplateId} pickTemplate={pickTemplate}
        templateVariables={templateVariables} templateVars={templateVars} setTemplateVars={setTemplateVars}
        subject={subject} setSubject={setSubject} body={body} setBody={setBody}
        finalText={finalText} smsInfo={smsInfo} canSend={canSend} sending={sending} result={result} onSend={handleSend}
        diag={{ selectedCustomer, recipientValid, contentValid }}
      />
    )
  }

  return (
    <Card>
      <h2 className="text-sm font-extrabold uppercase tracking-wide mb-5" style={{ color: '#1a2e22' }}>
        Ruční odeslání — {CHANNEL_LABELS[channel]}
      </h2>

      <div className="flex gap-6" style={{ flexWrap: 'wrap' }}>
        {/* LEFT: Formulář */}
        <div className="flex-1 space-y-4" style={{ minWidth: 340, maxWidth: 560 }}>

          {/* 0. Typ odeslání: Jednotlivé / Hromadné */}
          <div>
            <label className="block text-sm font-extrabold uppercase tracking-wide mb-2" style={{ color: '#1a2e22' }}>
              Typ odeslání
            </label>
            <div className="flex gap-3">
              <RadioOption
                checked={sendType === 'single'}
                onChange={() => setSendType('single')}
                label="Jednotlivé"
              />
              <RadioOption
                checked={sendType === 'bulk'}
                onChange={() => setSendType('bulk')}
                label="Hromadné"
              />
            </div>
          </div>

          {sendType === 'bulk' ? (
            <BulkSegmentSelector isAd={isAd} setIsAd={setIsAd} bulkSegment={bulkSegment} setBulkSegment={setBulkSegment} bulkCountry={bulkCountry} setBulkCountry={setBulkCountry} bulkLanguage={bulkLanguage} setBulkLanguage={setBulkLanguage} bulkCountLoading={bulkCountLoading} bulkRecipientCount={bulkRecipientCount} bulkCountErr={bulkCountErr} onRetryCount={countBulkRecipients} />
          ) : (
            <SingleCustomerField selectedCustomer={selectedCustomer} clearCustomer={clearCustomer} customerSearch={customerSearch} setCustomerSearch={setCustomerSearch} customers={customers} loadingCustomers={loadingCustomers} customersErr={customersErr} selectCustomer={selectCustomer} recipientWarning={recipientWarning} />
          )}

          {/* 2. Způsob */}
          <div>
            <label className="block text-sm font-extrabold uppercase tracking-wide mb-2" style={{ color: '#1a2e22' }}>
              Způsob
            </label>
            <div className="flex gap-3">
              <RadioOption
                checked={mode === 'template'}
                onChange={() => setMode('template')}
                label="Použít šablonu"
                disabled={templates.length === 0}
              />
              <RadioOption
                checked={mode === 'custom'}
                onChange={() => setMode('custom')}
                label="Vlastní text"
              />
            </div>
          </div>
          <LoadError error={templatesErr} onRetry={loadTemplates} what="šablony" />

          {channel === 'email' && (
            <div>
              <label className="block text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>
                Předmět
              </label>
              <input
                type="text"
                value={subject}
                onChange={e => setSubject(e.target.value)}
                placeholder="Předmět e-mailu…"
                className="w-full rounded-btn text-sm outline-none"
                style={{ padding: '8px 12px', background: '#f1faf7', border: '1px solid #d4e8e0' }}
              />
            </div>
          )}

          {/* 2a. Template mode */}
          {mode === 'template' && (
            <div className="space-y-3">
              <div>
                <label className="block text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>
                  Šablona
                </label>
                <select
                  value={selectedTemplateId}
                  onChange={e => pickTemplate(e.target.value)}
                  className="w-full rounded-btn text-sm outline-none cursor-pointer"
                  style={{ padding: '8px 12px', background: '#f1faf7', border: '1px solid #d4e8e0', color: '#1a2e22' }}
                >
                  <option value="">— Vyberte šablonu —</option>
                  {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </div>

              {/* Template variable fields */}
              {templateVariables.length > 0 && (
                <div className="space-y-2">
                  <div className="text-sm font-extrabold uppercase tracking-wide" style={{ color: '#1a2e22' }}>
                    Proměnné
                  </div>
                  {templateVariables.map(v => (
                    <div key={v}>
                      <label className="block text-sm font-bold mb-0.5" style={{ color: '#1a2e22' }}>
                        {`{{${v}}}`}
                      </label>
                      <input
                        type="text"
                        value={templateVars[v] || ''}
                        onChange={e => setTemplateVars(prev => ({ ...prev, [v]: e.target.value }))}
                        placeholder={`Hodnota pro ${v}…`}
                        className="w-full rounded-btn text-sm outline-none"
                        style={{ padding: '6px 10px', background: '#f1faf7', border: '1px solid #d4e8e0' }}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 2b. Custom mode */}
          {mode === 'custom' && (
            <div className="space-y-3">
              <div>
                <label className="block text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>
                  Zpráva
                </label>
                <textarea
                  value={body}
                  onChange={e => setBody(e.target.value)}
                  placeholder={`Napište ${CHANNEL_LABELS[channel]} zprávu…`}
                  className="w-full rounded-btn text-sm outline-none"
                  style={{ padding: '8px 12px', background: '#f1faf7', border: '1px solid #d4e8e0', minHeight: 140, resize: 'vertical' }}
                  maxLength={channel === 'email' ? undefined : CHAR_LIMITS[channel] || undefined}
                />
                {channel !== 'email' && (
                  <div className="flex justify-between mt-1" style={{ fontSize: 11, color: '#1a2e22' }}>
                    <span>{body.length} / {CHAR_LIMITS[channel]} znaků</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 3. Odeslat */}
          <div className="flex items-center gap-3 pt-2">
            <Button green onClick={handleSend} disabled={!canSend}>
              {sending ? 'Odesílám…' : sendType === 'bulk' ? `Hromadně odeslat (${bulkRecipientCount})` : `Odeslat ${CHANNEL_LABELS[channel]}`}
            </Button>
            {result && (
              <Badge
                label={result.msg}
                color={result.ok ? '#1a6a18' : '#991b1b'}
                bg={result.ok ? '#dcfce7' : '#fee2e2'}
              />
            )}
          </div>
        </div>

        {/* RIGHT: Náhled */}
        <ManualSendPreview channel={channel} finalText={finalText} subject={subject} smsInfo={smsInfo} />
      </div>

      {/* DIAGNOSTIKA */}
      {debugMode && (
        <div className="mt-4 p-3 rounded-card" style={{ background: '#fffbeb', border: '1px solid #fbbf24', fontSize: 13, fontFamily: 'monospace', color: '#78350f' }}>
          <strong>DIAGNOSTIKA ManualSendTab ({channel})</strong><br/>
          <div>customer: {selectedCustomer ? `${selectedCustomer.full_name} (${selectedCustomer.id?.slice(-8)})` : 'žádný'}</div>
          <div>mode: {mode}, template: {selectedTemplateId || '—'}, vars: {JSON.stringify(templateVars)}</div>
          <div>canSend: {String(canSend)}, recipientValid: {String(recipientValid)}, contentValid: {String(contentValid)}</div>
        </div>
      )}
    </Card>
  )
}

