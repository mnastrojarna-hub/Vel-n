// Kontrola souboru s návrhy kampaní PŘED nahráním (čisté funkce — jdou zkoušet bez prohlížeče).
// V souboru jsou obrázky jen jako klíče (do úložiště se ukládají až při nahrání), proto se tu počítají
// odkazy na obrázky, ne už uložené adresy „ads/…“.
const list = (v) => (Array.isArray(v) ? v.filter(Boolean) : [])
/** Kolik obrázků vyhledávací kampaň v souboru má (u kampaně i u sestav slov). */
export const fileImageCount = (it) => list(it?.images).length + list(it?.groups).reduce((n, g) => n + list(g?.images).length, 0)
/** Vyhledávací kampaně ze staršího souboru: bez obrázků nebo bez loga — takový návrh by se stejně nezaložil. */
export const oldSearchItems = (items) => list(items).filter(it => it?.platform !== 'meta_ads' && (it?.type || 'search') === 'search' && (fileImageCount(it) === 0 || !it?.logo))
