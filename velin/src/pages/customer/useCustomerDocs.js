import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import { loadVerificationDocs } from '../../lib/customerDocs'
import { customerGateVerdict, docsParts, OPEN_BOOKING_STATUSES } from './docsResult'

/** Fotky dokladů zákazníka + výsledek „v pořádku“ (stejný jako v seznamu a u rezervace, vydává ho server).
 *  → { docs, vs, parts, error, reload }; docs / vs = null, dokud se nenačtou. `saved` = profil z databáze (po uložení se přepočte). */
export default function useCustomerDocs(saved) {
  const [state, setState] = useState({ docs: null, vs: null, error: null })
  const id = saved?.id
  const reload = useCallback(async () => {
    if (!id) return
    try {
      const [docs, bk] = await Promise.all([loadVerificationDocs(id),
        supabase.from('bookings').select('id, status, booking_kind, start_date, end_date, motorcycles!moto_id(model, license_required, license_groups)')
          .eq('user_id', id).in('status', OPEN_BOOKING_STATUSES).order('start_date')])
      if (bk.error) throw bk.error
      setState({ docs, vs: (await customerGateVerdict(docs, saved, bk.data || [])).vs, error: null })
    } catch (error) { setState(s => ({ ...s, vs: null, error })) }
  }, [id, saved])
  useEffect(() => { reload() }, [reload])
  return { ...state, parts: docsParts(state.vs), reload }
}
