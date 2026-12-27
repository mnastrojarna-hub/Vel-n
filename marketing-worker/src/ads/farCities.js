// Velká vzdálená města — majitel 2026-12-27: „Vzdálený města, velký, vyluč. Všude, z performance i ze
// všech kampaní.“ V pořádku jsou města tam, kde máme pobočky nebo k nim je blízko: jižní Morava,
// Vysočina, jižní Čechy. Praha má vlastní pravidlo, Středočeský kraj se nevylučuje.
//   ids   = označení města u Googlu (geoTargetConstants) — vyloučení lidí, kteří tam jsou,
//   words = tvary názvu v hledání (s háčky i bez — vylučující slova se s jiným tvarem nepárují).
// Použití: každá zakládaná vyhledávací kampaň města vyloučí (buildSpec.js) a tvary názvů jsou
// v seznamu vylučujících slov celého účtu, tedy i pro Performance Max (brandList.js).
// Ostrava smí jako místo zůstat v Performance Max, dokud tam přináší zaplacené rezervace
// (seed/ads/pravidla.md) — hledání s jejím názvem se vylučuje všude.
// Nová pobočka poblíž některého z měst = město odsud vyjmout; ze seznamu v účtu se slovo samo nemaže.
export const FAR_CITIES = [
  { name: 'Ostrava', ids: [1003782, 9190212], words: ['ostrava', 'ostravě', 'ostrave', 'ostravy'] },
  { name: 'Opava', ids: [1003780], words: ['opava', 'opavě', 'opave'] },
  { name: 'Havířov', ids: [1029082], words: ['havířov', 'havirov'] },
  { name: 'Karviná', ids: [1003773], words: ['karviná', 'karvina'] },
  { name: 'Frýdek-Místek', ids: [1003771], words: ['frýdek', 'frydek'] },
  { name: 'Třinec', ids: [1003784], words: ['třinec', 'trinec'] },
  { name: 'Olomouc', ids: [1003779], words: ['olomouc', 'olomouci'] },
  { name: 'Prostějov', ids: [1003733], words: ['prostějov', 'prostejov'] },
  { name: 'Přerov', ids: [1003783], words: ['přerov', 'prerov'] },
  { name: 'Zlín', ids: [1003744], words: ['zlín', 'zlin', 'zlíně'] },
  { name: 'Pardubice', ids: [1003824], words: ['pardubice', 'pardubicích', 'pardubicich'] },
  { name: 'Hradec Králové', ids: [1003817], words: ['hradec králové', 'hradec kralove', 'hradci králové'] },
  { name: 'Liberec', ids: [1003754], words: ['liberec', 'liberci'] },
  { name: 'Jablonec nad Nisou', ids: [1003753], words: ['jablonec', 'jablonci'] },
  { name: 'Ústí nad Labem', ids: [1003766], words: ['ústí nad labem', 'usti nad labem'] },
  { name: 'Teplice', ids: [1003765], words: ['teplice', 'teplicích'] },
  { name: 'Děčín', ids: [1003749], words: ['děčín', 'decin'] },
  { name: 'Most', ids: [1003758], words: [] },   // slovo „most“ je i obecné — jen místo
  { name: 'Chomutov', ids: [1003748], words: ['chomutov'] },
  { name: 'Karlovy Vary', ids: [1003842], words: ['karlovy vary', 'karlových varech', 'karlovych varech'] },
  { name: 'Cheb', ids: [1003839], words: ['cheb'] },
  { name: 'Plzeň', ids: [1003710], words: ['plzeň', 'plzen', 'plzni'] },
]
export const FAR_CITY_IDS = FAR_CITIES.flatMap((c) => c.ids)
export const FAR_CITY_WORDS = FAR_CITIES.flatMap((c) => c.words)
