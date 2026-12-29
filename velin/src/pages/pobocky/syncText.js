// ─── Kdy se změna z Velína dostane do jednotky — jediné znění pro všechny bloky ───
// Jednotka si nastavení stahuje každých 60 s (název pobočky, kódy, časování, hudba); změnu zapojení použije,
// až na pobočce neběží žádná relace (raspberry/motogo-box: sync.py, app.py).
export const SYNC_NOTE = 'Jednotka si změnu stáhne sama do 60 sekund, nebo hned tlačítkem „Načíst nastavení hned“.'
export const HW_SYNC_NOTE = 'Jednotka si změnu stáhne sama do 60 sekund (nebo hned tlačítkem „Načíst nastavení hned“) a použije ji, až v kójích nikdo nebude.'
export const SAVED_HW = `Uloženo. ${HW_SYNC_NOTE}`
