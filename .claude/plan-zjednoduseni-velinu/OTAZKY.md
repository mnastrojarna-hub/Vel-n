# Zjednodušení Velínu — OTÁZKY PRO MAJITELE (2026-12-29)

U každé otázky je doporučení a co se stane bez odpovědi. Bez odpovědi se nikdy neudělá nic, co by změnilo
chování — jen bezpečnější z možností. **Tučně** = potřebuji před další etapou.

## Rozhodnuto majitelem 2026-12-29

- **1 — úkony jen podle času**: stanou se body kontroly při velkém servisu podle km; samostatně nevyskakují.
- **4 — průchod běžícím Velínem**: nebude. Místo něj seznam k ověření majitelem — `KONTROLA_NAZIVO.md`.
- **5 — tržby**: závazný zdroj jsou doklady (faktury − dobropisy), v celém Velínu.
- **Servis × výpůjčky** (2026-12-29): plánovaný servis neblokuje, dokud obsluha nepotvrdí termín (s kontrolou
  rezervací); ruční přesun do servisu a urgentní servis blokují hned — `OPRAVENO_2.md` §7.
- **13 — schovat**: Zaměstnanci, Státní správa, AI Ředitel a zvonek AI, žluté bloky. Provedeno jen to, co
  hlubší kontrola dovolila — viz `OPRAVENO.md` §5; zbývá rozhodnout 13b níže.
- **9 — zápisy při otevření stránky**: ano, přesunout na server („Jo, tak dej zápis přes server.“).
- **12 — co smí zaměstnanec**: stačí skrývání sekcí v menu, omezení rolí v databázi se nedělá.
- **13a — AI Ředitel**: nastavení tří agentů do AI Copilota (záložka „Agenti“), AI Ředitel pryč z menu.
- **Ostatní otázky**: majitel s plánem souhlasí „ve podstatě se vším“ → platí uvedená doporučení. Výjimka:
  14 (datová schránka) se nezapíná a každá změna databáze jde vždy nejdřív jako text ke schválení.

## Servis (etapa 1)

**1. Úkony předepsané jen časem** (brzdová kapalina po 2 letech, chladicí kapalina, baterie, prohlídka před
sezónou — 31 předvoleb bez km). Dny rušíme, takže: (a) stanou se body kontroly při velkém servisu podle
km — samostatně nevyskakují; (b) převést na km (např. brzdová kapalina každých 20 000 km); (c) zrušit bez
náhrady. Doporučení: (a). Bez odpovědi: (a).

**2. STK zůstává podle data** (zákonný termín) ve vlastní záložce. Doporučení: ano. Bez odpovědi: zůstává.

**3. Motorky v motohodinách** (3 kusy): práh „do 10 MH“ místo 1 000 km. **Tři motorky nemají km při
nákupu** (KTM 1290 Super Adventure, CF MOTO 800 MT, KTM SX 50) — bez toho nejde spočítat první servis.
Doporučení: doplnit km při nákupu; do té doby počítat od prvního zapsaného servisu. Bez odpovědi: tak.

## Přístup

**4. Průchod běžícím Velínem tlačítko po tlačítku.** Nemám přihlášení. Možnosti: (a) dočasný účet Velínu
jen pro tento průchod — heslo se zadá do nastavení cloudového prostředí (ne do chatu), po průchodu se účet
smaže; procházím s pojistkou, která zastaví každý zápis (ověřená — viz `OPRAVENO.md` §3); (b) bez průchodu,
dál jen z kódu a snímku databáze. Pozor: účet Velínu jen pro čtení dnes neexistuje (otázka 12), ochranou je
ta pojistka. Doporučení: (a). Bez odpovědi: (b).

## Čísla (etapy 3 a 4)

**5. Tržby — který zdroj je závazný?** (a) doklady (faktury − dobropisy) — tak už počítá Dashboard a
Finance; (b) cena zaplacených rezervací — tak počítá Analýza; (c) účetní záznamy — tak počítají Statistiky,
ale příjmy v nich nejsou spolehlivé. Doporučení: (a) všude, v Analýze rozpadnuté na motorku a pobočku přes
rezervaci dokladu. Bez odpovědi: (a).

6. **Vytížení** = obsazené dny / dny, kdy byla motorka v provozu (ve flotile, ne v servisu, ne v zavíracím
období pobočky), za zvolené období. Dnes 6 různých vzorců. Doporučení: tento jeden. Bez odpovědi: tento.

7. **Částka v seznamu rezervací** ukazuje zaplacené doklady, detail cenu rezervace; řazení a filtr jedou
podle ceny. Doporučení: v seznamu cena rezervace a u rozdílu drobná poznámka „zaplaceno X“. Bez odpovědi:
neměním.

8. **Zaplacená rezervace, kterou nikdo nepřevzal a termín skončil**: štítek říká „Dokončeno“, filtr
„Dokončeno“ ji nenajde. Doporučení: štítek „Nepřevzato“ a filtr podle štítku. Bez odpovědi: jen sladím
filtr se štítkem.

