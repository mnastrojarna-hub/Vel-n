// Rozsahy číselných parametrů tarifu / předplatného — stejné jako omezení v databázi (subscription_plans CHECK).
// Ověřují se PŘED uložením (Tarify i „Upravit předplatné“), ať obsluha nikdy neuvidí syrovou chybu databáze
// a neuloží se nesmysl (záporná pauza, 2,5 dne). [min, max, celé číslo]
export const RULES = {
  monthly_price: [0.01, 1000000, false], max_rental_days: [1, 60, true], pause_days: [0, 120, true], max_future_bookings: [1, 20, true],
  max_active_count: [0, 100000, true], delivery_km_rate: [0, 100000, false], delivery_base_fee: [0, 1000000, false], sort_order: [-100000, 100000, true],
}

/** Ověření jednoho čísla → { value } nebo { error } (česká věta s názvem pole). */
export function checkNumber(k, raw, label) {
  const n = Number(String(raw ?? '').trim().replace(/\s/g, '').replace(',', '.'))
  const [min, max, int] = RULES[k] || [-Infinity, Infinity, false]
  if (String(raw ?? '').trim() === '' || !Number.isFinite(n)) return { error: `Pole „${label}“ musí být číslo.` }
  if (int && !Number.isInteger(n)) return { error: `Pole „${label}“ musí být celé číslo.` }
  if (n < min || n > max) return { error: k === 'monthly_price' ? 'Cena za měsíc musí být větší než 0.' : `Pole „${label}“ musí být v rozmezí ${min}–${max}.` }
  return { value: n }
}
