import { useState, useRef, useEffect } from 'react'
import Button from '../../components/ui/Button'
import { latePickupDiscount, LATE_PICKUP_LABEL, LATE_PICKUP_HINT, LATE_PICKUP_KIOSK_HINT, SELF_SERVICE_BRANCH_TYPE } from '../../lib/latePickup'
import SubBookingOption from '../subscriptions/SubBookingOption'

function fmtDate(d) { return d ? d.toLocaleDateString('cs-CZ') : '—' }

export default function BookingStep3({ selectedMoto, startDate, endDate, days, totalPrice, firstDayPrice, customers, onBack, onCreate, err, saving, noPayment, setNoPayment, useSub = false, setUseSub = null, subOpts = null, setSubOpts = null }) {
  const [customerSearch, setCustomerSearch] = useState('')
  const [selectedCustomer, setSelectedCustomer] = useState(null)
  const [pickupTime, setPickupTime] = useState('09:00')
  const [notes, setNotes] = useState('')
  // err chodí jen na mobilu/tabletu (NewBookingModal) — vykreslí se nad tlačítky a modal
  // k ní doroluje, jinak by po neúspěšném „Vytvořit…“ chyba zůstala nahoře mimo výřez.
  const actionsRef = useRef(null)
  useEffect(() => {
    const el = actionsRef.current; const box = el?.closest('.mg-modal')
    if (!err || !box) return
    const r = el.getBoundingClientRect(); const b = box.getBoundingClientRect()
    // celý blok (chyba + tlačítka) do výřezu; kdyby byl delší než výřez, má přednost začátek chyby
    const delta = r.bottom > b.bottom ? Math.min(r.bottom - b.bottom + 16, r.top - b.top - 16) : r.top < b.top ? r.top - b.top - 16 : 0
    if (delta) box.scrollBy({ top: delta, behavior: 'smooth' })
  }, [err])

  // Sleva 50 % na 1. den při vyzvednutí od 12:00 (2+ dní) — stejný výpočet
  // provede handleCreate při uložení (lib/latePickup.js).
  const lateDiscount = latePickupDiscount(startDate, endDate, pickupTime, firstDayPrice || 0)
  const finalPrice = totalPrice != null ? Math.max(0, totalPrice - lateDiscount) : null

  const filteredCustomers = customerSearch.length > 1
    ? customers.filter(c =>
      (c.full_name || '').toLowerCase().includes(customerSearch.toLowerCase()) ||
      (c.email || '').toLowerCase().includes(customerSearch.toLowerCase()) ||
      (c.phone || '').includes(customerSearch)
    ).slice(0, 8)
    : []

  return (
    <div>
      {/* telefon: zákazník a shrnutí pod sebou */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>Zákazník</label>
          {selectedCustomer ? (
            <div className="p-3 rounded-lg" style={{ background: '#eafbe9', border: '1px solid #74FB71' }}>
              <div className="text-sm font-bold" style={{ color: '#0f1a14' }}>{selectedCustomer.full_name}</div>
              <div className="text-sm" style={{ color: '#1a2e22' }}>{selectedCustomer.email}</div>
              {selectedCustomer.phone && <div className="text-sm" style={{ color: '#1a2e22' }}>{selectedCustomer.phone}</div>}
              <button onClick={() => { setSelectedCustomer(null); setCustomerSearch('') }}
                className="text-sm font-bold cursor-pointer mt-1 max-lg:min-h-[36px]" style={{ color: '#dc2626', background: 'none', border: 'none' }}>Změnit</button>
            </div>
          ) : (
            <div>
              <input type="text" value={customerSearch} onChange={e => setCustomerSearch(e.target.value)}
                placeholder="Hledat jméno, e-mail, telefon…"
                className="w-full rounded-btn text-sm outline-none"
                style={{ padding: '8px 12px', background: '#f1faf7', border: '1px solid #d4e8e0' }} />
              {filteredCustomers.length > 0 && (
                <div className="mt-1 rounded-lg" style={{ border: '1px solid #d4e8e0', maxHeight: 180, overflowY: 'auto' }}>
                  {filteredCustomers.map(c => (
                    <div key={c.id} className="p-2 cursor-pointer text-sm hover:bg-green-50"
                      style={{ borderBottom: '1px solid #f1faf7' }}
                      onClick={() => { setSelectedCustomer(c); setCustomerSearch('') }}>
                      <span className="font-bold">{c.full_name}</span>
                      <span className="ml-2" style={{ color: '#1a2e22' }}>{c.email}</span>
                    </div>
                  ))}
                </div>
              )}
              {customerSearch.length > 1 && filteredCustomers.length === 0 && (
                <p className="text-sm mt-1" style={{ color: '#1a2e22' }}>Žádný zákazník nenalezen</p>
              )}
            </div>
          )}

          <label className="block text-sm font-extrabold uppercase tracking-wide mb-1 mt-4" style={{ color: '#1a2e22' }}>Čas vyzvednutí</label>
          <input type="time" value={pickupTime} onChange={e => setPickupTime(e.target.value)}
            className="w-full rounded-btn text-sm outline-none"
            style={{ padding: '8px 12px', background: '#f1faf7', border: '1px solid #d4e8e0' }} />
          <p className="text-sm mt-1" style={{ color: '#4a6357' }}>🌗 {LATE_PICKUP_HINT}</p>
          {lateDiscount > 0 && selectedMoto?.branch_type === SELF_SERVICE_BRANCH_TYPE && (
            <p className="text-sm mt-1 font-bold" style={{ color: '#92400e' }}>🔒 {LATE_PICKUP_KIOSK_HINT}</p>
          )}

          <label className="block text-sm font-extrabold uppercase tracking-wide mb-1 mt-4" style={{ color: '#1a2e22' }}>Poznámka</label>
          <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2}
            placeholder="Interní poznámka (volitelné)"
            className="w-full rounded-btn text-sm outline-none resize-none"
            style={{ padding: '8px 12px', background: '#f1faf7', border: '1px solid #d4e8e0' }} />
        </div>

        <div>
          <label className="block text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>Shrnutí rezervace</label>
          <div className="rounded-lg p-4" style={{ background: '#f8faf9', border: '1px solid #e5e7eb' }}>
            <div className="text-sm font-bold mb-2" style={{ color: '#0f1a14' }}>{selectedMoto?.model}</div>
            <div className="text-sm mb-3" style={{ color: '#1a2e22' }}>{selectedMoto?.spz || '—'}</div>
            <div className="flex justify-between text-sm mb-1"><span style={{ color: '#1a2e22' }}>Vyzvednutí</span><span className="font-bold" style={{ color: '#0f1a14' }}>{fmtDate(startDate)}</span></div>
            <div className="flex justify-between text-sm mb-1"><span style={{ color: '#1a2e22' }}>Vrácení</span><span className="font-bold" style={{ color: '#0f1a14' }}>{fmtDate(endDate)}</span></div>
            <div className="flex justify-between text-sm mb-3"><span style={{ color: '#1a2e22' }}>Počet dní</span><span className="font-bold" style={{ color: '#0f1a14' }}>{days}</span></div>
            {lateDiscount > 0 && (
              <div className="flex justify-between text-sm mb-1">
                <span style={{ color: '#1a2e22' }}>🌗 {LATE_PICKUP_LABEL}</span>
                <span className="font-bold" style={{ color: '#1a8a18' }}>−{lateDiscount.toLocaleString('cs-CZ')} Kč</span>
              </div>
            )}
            <div style={{ borderTop: '1px solid #d4e8e0', paddingTop: 8 }}>
              <div className="flex justify-between">
                <span className="text-sm font-extrabold" style={{ color: '#0f1a14' }}>Celkem</span>
                <span className="text-sm font-extrabold" style={{ color: '#1a8a18' }}>{finalPrice != null ? finalPrice.toLocaleString('cs-CZ') + ' Kč' : '—'}</span>
              </div>
            </div>
          </div>

          {setUseSub && <SubBookingOption customer={selectedCustomer} value={useSub} onChange={setUseSub} opts={subOpts} onOpts={setSubOpts} />}
          {!useSub && <label className="flex items-center gap-2 mt-4 cursor-pointer p-3 rounded-lg" style={{ background: '#fffbeb', border: '1px solid #fbbf24' }}>
            <input type="checkbox" checked={noPayment} onChange={e => setNoPayment(e.target.checked)}
              style={{ width: 16, height: 16, accentColor: '#1a8a18' }} />
            <div>
              <div className="text-sm font-bold" style={{ color: '#0f1a14' }}>Bez platby</div>
              <div className="text-sm" style={{ color: '#1a2e22' }}>
                {noPayment ? 'Rezervace bude označena jako zaplacená' : 'Zákazníkovi se v appce zobrazí výzva k platbě'}
              </div>
            </div>
          </label>}
        </div>
      </div>

      <div ref={actionsRef}>
        {err && <div role="alert" className="p-3 rounded-lg mt-4" style={{ background: '#fee2e2', color: '#dc2626', fontSize: 13 }}>{err}</div>}
        <div className="flex justify-between mt-5 max-sm:flex-col-reverse max-sm:gap-2">
          <Button onClick={onBack} className="max-sm:justify-center">← Zpět</Button>
          <Button green className="max-sm:justify-center" onClick={() => onCreate({ selectedCustomer, pickupTime, notes })} disabled={saving || !selectedCustomer}>
            {saving ? 'Vytvářím…' : useSub ? 'Vytvořit z předplatného' : noPayment ? 'Vytvořit (zaplaceno)' : 'Vytvořit a odeslat k platbě'}
          </Button>
        </div>
      </div>
    </div>
  )
}
