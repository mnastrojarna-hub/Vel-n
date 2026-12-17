import { fmtCZK } from './bookingModifyHelpers'
import { LATE_PICKUP_LABEL } from '../../lib/latePickup'

export default function BookingPriceCalc({
  newBreakdown, selectedMoto, booking, origCalcPrice, origPaidPrice,
  origDays, newCalcPrice, newDeliveryFee, extrasCarry, newTotalPrice, priceDiff,
  days, chargeCustomer, setChargeCustomer, loyaltyDisc = 0, loyaltyPercent = 0,
  lateDiscount = 0, cancelTerms = null,
}) {
  return (
    <div className="mb-5">
      <h3 className="text-sm font-extrabold uppercase tracking-wide mb-3" style={{ color: '#1a2e22' }}>Kalkulace ceny</h3>
      {newBreakdown.length > 0 && (
        <div className="mb-3 p-3 rounded-lg" style={{ background: '#f8faf9', border: '1px solid #e5e7eb' }}>
          <div className="text-xs font-bold uppercase tracking-wide mb-2" style={{ color: '#1a2e22' }}>Rozpad po dnech {'\u2014'} {selectedMoto?.model || booking.motorcycles?.model}</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: 4 }}>
            {newBreakdown.map((d, i) => (
              <div key={i} className="flex items-center justify-between text-xs px-2 py-1 rounded" style={{ background: d.dow === 0 || d.dow === 6 ? '#fef3c7' : '#fff', border: '1px solid #f3f4f6' }}>
                <span style={{ color: '#1a2e22' }}>{d.dowLabel} {d.date.getDate()}.{d.date.getMonth() + 1}.</span>
                <span className="font-extrabold" style={{ color: '#0f1a14' }}>{fmtCZK(d.price)} Kč</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="p-4 rounded-lg" style={{ background: '#f1faf7', border: '1px solid #d4e8e0' }}>
        {/* < lg: částka (poslední span řádku) se neláme („-49,19 / Kč“) a má odstup od popisku */}
        <div className="space-y-2 max-lg:[&_span:last-child]:whitespace-nowrap max-lg:[&_span:last-child]:pl-3">
          <div className="flex justify-between text-sm"><span style={{ color: '#1a2e22' }}>Původní cena (zaplaceno)</span><span className="font-bold" style={{ color: '#0f1a14' }}>{fmtCZK(origPaidPrice)} Kč</span></div>
          {origCalcPrice > 0 && origCalcPrice !== origPaidPrice && <div className="flex justify-between text-xs"><span style={{ color: '#9ca3af' }}>Dle ceníku (původní motorka × {origDays}d)</span><span style={{ color: '#9ca3af' }}>{fmtCZK(origCalcPrice)} Kč</span></div>}
          <div className="flex justify-between text-sm"><span style={{ color: '#1a2e22' }}>Nová cena dle ceníku ({days}d)</span><span className="font-bold" style={{ color: '#0f1a14' }}>{fmtCZK(newCalcPrice)} Kč</span></div>
          {lateDiscount > 0 && <div className="flex justify-between text-sm"><span style={{ color: '#1a8a18' }}>🌗 {LATE_PICKUP_LABEL}</span><span className="font-bold" style={{ color: '#1a8a18' }}>-{fmtCZK(lateDiscount)} Kč</span></div>}
          {newDeliveryFee > 0 && <div className="flex justify-between text-sm"><span style={{ color: '#1a2e22' }}>Doručení</span><span className="font-bold">{fmtCZK(newDeliveryFee)} Kč</span></div>}
          {loyaltyDisc > 0 && <div className="flex justify-between text-sm"><span style={{ color: '#1a8a18' }}>★ Věrnostní sleva na doplatek{loyaltyPercent ? ` ${loyaltyPercent} %` : ''} (app)</span><span className="font-bold" style={{ color: '#1a8a18' }}>-{fmtCZK(loyaltyDisc)} Kč</span></div>}
          {extrasCarry !== 0 && <div className="flex justify-between text-xs"><span style={{ color: '#9ca3af' }}>Ostatní položky rezervace (výbava, slevy…) — beze změny</span><span style={{ color: '#9ca3af' }}>{extrasCarry > 0 ? '+' : ''}{fmtCZK(extrasCarry)} Kč</span></div>}
          <div style={{ borderTop: '2px solid #d4e8e0', paddingTop: 8, marginTop: 4 }}><div className="flex justify-between text-sm font-extrabold"><span style={{ color: '#1a2e22' }}>Nová celková cena</span><span style={{ color: '#0f1a14' }}>{fmtCZK(newTotalPrice)} Kč</span></div></div>
          {priceDiff !== 0 && (
            <div className="flex justify-between text-sm font-extrabold mt-1 p-2 rounded" style={{ background: priceDiff > 0 ? '#fee2e2' : '#dcfce7', border: `1px solid ${priceDiff > 0 ? '#fca5a5' : '#86efac'}` }}>
              <span style={{ color: priceDiff > 0 ? '#dc2626' : '#1a8a18' }}>{priceDiff > 0 ? 'Doplatek' : 'Přeplatek'}</span>
              <span style={{ color: priceDiff > 0 ? '#dc2626' : '#1a8a18' }}>{priceDiff > 0 ? '+' : ''}{fmtCZK(priceDiff)} Kč</span>
            </div>
          )}
        </div>
        {priceDiff !== 0 && (
          <div className="mt-4 space-y-2">
            <div className="text-xs font-bold uppercase tracking-wide" style={{ color: '#1a2e22' }}>Řešení cenového rozdílu</div>
            <label className="flex items-center gap-2 cursor-pointer p-2 rounded-lg" style={{ background: chargeCustomer ? '#eafbe9' : '#fff', border: `1px solid ${chargeCustomer ? '#74FB71' : '#e5e7eb'}` }}>
              <input type="radio" checked={chargeCustomer} onChange={() => setChargeCustomer(true)} style={{ accentColor: '#1a8a18' }} />
              <div>
                <div className="text-sm font-bold" style={{ color: '#0f1a14' }}>{priceDiff > 0 ? `Zákazník doplatí (+${fmtCZK(priceDiff)} Kč)` : `Vrátit zákazníkovi (${fmtCZK(Math.abs(priceDiff))} Kč)`}</div>
                <div className="text-xs" style={{ color: '#1a2e22' }}>Celkem bude {fmtCZK(newTotalPrice)} Kč</div>
                {priceDiff < 0 && cancelTerms && (
                  <div className="text-xs mt-1 font-semibold" data-cancel-terms={cancelTerms.reason} style={{ color: cancelTerms.free ? '#5b21b6' : '#1a2e22' }}>
                    {cancelTerms.free
                      ? 'Předplatitel — storno 100 %: zkrácené dny se vrací celé, storno pásma se na něj nevztahují.'
                      : `Podle storno podmínek má zákazník teď nárok na ${cancelTerms.pct} % ze zkrácené části (${fmtCZK(Math.round(Math.abs(priceDiff) * cancelTerms.pct / 100))} Kč); Velín vrací celý rozdíl, pokud nezvolíte jinak.`}
                  </div>
                )}
                {priceDiff > 0 && ['paid', 'partial_refund'].includes(booking.payment_status) && (
                  <div className="text-xs mt-1 font-semibold" style={{ color: '#b45309' }}>
                    Zákazníkovi odejde e-mail s QR platebními údaji k doplatku. Potvrzení úpravy
                    (booking modified) se odešle až po potvrzení doplatku v detailu rezervace.
                  </div>
                )}
              </div>
            </label>
            <label className="flex items-center gap-2 cursor-pointer p-2 rounded-lg" style={{ background: !chargeCustomer ? '#eafbe9' : '#fff', border: `1px solid ${!chargeCustomer ? '#74FB71' : '#e5e7eb'}` }}>
              <input type="radio" checked={!chargeCustomer} onChange={() => setChargeCustomer(false)} style={{ accentColor: '#1a8a18' }} />
              <div>
                <div className="text-sm font-bold" style={{ color: '#0f1a14' }}>Zdarma (bez doplatku)</div>
                <div className="text-xs" style={{ color: '#1a2e22' }}>Cena zůstane {fmtCZK(origPaidPrice)} Kč</div>
              </div>
            </label>
          </div>
        )}
      </div>
    </div>
  )
}
