import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import { branchOrFilter, effBranchId } from '../../lib/bookingBranch'

// ─── Data stránky pobočky (jen čtení). Každý blok má vlastní chybu — výpadek se nesmí tvářit jako „nic tu není“. ───
const CODE_BOOKING = ['id', 'status', 'start_date', 'end_date', 'user_id']
// Sloupce, které starší databáze nemusí mít — při chybě „sloupec neexistuje“ se výběr po skupinách zkrátí
const CODE_EXTRA = [
  ['own_gear', 'handover_protocol_filled_at', 'gear_collected_at'], ['booking_kind'],
  ['late_pickup_discount_amount', 'pickup_method', 'pickup_address', 'picked_up_at', 'sos_replacement'],
]
const BOOKING_COLS = 'id, moto_id, branch_id, status, start_date, end_date, user_id, booking_kind, profiles:user_id(full_name), motorcycles:moto_id(branch_id)'
const OPEN = ['active', 'reserved', 'pending']

async function fetchCodes(branchId) {
  let res
  for (let n = CODE_EXTRA.length; n >= 0; n--) {
    const cols = [...CODE_BOOKING, ...CODE_EXTRA.slice(0, n).flat()].join(', ')
    res = await supabase.from('branch_door_codes')
      .select(`*, bookings(${cols}, profiles:user_id(full_name, email)), motorcycles:moto_id(model, spz)`)
      .eq('branch_id', branchId).order('created_at', { ascending: false })
    if (!res.error || !/column|sloupec|does not exist/i.test(res.error.message || '')) break
  }
  return res
}

/** Rezervace pobočky (lib/bookingBranch.js — stejná definice jako počet v seznamu poboček) a které z nich nemají žádný kód. */
async function fetchBookings(branchId, motoIds, codes) {
  const { data, error } = await supabase.from('bookings').select(BOOKING_COLS)
    .or(branchOrFilter(branchId, motoIds)).in('status', OPEN).order('start_date')
  if (error) return { error }
  const list = (data || []).filter(b => effBranchId(b) === branchId)
  const have = new Set((codes || []).map(c => c.booking_id))
  const missing = list.filter(b => b.status !== 'pending' && !have.has(b.id))
  if (!missing.length) return { list, without: [] }
  // Kódy jezdí s motorkou: u motorky přesunuté jinam jsou zapsané na té pobočce → ověřit podle čísla rezervace
  const other = await supabase.from('branch_door_codes').select('booking_id').in('booking_id', missing.map(b => b.id))
  if (other.error) return { list, without: [], error: other.error }
  const elsewhere = new Set((other.data || []).map(c => c.booking_id))
  return { list, without: missing.filter(b => !elsewhere.has(b.id)) }
}

export function useBranchData(branchId) {
  const [state, setState] = useState({ loading: true, branch: null, closures: [], motos: [], accessories: [], doorCodes: [], bookings: [], without: [], errors: {} })
  const put = useCallback((patch, errors) => setState(s => ({ ...s, ...patch, errors: { ...s.errors, ...errors } })), [])

  const loadBranch = useCallback(async () => {
    const { data, error } = await supabase.from('branches').select('*').eq('id', branchId).maybeSingle()
    put({ ...(error ? {} : { branch: data || null }), loading: false }, { branch: error || null })
  }, [branchId, put])

  const loadClosures = useCallback(async () => {
    const { data, error } = await supabase.from('branch_closures').select('*').eq('branch_id', branchId)
    put(error ? {} : { closures: data || [] }, { closures: error || null })
  }, [branchId, put])

  const loadAccessories = useCallback(async () => {
    const { data, error } = await supabase.from('branch_accessories').select('*').eq('branch_id', branchId).order('type')
    put({ ...(error ? {} : { accessories: data || [] }), accessoriesLoaded: true }, { accessories: error || null })
  }, [branchId, put])

  // Motorky → kódy → rezervace (rezervace potřebují motorky i kódy)
  const loadMotos = useCallback(async () => {
    const { data, error } = await supabase.from('motorcycles')
      .select('id, model, spz, status, mileage, tracking_unit, image_url, box_number')
      .eq('branch_id', branchId).order('box_number', { ascending: true, nullsFirst: false })
    // trvale vyřazené na pobočce nestojí; jejich id se vrací jen kvůli dohledání rezervací
    put(error ? {} : { motos: (data || []).filter(m => m.status !== 'retired') }, { motos: error || null })
    return data || []
  }, [branchId, put])

  const loadCodes = useCallback(async motos => {
    const ids = (motos || await loadMotos()).map(m => m.id)
    const codes = await fetchCodes(branchId)
    put({ ...(codes.error ? {} : { doorCodes: codes.data || [] }), codesLoaded: true }, { codes: codes.error || null })
    const res = await fetchBookings(branchId, ids, codes.data)
    // Bez načtených kódů se nesmí tvrdit, že rezervace kódy nemají
    put({ ...(res.list ? { bookings: res.list } : {}), without: codes.error ? [] : res.without || [] }, { bookings: res.error || null })
  }, [branchId, put, loadMotos])

  const reload = useCallback(() => {
    loadBranch(); loadClosures(); loadAccessories(); loadMotos().then(loadCodes)
  }, [loadBranch, loadClosures, loadAccessories, loadMotos, loadCodes])

  useEffect(() => { reload() }, [reload])
  return { ...state, reload, loadBranch, loadClosures, loadAccessories, loadMotos, loadCodes: () => loadCodes() }
}
