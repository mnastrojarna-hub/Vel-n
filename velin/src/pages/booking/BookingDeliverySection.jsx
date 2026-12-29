import MapyAddressAutocomplete from '../../components/shared/MapyAddressAutocomplete'

export default function BookingDeliverySection({
  pickupMethod, setPickupMethod, pickupAddress, setPickupAddress,
  returnMethod, setReturnMethod, returnAddress, setReturnAddress,
  deliveryFee, setDeliveryFee, setShowMapPicker,
}) {
  return (
    <div className="mb-5">
      <h3 className="text-sm font-extrabold uppercase tracking-wide mb-3" style={{ color: '#1a2e22' }}>Přistavení a vrácení</h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-bold uppercase mb-1" style={{ color: '#1a2e22' }}>Vyzvednutí</label>
          <select value={pickupMethod} onChange={e => setPickupMethod(e.target.value)} className="w-full text-sm font-bold cursor-pointer" style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid #d4e8e0', background: '#f1faf7', color: '#1a2e22' }}>
            <option value="on_branch">Na pobočce</option><option value="delivery">Přistavení na adresu</option>
          </select>
          {pickupMethod === 'delivery' && (
            <div className="mt-2">
              <MapyAddressAutocomplete
                value={pickupAddress}
                onChange={setPickupAddress}
                placeholder="Obec, ulice a č. p. / č. o."
                openMapPicker={() => setShowMapPicker('pickup')}
              />
            </div>
          )}
          {pickupMethod === 'on_branch' && pickupAddress && <div className="mt-1 text-xs" style={{ color: '#6b7280' }}>Původní adresa: {pickupAddress}</div>}
        </div>
        <div>
          <label className="block text-xs font-bold uppercase mb-1" style={{ color: '#1a2e22' }}>Vrácení</label>
          <select value={returnMethod} onChange={e => setReturnMethod(e.target.value)} className="w-full text-sm font-bold cursor-pointer" style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid #d4e8e0', background: '#f1faf7', color: '#1a2e22' }}>
            <option value="on_branch">Na pobočce</option><option value="delivery">Svoz z adresy</option>
          </select>
          {returnMethod === 'delivery' && (
            <div className="mt-2">
              <MapyAddressAutocomplete
                value={returnAddress}
                onChange={setReturnAddress}
                placeholder="Obec, ulice a č. p. / č. o."
                openMapPicker={() => setShowMapPicker('return')}
              />
            </div>
          )}
          {returnMethod === 'on_branch' && returnAddress && <div className="mt-1 text-xs" style={{ color: '#6b7280' }}>Původní adresa: {returnAddress}</div>}
        </div>
      </div>
      {(pickupMethod === 'delivery' || returnMethod === 'delivery') && (
        <div className="mt-3">
          <label className="block text-xs font-bold uppercase mb-1" style={{ color: '#1a2e22' }}>Poplatek za doručení (Kč)</label>
          <input type="number" value={deliveryFee} onChange={e => setDeliveryFee(Number(e.target.value) || 0)} className="text-sm rounded-btn outline-none" style={{ padding: '7px 10px', width: 140, background: '#f1faf7', border: '1px solid #d4e8e0' }} />
        </div>
      )}
    </div>
  )
}
