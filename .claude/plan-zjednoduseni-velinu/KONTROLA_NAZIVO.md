# Kontrola v běžícím Velínu — seznam pro majitele (2026-12-29)

Majitel rozhodl: průchod běžícím Velínem dělat nebudu (nemám přihlášení). Rozpory proto znám z kódu a ze
snímku databáze, ne ze skutečných čísel. Tenhle seznam je k rychlému ověření na skutečných datech — u
každého bodu stačí napsat „sedí“ / „nesedí“ a případně obě čísla. Nic z toho nic nezapisuje, jen se dívá.
(Od nasazení 2026-12-29 už pouhé otevření obrazovek stavy neopravuje — dělá to server.)

## A. Po sloučení větve — fungují opravy? (`OPRAVENO.md`)

| # | Kde | Co má být vidět |
|---|---|---|
| 1 | Finance → Přehled, graf dole | sloupce výdajů už nejsou nulové (pokud v měsíci nějaké výdaje jsou) |
| 2 | Dashboard | „pod minimem“ ukazuje stejný počet jako Logistika zboží → Sklad |
| 3 | Zvonek vpravo nahoře | počet nepřečtených zpráv = odznak u „Zprávy“ v menu |
| 4 | Pobočky → detail → Motorky | stavy „Aktivní / V servisu“ (stejná slova jako ve Flotile), u motohodin „MH“ |
| 5 | Logistika zboží → Dostupnost | dnešní sloupec je opravdu dnešek |
| 6 | SOS → příští případ s náhradní motorkou | tlačítka „Motorka na cestě“ a „Doručeno“ změní stav a pošlou zprávu |
| 7 | Menu | „Zaměstnanci“ nejsou; „Státní správa“ otevře rovnou Firemní údaje; vpravo nahoře jen jeden zvonek |
| 8 | Žluté bloky „DIAGNOSTIKA“ | vypnout: vpravo dole „LOG“ → „Žluté bloky: vypnout“ |
| 9 | Servis → K řešení | jen motorky po termínu nebo do 1 000 km, nikde dny ani data |
| 10 | Servis → V servisu | naplánovaný servis má pruh „Potvrdit termín“; uplynulé plány jsou v „Čeká na potvrzení termínu“; zapomenuté záznamy dokončit — taková motorka má obsazený dnešek a zítřek |
| 11 | Flotila → motorka → Rezervace | nepotvrzený plán servisu je čárkovaně žlutý a jde půjčit, potvrzený je červený |
| 12 | Servis → KTM SX 50, SX 50 Replica, Yamaha PW 50 | intervaly 100 MH; u KTM SX 50 ověřit, že 1100 na počítadle jsou motohodiny |

## B. Rozpory — porovnat dvě místa

| # | Porovnat | Očekávám | Rozpor |
|---|---|---|---|
| 1 | **Tržby za prosinec**: Dashboard × Finance → Přehled × Analýza → Statistiky („Tržby vs. náklady“) × Analýza → Výkon poboček | tři až čtyři různá čísla | P1 |
| 2 | **Vytížení**: Dashboard „Využití flotily“ × Flotila „Nejvíce vytížené“ × Analýza → Výkon motorek (táž motorka) | různá procenta | P2, F3 |
| 3 | **Další servis jedné motorky**: Servis × Flotila → detail → Info × sloupec „Další servis“ v seznamu Flotily | jinde „po termínu“, jinde v pořádku | S1, S2 |
| 4 | **Rezervace zaplacená, nepřevzatá, termín už skončil** (pokud nějaká je): štítek v seznamu × filtr „Dokončeno“ | štítek „Dokončeno“, filtr ji nenajde | R1 |
| 5 | **Částka** u rezervace, kde se doplácelo nebo vracelo: seznam × detail | dvě různé částky | R4 |
| 6 | Filtr platby „Zaplaceno“ v Rezervacích | objeví se i řádky se štítkem „Čeká na vrácení“ | R3 |
| 7 | **Motorka v servisu s budoucí rezervací**: Kalendář všech rezervací × kalendář v detailu motorky | v prvním chybí motorka i rezervace | F2 |
| 8 | **Pobočka v zavíracím období**: štítek v seznamu poboček × záložka Zavírací období | „Otevřená“ × „Zavřeno teď“ | B2 |
| 9 | Dashboard „motorek v servisu“ × Servis „V servisu“ | v zimě 22 × pár záznamů | S6 |
| 10 | Zákazník s více rezervacemi: počet a průměr v seznamu × jeho detail | seznam počítá i zrušené a nezaplacené | K2 |
| 11 | Marketing → Měření: dlaždice „Zaplacené rezervace“ × sloupec v tabulce pod ní | dlaždice vyšší (počítá i vrácené) | P5 |
| 12 | Marketing → Kampaně: text o stropech útraty, když je strop 0 | píše „0 Kč“, pojistka to bere jako „bez stropu“ | M1 |
| 13 | Rezervace: počet nahoře × počet řádků na stránce při filtru „nadcházející“ nebo podle modelu | nesedí | R5 |

Cokoli z části B, co „sedí“ (čísla jsou stejná), z plánu vyškrtnu — a naopak: jakýkoli další rozpor, na
který narazíte, stačí nadiktovat (kde a jaká dvě čísla).