9. **Stránky, které při otevření samy zapisují** (Rezervace: aktivace, oprava stavu, konečné faktury;
Flotila: návrat motorek do provozu). Doporučení: jen server, obrazovka čte. Bez odpovědi: přesunu po
ověření, že server dělá totéž; kde ne, pošlu nejdřív návrh.

10. **Plánovací záložky Analýzy** (Optimální flotila, Doporučení přesunů, Doporučení lokací, Kalkulace
cen) stojí na odhadech a pevných konstantách. Doporučení: schovat, dokud nebudou na skutečných číslech.
Bez odpovědi: sloučím pod jednu záložku s nápisem „odhad“.

11. **Zdroje rezervací a návštěvnost** jen v Marketingu → Měření (z Analýzy pryč). Doporučení: ano.

## Co se používá (etapy 5 a 9)

**12. Co smí zaměstnanec.** Role (Operátor / Manažer / Prohlížeč) dnes nic neomezují — rozdíl dělá jen
seznam sekcí v menu; v databázi smí každý účet Velínu totéž co majitel. (a) stačí skrývání sekcí; (b)
„Prohlížeč“ opravdu jen pro čtení a mazání, vratky, ceník, přepínače funkcí a uživatelé jen majitel.
Doporučení: (b) — větší práce, změna v databázi. Bez odpovědi: zůstává (a).

**13a. AI Ředitel — co z něj nechat?** Celý schovat nejde: jsou v něm nastavení tří živých agentů (SOS
Agent, Web Agent, Správce zpráv) a tři funkční tlačítka (Briefing, Priority, Zdraví agentů — každé zavolá
AI). Zbytek (Nálezy agentů, Nastavení, Autonomie, Učení) žije jen v prohlížeči. Návrh: (a) nastavení tří
agentů přestěhovat do AI Copilota jako záložku „Agenti“ a AI Ředitele z menu vyřadit; (b) nechat AI Ředitele
s těmi šesti funkčními záložkami a čtyři prohlížečové schovat. Doporučení: (a). Bez odpovědi: beze změny.

**13b. Firemní údaje** zůstaly pod „Státní správa“ (posílá tam i upozornění banky). Chcete je přesunout pod
Finance nebo do budoucího „Nastavení“? Znamená to i úpravu textu toho upozornění v databázi. Doporučení:
přesunout až s novým menu (etapa 9). Bez odpovědi: zůstává.

13c. **Zbývá rozhodnout, zda odstranit**: hromadný e-mail zákazníkům (funkce na serveru neexistuje) a
„Daňové podklady“ (nejde se na ně dostat). Bez odpovědi: nechávám.

13d. **Cena pojištění motorky** se dosazuje do dokumentů, ale ve Velínu ji nejde zadat (jen vidět v nyní
skryté záložce Pojistky). Doporučení: přidat pole do detailu motorky. Bez odpovědi: beze změny.

14. **Datová schránka**: opravit překlep = poprvé zapnout skutečné odesílání. Bez odpovědi: neměním.

15. **Slovník**: kóje (ne box) · výbava (ne příslušenství / oblečení) · poukaz (ne voucher) · slevový kód
(ne promo kód). Bez odpovědi: tato slova.

16. **Kalendář všech rezervací** neukazuje motorky v servisu (v zimě 22 z 27) — zmizí i jejich rezervace.
Doporučení: ukazovat všechny kromě trvale vyřazených. Bez odpovědi: neměním.

17. **Pobočka v zavíracím období** má štítek „Otevřená“. Doporučení: „Otevřená · zavřeno do …“.
Bez odpovědi: neměním.

## Marketing (etapa 8)

18. **Strop útraty 0 Kč** dnes pro pojistku znamená „bez stropu“, obrazovka píše „stropy 0 Kč“.
Doporučení: 0 = neutrácet nic (přísnější). Bez odpovědi: pojistku neměním, opravím jen text na „bez stropu“.

19. **Kdo smí schvalovat** (díly, kampaně, rozpočty) — jen majitel, a má to být na obrazovce vidět?
Bez odpovědi: jen majitel, doplním nápis.

20. **Jedno období pro celé Měření** (dnes bloky 30 / 30 / 90 / 28 dní). Bez odpovědi: jeden přepínač nahoře.

## Pobočky (etapa 7)

21. **Věci pro technika** (zapojení, diagnostika, příkazy jednotce): dnes je odkrývá přepínač uložený v
prohlížeči. Doporučení: vlastní oblast jen pro majitele / technika. Bez odpovědi: přepínač zůstane.

22. **Restart jednotky**: jedno tlačítko restartuje hned, druhé počká, až u jednotky nikdo není.
Doporučení: vždy počkat; „hned“ jen s potvrzením. Bez odpovědi: přidám potvrzení, chování neměním.
