import { SelectAllCheckbox, RowCheckbox } from '../components/ui/BulkActionsBar'
import { StatusPill, VOUCHER_STATUS, categoryLabel, discountText, isExpired, isUsedUp, period, promoState, sourceLabel, voucherAmount } from './DiscountCodesParts'

// Slevy a poukazy na telefonu a tabletu (< 1024 px): kompaktní karty místo 8–9sloupcových
// tabulek (sloupec Akce by byl mimo obraz). Stejná data i akce jako tabulka na PC;
// klepnutí na kód otevře detail. Tablet = 2 karty vedle sebe.

function SelectAll({ items, selectedIds, setSelectedIds }) {
  return (
    <label className="inline-flex items-center gap-2 mb-3 rounded-btn bg-white cursor-pointer text-sm font-extrabold uppercase tracking-wide"
      style={{ padding: '8px 14px', minHeight: 40, color: '#1a2e22', boxShadow: '0 2px 8px rgba(15,26,20,.08)' }}>
      <SelectAllCheckbox items={items} selectedIds={selectedIds} setSelectedIds={setSelectedIds} />
      Vybrat vše
    </label>
  )
}

function CardShell({ id, selectedIds, setSelectedIds, code, onCode, status, children, actions }) {
  return (
    <div className="rounded-card shadow-card flex flex-col gap-2" style={{ padding: 12, background: selectedIds.has(id) ? '#fef9c3' : '#fff' }}>
      <div className="flex items-center gap-2">
        <label className="flex items-center justify-center cursor-pointer shrink-0" style={{ width: 32, height: 40 }}>
          <RowCheckbox id={id} selectedIds={selectedIds} setSelectedIds={setSelectedIds} />
        </label>
        <button type="button" onClick={onCode} className="font-mono font-bold text-sm cursor-pointer text-left min-w-0"
          style={{ color: '#2563eb', background: 'none', border: 'none', padding: 0, minHeight: 40, overflowWrap: 'anywhere' }}>
          {code}
        </button>
        <div className="ml-auto shrink-0">{status}</div>
      </div>
      <div className="flex flex-col gap-1" style={{ paddingLeft: 40 }}>{children}</div>
      <div className="flex flex-wrap gap-2" style={{ paddingLeft: 40 }}>{actions}</div>
    </div>
  )
}

function Field({ label, children }) {
  return (
    <div className="flex items-baseline gap-2 text-sm" style={{ color: '#0f1a14' }}>
      <span className="text-xs font-extrabold uppercase tracking-wide shrink-0" style={{ color: '#4a6357', minWidth: 84 }}>{label}</span>
      <span className="min-w-0" style={{ overflowWrap: 'anywhere' }}>{children}</span>
    </div>
  )
}

function CardAction({ color, onClick, children }) {
  return (
    <button type="button" onClick={onClick} className="rounded-btn text-sm font-bold cursor-pointer"
      style={{ color, background: '#f1faf7', border: '1px solid #d4e8e0', padding: '6px 14px', minHeight: 40 }}>
      {children}
    </button>
  )
}

export function PromoCardsMobile({ codes, owners, selectedIds, setSelectedIds, onDetail, onOwner, onToggle, onEdit, onDelete }) {
  return (
    <div>
      <SelectAll items={codes} selectedIds={selectedIds} setSelectedIds={setSelectedIds} />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {codes.map(c => {
          const owner = owners[c.code], usedUp = isUsedUp(c)
          return (
            <CardShell key={c.id} id={c.id} selectedIds={selectedIds} setSelectedIds={setSelectedIds} code={c.code} onCode={() => onDetail(c)}
              status={<StatusPill state={promoState(c)} onClick={() => onToggle(c)} title={c.active ? 'Klepnutím kód vypnout' : 'Klepnutím kód zapnout'} />}
              actions={<>
                <CardAction color="#2563eb" onClick={() => onEdit(c)}>Upravit</CardAction>
                <CardAction color="#b45309" onClick={() => onToggle(c)}>{c.active ? 'Deaktivovat' : 'Aktivovat'}</CardAction>
                <CardAction color="#dc2626" onClick={() => onDelete(c)}>Smazat</CardAction>
              </>}>
              <Field label="Sleva"><strong>{discountText(c)}</strong></Field>
              <Field label="Platnost"><span style={isExpired(c) ? { color: '#dc2626', fontWeight: 700 } : undefined}>{period(c.valid_from, c.valid_to)}</span></Field>
              <Field label="Použití"><span style={usedUp ? { color: '#dc2626', fontWeight: 700 } : undefined}>{c.used_count ?? 0} / {c.max_uses ?? 'bez limitu'}{usedUp && ' (vyčerpáno)'}</span></Field>
              {owner && (
                <Field label="Zákazník">
                  <button type="button" onClick={() => onOwner(owner)} className="text-sm font-bold cursor-pointer text-left" style={{ color: '#2563eb', background: 'none', border: 'none', padding: 0, minHeight: 28 }}>{owner.name || 'Zákazník'}</button>
                </Field>
              )}
            </CardShell>
          )
        })}
      </div>
    </div>
  )
}

export function VoucherCardsMobile({ vouchers, selectedIds, setSelectedIds, onDetail, onRedeem, onEdit, onCancel }) {
  return (
    <div>
      <SelectAll items={vouchers} selectedIds={selectedIds} setSelectedIds={setSelectedIds} />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {vouchers.map(v => (
          <CardShell key={v.id} id={v.id} selectedIds={selectedIds} setSelectedIds={setSelectedIds} code={v.code} onCode={() => onDetail(v)}
            status={<StatusPill state={VOUCHER_STATUS[v.status] || VOUCHER_STATUS.cancelled} />}
            actions={<>
              {v.status === 'active' && <CardAction color="#1a8a18" onClick={() => onRedeem(v)}>Uplatnit</CardAction>}
              <CardAction color="#2563eb" onClick={() => onEdit(v)}>Upravit</CardAction>
              {v.status === 'active' && <CardAction color="#dc2626" onClick={() => onCancel(v)}>Zrušit</CardAction>}
            </>}>
            <Field label="Hodnota"><strong>{voucherAmount(v)}</strong></Field>
            <Field label="Kupující">{v.buyer_name || v.buyer_email || '—'}</Field>
            <Field label="Platnost">{period(v.valid_from, v.valid_until)}</Field>
            <Field label="Kategorie">{categoryLabel(v)}</Field>
            <Field label="Zdroj">{sourceLabel(v)}</Field>
          </CardShell>
        ))}
      </div>
    </div>
  )
}
