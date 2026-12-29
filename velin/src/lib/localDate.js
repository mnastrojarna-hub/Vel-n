// Datum podle místního času prohlížeče jako 'YYYY-MM-DD'.
//
// POZOR: `date.toISOString().slice(0, 10)` vrací datum v UTC. U půlnoci místního času (první / poslední
// den měsíce, den vybraný v kalendáři) to v Česku vyjde o den DŘÍV — měsíční okna pak začínají posledním
// dnem předchozího měsíce a končí předposledním dnem. Pro „den“ proto vždy tato funkce.
export function localIso(d = new Date()) {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** První den měsíce (m = 0–11; přetečení řeší Date). */
export const monthStartIso = (y, m) => localIso(new Date(y, m, 1))

/** Poslední den měsíce (m = 0–11). */
export const monthEndIso = (y, m) => localIso(new Date(y, m + 1, 0))
