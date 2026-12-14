// ===== submit-handover-protocol/prefill.ts =====
// Předvyplnění protokolu z kiosku (P9b ř. 3, P13 C7): motorka se ze samoobslužné pobočky PŘISTAVUJE zákazníkovi →
// obsluha na kiosku jen předvyplní (zaškrtnutí, výbava, km jednotky) a zákazník podepíše až při předání ve Velínu.
// Zapisuje se JEN `bookings.handover_prefill` + `handover_prefilled_at` (jednou, atomicky) — žádný dokument, e-mail,
// `handover_protocol_filled_at` ani `mileage_start`. Tvar (čte Velín `protocolPrefill.js`):
//   { form: { checks, damage, notes, mileage, accessories, moto_equipment? }, mileage, signed_at, by: 'kiosk', device_id }
// Bez SQL předplatného (chybí sloupce / funkce `_is_self_service_delivery`) se nic nemění — běžný podpis z kiosku.

// deno-lint-ignore no-explicit-any
type Sb = any
type Row = Record<string, unknown>

/** Má se odeslání z kiosku uložit jen jako předvyplnění? (rezervace s přistavením ze samoobsluhy; rozhoduje SQL) */
export async function wantsPrefill(admin: Sb, booking: Row, gear: boolean): Promise<boolean> {
  if (gear || !('handover_prefilled_at' in booking) || !('handover_prefill' in booking)) return false
  try {
    const { data, error } = await admin.rpc('_is_self_service_delivery', { p_booking_id: booking.id })
    return !error && data === true
  } catch { return false }
}

export function prefillPayload(form: Row, pickupKm: number | null, signedAt: Date, deviceId: string): Row {
  return {
    form: { checks: form.checks ?? {}, damage: form.damage ?? { checked: false, desc: '' }, notes: typeof form.notes === 'string' ? form.notes : '',
      mileage: form.mileage ?? '', accessories: Array.isArray(form.accessories) ? form.accessories : [],
      ...(form.moto_equipment ? { moto_equipment: form.moto_equipment } : {}) },
    mileage: pickupKm, signed_at: signedAt.toISOString(), by: 'kiosk', device_id: deviceId || null,
  }
}

/** Atomický zápis: 'prefilled' | 'already' (už předvyplněno / podepsáno) | chyba DB (kiosk zopakuje z fronty). */
export async function writePrefill(admin: Sb, bookingId: string, payload: Row, nowIso: string): Promise<{ state: 'prefilled' | 'already' } | { error: string }> {
  const { data, error } = await admin.from('bookings').update({ handover_prefill: payload, handover_prefilled_at: nowIso })
    .eq('id', bookingId).is('handover_protocol_filled_at', null).is('handover_prefilled_at', null).select('id')
  if (error) return { error: error.message }
  return { state: Array.isArray(data) && data.length ? 'prefilled' : 'already' }
}
