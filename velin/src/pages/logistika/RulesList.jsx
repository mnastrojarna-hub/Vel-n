import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import { Table, TRow, TH, TD } from '../../components/ui/Table'
import { Loading, Empty, LoadError } from '../../components/ui/States'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import BulkActionsBar from '../../components/ui/BulkActionsBar'
import { bulkUpdate, bulkDelete } from '../../lib/bulkActions'
import { ask } from '../../lib/ask'
import { dateTimeText, plural } from '../../lib/format'
import { staffErr } from '../../lib/staffError'
import { TAB2, TOUCH_BTNS, CB_ROW } from '../accounting/FinanceBStack'
import { StackSelectAll, StackRowCheck } from '../purchases/EshopStackChecks'
import RuleModal, { TRIGGERS } from './RuleModal'
import { Notice } from './ui'
import { createOrder, kusu, orderNo, sendOrderEmail, supplierEmail } from './orders'

const BADGE = { stock_low: ['#dc2626', '#fee2e2'], interval: ['#2563eb', '#dbeafe'], manual: ['#b45309', '#fef3c7'] }
const when = (r) => r.trigger_type === 'stock_low' ? `při ${r.threshold_quantity ?? 0} ks a méně`
  : r.trigger_type === 'interval' ? `každých ${plural(r.interval_days, 'den', 'dny', 'dní')}` : null
const pravidel = (n) => plural(n, 'pravidlo', 'pravidla', 'pravidel')

