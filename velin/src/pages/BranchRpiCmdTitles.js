// ─── Vysvětlivky příkazů a stavů karty řídicí jednotky (pobocky/UnitCard, UnitTech, ZoneTile) ───────────
// Jeden zdroj textu: na PC bublina `title` u tlačítka/čipu, na dotyku (< 1024 px) tentýž text pod „i“
// (useTouchHintList / HintList v BranchRpiTouchHint.jsx) — jinak by byl na telefonu a tabletu nedosažitelný.

export const PIN_UNLOCK_TITLE = 'Okamžitě zruší blokaci zadávání na displeji pobočky; počítadlo chybných pokusů začne znovu od nuly.'
export const USB_RESETS_TITLE = 'Kolikrát health monitor za posledních 24 h odpojil a připojil modem na USB (poslední stupeň obnovy před rebootem).'
export const RNDIS_TITLE = 'EXPERIMENTÁLNÍ — jen s technikem u modemu. Přepne modem SIM7600 do režimu RNDIS (síťová karta usb0 bez ModemManageru). Při testu 26. 9. modem po přepnutí ÚPLNĚ zmizel z USB a vrátilo ho až fyzické odpojení a zapojení; na pobočce bez obsluhy by jednotka zůstala offline. Výsledek přijde do Hlášení a chyb (LTE_MODE); jednotka si nesoulad nastavení a modemu do 2 minut srovná sama.'
export const QMI_TITLE = 'Vrátí modem do původního režimu QMI (ModemManager). Internet vypadne na ~2 minuty.'
export const ALL_OFF_TITLE = 'Nouzové vypnutí: zhasne světla ve všech kójích i venku, zastaví hudbu, vypne signalizaci a odjistí relé. Dveře NEODEMYKÁ ani nezamyká. Použijte, když něco svítí nebo hraje a nemá.'
export const RESTART_WAIT_TITLE = 'Restartuje celou jednotku, ale počká, až u ní nikdo nebude. První pomoc, když displej nebo ovládání zlobí.'
export const SHELL_LOCK_TITLE = 'Zamkne volné psaní příkazů na displeji pobočky (připravená tlačítka terminálu zůstanou).'

// Dlaždice zóny
export const CONTACT_TITLE = 'Syrová hodnota dveřního vstupu z modulu (1 = kontakt sepnut mezi DI a DGND, 0 = rozpojeno; svorka COM na Relay (B) musí zůstat VOLNÁ) a úroveň, kterou program bere jako zavřeno (má být 1 — s 0 vypadá přerušený kabel jako zavřené dveře). „Změn od startu“ = kolikrát se vstup od startu jednotky změnil; 0 po otevření zámku = signál kontaktu nejde do modulu.'
export const POLARITY_TITLE = 'Prohodí úroveň „Zavřeno =“ u těchto dveří (0 ↔ 1) a uloží do zapojení — použijte, když program hlásí opačný stav, než dveře skutečně mají.'
export const ZONE_TEST_TITLE = 'Zkontroluje, že v této kóji funguje světlo, barevná signalizace a reproduktor — postupně je na chvíli zapne. Zámek se NESEPNE, takže se dveře neotevřou. Dělejte na prázdné kóji.'
export const CONTACT_TEST_TITLE = 'Jednotka 20 s sleduje dveřní kontakt této zóny. Během testu dveře otevřete a zase zavřete (skončete zavřenými). Výsledek za ~25 s na dlaždici a v Provoz → Hlášení jednotky: v pořádku / otočit polaritu / vstup se nemění (zapojení).'
