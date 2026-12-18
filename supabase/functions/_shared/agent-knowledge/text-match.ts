// Porovnání názvů bez ohledu na diakritiku, velikost písmen, mezery a pomlčky.
// Zákazník píše „Tenere“, „z900“ nebo „mt 09“; v katalogu je „Ténéré 700“, „Z 900“, „MT-09“.
export function foldText(s: unknown): string {
  return String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '')
}

/** Prázdný dotaz vyhovuje vždy. */
export function looseIncludes(hay: unknown, needle: unknown): boolean {
  const n = foldText(needle)
  return !n || foldText(hay).includes(n)
}

/** Filtr značky a modelu pro vyhledání motorky; dotaz na model smí obsahovat i značku. */
export function motoNameMatches(m: { brand?: unknown; model?: unknown }, brand: unknown, modelQuery: unknown): boolean {
  if (!looseIncludes(m.brand, brand)) return false
  return looseIncludes(m.model, modelQuery) || looseIncludes(`${m.brand ?? ''} ${m.model ?? ''}`, modelQuery)
}
