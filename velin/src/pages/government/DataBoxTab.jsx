/**
 * DataBoxTab — Datová schránka
 * Konfigurace DS ID + odeslání schválených výkazů z flexi_reports
 */
import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import { debugAction } from '../../lib/debugLog'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import { Table, TRow, TH, TD } from '../../components/ui/Table'
import Modal from '../../components/ui/Modal'
import { staffErr } from '../../lib/staffError'
import { Loading, LoadError } from '../../components/ui/States'
import { Note, must } from '../finance/financeUi'

const REPORT_LABELS = {
  vat_return: 'Přiznání k DPH',
  income_tax: 'Daňové přiznání',
  balance_sheet: 'Rozvaha',
  profit_loss: 'Výsledovka',
  ossz: 'Přehled OSSZ',
  vzp: 'Přehled VZP',
  cash_flow: 'Výkaz cash flow',
  accounting_closing: 'Účetní uzávěrka',
}

const RECIPIENT_LABELS = {
  vat_return: 'Finanční úřad',
  income_tax: 'Finanční úřad',
  balance_sheet: 'Finanční úřad',
  profit_loss: 'Finanční úřad',
  ossz: 'ČSSZ',
  vzp: 'VZP',
}

export default function DataBoxTab() {
  const [dsId, setDsId] = useState('')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(null)
  const [cfgErr, setCfgErr] = useState(null)
  const [reportsErr, setReportsErr] = useState(null)
  const [loaded, setLoaded] = useState(false)
  const [reports, setReports] = useState([])
  const [submittedReports, setSubmittedReports] = useState([])
  const [loadingReports, setLoadingReports] = useState(true)
  const [sending, setSending] = useState(null)
  const [error, setError] = useState(null)
  const [confirmReport, setConfirmReport] = useState(null)
  const [result, setResult] = useState(null)

  useEffect(() => { load(); loadReports() }, [])

  async function load() {
    setCfgErr(null)
    try {
      const row = await must(supabase.from('cms_variables').select('value').eq('key', 'datove_schranky_id').maybeSingle())
      if (row) setDsId(row.value || '')
      setLoaded(true)
    } catch (e) { setCfgErr(e) }
  }

  async function loadReports() {
    setLoadingReports(true); setReportsErr(null)
    try {
      const [approved, submitted] = await Promise.all([
        must(supabase.from('flexi_reports').select('*').eq('status', 'approved').order('year', { ascending: false })),
        must(supabase.from('flexi_reports').select('*').eq('status', 'submitted').order('submitted_at', { ascending: false }).limit(20)),
      ])
      setReports(approved || [])
      setSubmittedReports(submitted || [])
    } catch (e) { setReportsErr(e) }
    setLoadingReports(false)
  }

  async function save() {
    setSaving(true); setSaved(null)
    try {
      const existing = await must(supabase.from('cms_variables').select('id').eq('key', 'datove_schranky_id').maybeSingle())
      if (existing) {
        await must(debugAction('dataBox.update', 'DataBoxTab', () =>
          supabase.from('cms_variables').update({ value: dsId }).eq('id', existing.id)
        , { key: 'datove_schranky_id', value: dsId }))
      } else {
        await must(debugAction('dataBox.create', 'DataBoxTab', () =>
          supabase.from('cms_variables').insert({ key: 'datove_schranky_id', value: dsId, category: 'general' })
        , { key: 'datove_schranky_id', value: dsId }))
      }
      setSaved({ kind: 'ok', text: 'Uloženo.' })
    } catch (e) { setSaved({ kind: 'error', text: staffErr(e, 'ID datové schránky se neuložilo. Zkuste to znovu.') }) }
    setSaving(false)
  }

  async function handleSend(report) {
    setSending(report.id); setError(null); setResult(null)
    try {
      const { data, error: fnErr } = await supabase.functions.invoke('datová-schránka', {
        body: { report_id: report.id },
      })
      if (fnErr) throw fnErr
      if (data?.error) throw new Error(staffErr(data))
      setResult(data)
      await loadReports()
    } catch (e) {
      setError(staffErr(e, 'Výkaz se nepodařilo odeslat.'))
    }
    setSending(null); setConfirmReport(null)
  }

  const fmt = (d) => d ? new Date(d).toLocaleString('cs-CZ') : '—'

  return (
    <div>
      {/* DS configuration */}
      <Card className="mb-4">
        <div className="text-sm font-bold mb-3" style={{ color: '#0f1a14' }}>Nastavení datové schránky</div>
        {cfgErr && <LoadError error={cfgErr} what="nastavení" onRetry={load} />}
        {loaded && (
          <div className="flex items-end gap-3">
            <div className="flex-1">
              <label className="block text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>ID datové schránky</label>
              <input value={dsId} onChange={e => setDsId(e.target.value)}
                className="w-full rounded-btn text-sm outline-none"
                style={{ padding: '8px 12px', background: '#f1faf7', border: '1px solid #d4e8e0' }}
                placeholder="např. abc1234" />
            </div>
            <Button green onClick={save} disabled={saving}>{saving ? 'Ukládám…' : 'Uložit'}</Button>
          </div>
        )}
        {saved && <div className="mt-3"><Note kind={saved.kind} onClose={() => setSaved(null)}>{saved.text}</Note></div>}
      </Card>

      {error && <Note onClose={() => setError(null)}>{error}</Note>}

      {result && (
        <Card className="mb-4" style={{ background: '#dcfce7' }}>
          <div className="text-sm font-bold" style={{ color: '#1a8a18' }}>
            {result.method === 'api' ? 'Odesláno přes ISDS' : 'Připraveno k ručnímu odeslání'}
          </div>
          <div className="text-sm mt-1" style={{ color: '#166534' }}>
            Příjemce: {result.recipient} | ID: {result.message_id}
          </div>
          {result.instructions && (
            <div className="text-sm mt-1" style={{ color: '#92400e' }}>{result.instructions}</div>
          )}
          <button onClick={() => setResult(null)} className="text-sm mt-2 underline cursor-pointer max-lg:py-2 max-lg:pr-3" style={{ color: '#166534', background: 'none', border: 'none' }}>Zavřít</button>
        </Card>
      )}

      {/* Approved reports ready to send */}
      <Card className="mb-4">
        <h3 className="text-sm font-extrabold uppercase tracking-wide mb-3" style={{ color: '#1a2e22' }}>
          Schválené výkazy k odeslání
        </h3>
        {loadingReports ? <Loading compact /> : reportsErr ? <LoadError error={reportsErr} what="výkazy" onRetry={loadReports} /> : reports.length === 0 ? (
          <p className="text-sm py-2" style={{ color: '#6b7280' }}>Žádné schválené výkazy. Schvalte je nejdřív v záložce Výkazy a přiznání.</p>
        ) : (
          <Table stack>
            <thead>
              <TRow header>
                <TH>Výkaz</TH>
                <TH>Období</TH>
                <TH>Příjemce</TH>
                <TH>Akce</TH>
              </TRow>
            </thead>
            <tbody>
              {reports.map(r => (
                <TRow key={r.id}>
                  <TD><span className="font-bold text-sm">{REPORT_LABELS[r.report_type] || r.report_type}</span></TD>
                  <TD>{r.quarter ? `Q${r.quarter} ${r.year}` : r.year}</TD>
                  <TD><span className="text-sm" style={{ color: '#6b7280' }}>{RECIPIENT_LABELS[r.report_type] || '—'}</span></TD>
                  <TD>
                    <button onClick={() => setConfirmReport(r)}
                      disabled={sending === r.id}
                      className="rounded-btn text-xs font-bold cursor-pointer max-lg:!py-2.5 max-lg:!px-4"
                      style={{ padding: '4px 12px', background: '#2563eb', border: 'none', color: '#fff' }}>
                      {sending === r.id ? 'Odesílám…' : 'Odeslat datovkou'}
                    </button>
                  </TD>
                </TRow>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      {/* Submitted reports history */}
      {submittedReports.length > 0 && (
        <Card>
          <h3 className="text-sm font-extrabold uppercase tracking-wide mb-3" style={{ color: '#1a2e22' }}>
            Odeslané výkazy
          </h3>
          <Table stack>
            <thead>
              <TRow header>
                <TH>Výkaz</TH>
                <TH>Období</TH>
                <TH>Odesláno</TH>
                <TH>ID zprávy</TH>
              </TRow>
            </thead>
            <tbody>
              {submittedReports.map(r => (
                <TRow key={r.id}>
                  <TD><span className="font-bold text-sm">{REPORT_LABELS[r.report_type] || r.report_type}</span></TD>
                  <TD>{r.quarter ? `Q${r.quarter} ${r.year}` : r.year}</TD>
                  <TD><span className="text-sm" style={{ color: '#6b7280' }}>{fmt(r.submitted_at)}</span></TD>
                  <TD><span className="text-sm font-mono" style={{ color: '#6b7280' }}>{r.datova_schranka_message_id || '—'}</span></TD>
                </TRow>
              ))}
            </tbody>
          </Table>
        </Card>
      )}

      {/* Confirmation dialog */}
      {confirmReport && (
        <Modal open title="Odeslat datovou schránkou" onClose={() => setConfirmReport(null)}>
          <div className="text-sm mb-4" style={{ color: '#1a2e22' }}>
            <p className="font-bold mb-2">Odeslat {REPORT_LABELS[confirmReport.report_type]} za {confirmReport.quarter ? `Q${confirmReport.quarter} ` : ''}{confirmReport.year}?</p>
            <p>Příjemce: <strong>{RECIPIENT_LABELS[confirmReport.report_type] || '—'}</strong></p>
            <p className="mt-2 p-2 rounded-lg" style={{ background: '#fef3c7', color: '#92400e' }}>
              Tato akce je nevratná. Výkaz bude odeslán přes datovou schránku.
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setConfirmReport(null)}>Zrušit</Button>
            <Button green onClick={() => handleSend(confirmReport)} disabled={!!sending}>
              {sending ? 'Odesílám…' : 'Odeslat'}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  )
}
