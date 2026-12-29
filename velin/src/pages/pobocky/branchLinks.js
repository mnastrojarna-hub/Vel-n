// ─── Adresa pobočky: /pobocky/:id?cast=provoz|nastaveni|technik ───
export const branchHref = (id, cast) => `/pobocky/${id}${cast && cast !== 'provoz' ? `?cast=${cast}` : ''}`

// Dřívější odkazy /pobocky?branch=<id>&tab=<n> (záložky okna pobočky): 0 Info · 1 Motorky a kóje · 2 Příslušenství ·
// 3 Přístupové kódy · 4 Samoobsluha · 5 Zavírací období
const OLD_TABS = { 0: 'nastaveni', 1: 'provoz', 2: 'nastaveni', 3: 'provoz', 4: 'provoz', 5: 'nastaveni' }
export function legacyBranchHref(params) {
  const id = params.get('branch')
  if (!id) return null
  return branchHref(id, params.get('tab') == null ? 'provoz' : OLD_TABS[params.get('tab')] || 'provoz')
}