// Pravidla objednávání = připravené objednávky (položka, dodavatel, počet). Server je sám nespouští —
// objednávku založí a dodavateli odešle tlačítko „Spustit“.
export default function RulesList() {
  const [rules, setRules] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [edit, setEdit] = useState(null)      // {} = nové
  const [sel, setSel] = useState(new Set())
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(null)

  const load = useCallback(async () => {
    setLoading(true); setError(null)
    const { data, error: e } = await supabase.from('auto_order_rules')
      .select('*, suppliers(name, contact_email, email), inventory(name, sku, stock, min_stock)').order('created_at', { ascending: false })
    if (e) setError(e); else setRules(data || [])
    setLoading(false)
  }, [])
  useEffect(() => { load() }, [load])

  const done = (r, t) => { setMsg(r?.error ? { err: true, t: 'Akce se nepodařila: ' + staffErr(r.error) } : t ? { t } : null); load() }
  const bulk = (fn) => async () => { const r = await fn([...sel]); if (r) { setSel(new Set()); done(r) } }

  async function remove(r) {
    if (!(await ask(`Opravdu smazat pravidlo „${r.inventory?.name || 'bez položky'}“?`, { danger: true, confirmLabel: 'Smazat' }))) return
    done(await supabase.from('auto_order_rules').delete().eq('id', r.id))
  }
  const toggle = async (r) => done(await supabase.from('auto_order_rules').update({ is_active: !r.is_active }).eq('id', r.id))

  // Spustit: založit koncept s jednou položkou a odeslat ho dodavateli
  async function run(rule) {
    setMsg(null)
    const { data: inv, error: ie } = await supabase.from('inventory').select('*').eq('id', rule.inventory_item_id).maybeSingle()
    if (ie || !inv) { setMsg({ err: true, t: ie ? 'Položku se nepodařilo načíst: ' + staffErr(ie) : 'Pravidlo nemá skladovou položku — doplňte ji v úpravě pravidla.' }); return }
    const to = rule.email_override || supplierEmail(rule.suppliers)
    if (!to) { setMsg({ err: true, t: 'Dodavatel nemá vyplněný e-mail — doplňte ho v záložce Dodavatelé.' }); return }
    const qty = rule.order_quantity || (inv.min_stock || 0) * 2 - (inv.stock || 0)
    if (!(qty > 0)) { setMsg({ err: true, t: 'Není co objednat — pravidlo nemá počet kusů a na skladě je dost.' }); return }
    if (!(await ask(`Objednat ${kusu(qty)} „${inv.name}“ a rovnou poslat objednávku na ${to}?`, { confirmLabel: 'Objednat a odeslat' }))) return
    setBusy(rule.id)
    let order
    try {
      order = await createOrder({ supplier_id: rule.supplier_id, notes: rule.notes || `Objednávka podle pravidla: ${inv.name}`, items: [{ inventory_id: inv.id, quantity: qty, unit_price: inv.unit_price || 0 }] })
      await sendOrderEmail({ ...order, suppliers: rule.suppliers }, to)
      const r = await supabase.from('auto_order_rules').update({ last_triggered_at: new Date().toISOString() }).eq('id', rule.id)
      done(r, `Objednávka ${orderNo(order)} založena a odeslána na ${to}.`)
    } catch (e) {
      setMsg({ err: true, t: (order ? `Objednávka ${orderNo(order)} je založená jako koncept, ale nepodařilo se ji odeslat — odešlete ji v záložce Objednávky. ` : 'Objednávku se nepodařilo založit. ') + staffErr(e) })
    } finally { setBusy(null) }
  }

  const btn = (label, onClick, bg, color) => (
    <button type="button" disabled={!!busy} onClick={onClick} className="rounded-btn text-sm font-bold cursor-pointer disabled:opacity-50" style={{ padding: '4px 8px', background: bg, color, border: 'none' }}>{label}</button>
  )

  return (
    <div>
      <div className="flex items-center gap-3 mb-4 flex-wrap">
        <p className="text-sm flex-1 min-w-[220px]" style={{ color: '#4a6357' }}>
          Pravidlo = připravená objednávka (co, u koho a kolik). <b>Samo se zatím nespouští</b> — objednávku založí a dodavateli odešle tlačítko „Spustit“.
        </p>
        <Button green onClick={() => setEdit({})}>+ Nové pravidlo</Button>
      </div>
      <Notice msg={msg} onClose={() => setMsg(null)} />
      <LoadError error={error} onRetry={load} what="pravidla" />
      {loading ? <Loading /> : error ? null : (
        <>
          <BulkActionsBar count={sel.size} onClear={() => setSel(new Set())} actions={[
            { label: 'Zapnout', icon: '✓', onClick: bulk(ids => bulkUpdate('auto_order_rules', ids, { is_active: true }, 'auto_rules_bulk_activated')) },
            { label: 'Vypnout', icon: '⏸', onClick: bulk(ids => bulkUpdate('auto_order_rules', ids, { is_active: false }, 'auto_rules_bulk_deactivated')) },
            { label: 'Smazat', icon: '🗑', danger: true, onClick: bulk(async ids => (await ask(`Trvale smazat ${pravidel(ids.length)}?`, { danger: true, confirmLabel: 'Smazat' })) && bulkDelete('auto_order_rules', ids, 'auto_rules_bulk_deleted')) },
          ]} />
          {rules.length === 0 ? <Empty hint="Připravte si objednávku, kterou opakujete — pak ji odešlete jedním tlačítkem.">Žádná pravidla.</Empty> : (
            <Table stack="tablet" className={`${TAB2} ${CB_ROW} ${TOUCH_BTNS}`}>
              <thead><TRow header>
                <TH><StackSelectAll items={rules} selectedIds={sel} setSelectedIds={setSel} /></TH>
                <TH>Položka</TH><TH>Dodavatel</TH><TH>Kdy objednat</TH><TH>Množství</TH><TH>Stav</TH><TH>Naposledy spuštěno</TH><TH>Akce</TH>
              </TRow></thead>
              <tbody>
                {rules.map(r => (
                  <TRow key={r.id}>
                    <TD label=""><StackRowCheck id={r.id} selectedIds={sel} setSelectedIds={setSel} /></TD>
                    <TD bold>{r.inventory?.name || '—'}{r.inventory?.sku && <span className="block text-xs font-normal" style={{ color: '#4a6357' }}>{r.inventory.sku}</span>}</TD>
                    <TD>{r.suppliers?.name || '—'}</TD>
                    <TD><Badge label={TRIGGERS[r.trigger_type] || r.trigger_type} color={BADGE[r.trigger_type]?.[0] || '#6b7280'} bg={BADGE[r.trigger_type]?.[1] || '#f3f4f6'} />
                      {when(r) && <span className="block text-xs mt-1" style={{ color: '#4a6357' }}>{when(r)}</span>}</TD>
                    <TD bold>{r.order_quantity ? `${r.order_quantity} ks` : 'dopočítá se'}</TD>
                    <TD><button type="button" onClick={() => toggle(r)} title={r.is_active ? 'Klepnutím vypnout' : 'Klepnutím zapnout'} className="rounded-btn text-sm font-extrabold tracking-wide uppercase cursor-pointer"
                      style={{ padding: '4px 10px', border: 'none', background: r.is_active ? '#dcfce7' : '#f3f4f6', color: r.is_active ? '#1a8a18' : '#6b7280' }}>{r.is_active ? 'Zapnuto' : 'Vypnuto'}</button></TD>
                    <TD>{dateTimeText(r.last_triggered_at)}</TD>
                    <TD label="" className="mg-stack-full"><div className="flex gap-1 max-lg:flex-wrap">
                      {btn(busy === r.id ? 'Odesílám…' : 'Spustit', () => run(r), '#dcfce7', '#1a8a18')}
                      {btn('Upravit', () => setEdit(r), '#dbeafe', '#2563eb')}
                      {btn('Smazat', () => remove(r), '#fee2e2', '#dc2626')}
                    </div></TD>
                  </TRow>
                ))}
              </tbody>
            </Table>
          )}
        </>
      )}
      {edit && <RuleModal rule={edit.id ? edit : null} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load() }} />}
    </div>
  )
}
