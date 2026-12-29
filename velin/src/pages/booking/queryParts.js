// Společné kousky dotazů seznamů Rezervace / Zákazníci / Flotila.
export const NONE_ID = '00000000-0000-0000-0000-000000000000'   // „nic nevyhovuje“ do .in('id', …)

/** Hledaný text do .ilike(): zástupné znaky z textu se berou doslova. */
export const likeTerm = (s) => `%${String(s).trim().replace(/[\\%_]/g, m => `\\${m}`)}%`

/** Hledání ve víc sloupcích do .or(); text v uvozovkách, aby ho čárka nebo závorka nerozbila. */
export const orLike = (cols, s) => cols.map(c => `${c}.ilike."${likeTerm(s).replace(/[\\"]/g, m => `\\${m}`)}"`).join(',')

/** Místní půlnoc dne 'YYYY-MM-DD' (+ `plus` dní) jako okamžik do dotazu nad sloupcem s časem. */
export const dayStart = (iso, plus = 0) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d + plus).toISOString() }

export const must = (res) => { if (res.error) throw res.error; return res.data || [] }
