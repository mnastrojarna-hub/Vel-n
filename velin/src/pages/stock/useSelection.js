import { useState } from 'react'

// Výběr řádků pro hromadné akce: drží i přes strany a k označeným řádkům si pamatuje jejich data
// (dřív uměl export jen řádky právě zobrazené strany). `rows` = řádky na obrazovce.
export function useSelection(rows) {
  const [picked, setPicked] = useState(() => new Map())
  const selectedIds = new Set(picked.keys())
  const setSelectedIds = (ids) => setPicked(prev => {
    const known = new Map([...prev, ...rows.map(r => [r.id, r])])
    return new Map([...ids].map(id => [id, known.get(id) || { id }]))
  })
  return { selectedIds, setSelectedIds, ids: [...picked.keys()], picked: [...picked.values()], clear: () => setPicked(new Map()) }
}
