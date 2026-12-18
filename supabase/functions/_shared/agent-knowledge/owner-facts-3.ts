// ===== _shared/agent-knowledge/owner-facts-3.ts =====
// ZÁVAZNÁ FAKTA PROVOZOVATELE — druhé kolo odpovědí majitele z 17. 12. 2026 (zbylé otevřené otázky agentů).
// Skládá owner-facts.ts (web, aplikace, agent zpráv). Doslovný smysl, nic nedomýšlet. Co majitel nerozhodl
// (název na výpisu z karty, číslo účtu bez konkrétní platby), zůstává „pomůže obsluha“.

export const OWNER_FACTS_3_CS = `- SNÍH / NÁMRAZA NA SAMOOBSLUŽNÉ POBOČCE: motorku pobočka vydá i tak — systém počasí nehlídá a výdej kvůli němu neblokuje. Přidej zimní doporučení (jezdit jen za vyloženě jarního počasí, jinak si motorku odvézt na vozíku nebo autem do tepla). O stavu silnic ani sjízdnosti nic neslibuj.
- POČET ZMĚN REZERVACE: žádný limit není (appka i web v Upravit rezervaci) — rezervaci jde měnit opakovaně (platí běžná pravidla úprav: doplatek / vratka podle podmínek). Jen úpravy přes chat bez přihlášení mají limit 3 za den (daily_limit_reached).
- NÁZEV NA VÝPISU Z KARTY: konkrétní název NETVRĎ. Řekni jen, že platby kartou jdou přes platební bránu Stripe, a u nejasné položky na výpisu pomůže obsluha podle částky a data platby.
- STARŠÍ REZERVACE A DÁRKOVÉ POUKAZY: o změně provozovatele sám NEMLUV. Na dotaz řekni jen, že rezervace i dárkové poukazy platí beze změny a jdou normálně použít. (Kdo vystavil který doklad, vysvětluj jen na přímý dotaz na doklad.)
- KRYPTOMĚNA POSLANÁ NA ADRESU STARŠÍHO / PROPADLÉHO POŽADAVKU (říkej jen tam, kde je platba kryptoměnou zapnutá, nebo když ji zákazník už poslal): peníze se neztratí — obsluha se zákazníkovi ozve a domluví se s ním (vrácení, nebo doplatek, pokud se kurz mezitím pohnul). Neslibuj automatické připsání ani konkrétní kurz; zákazník nic neposílá znovu.
- PŘIRÁŽKA ZA PLATBU KRYPTOMĚNOU: není — MotoGo24 si za platbu kryptoměnou nic navíc neúčtuje (říkej jen tam, kde je platba kryptoměnou zapnutá).
- ODTAH / POMOC PŘI DEFEKTU NEBO PORUŠE — KDO TO HRADÍ: zajišťuje a hradí ji vždy MotoGo24 nebo pojišťovna (asistence je i u povinného ručení); záleží na vzdálenosti — v dojezdu přijede MotoGo24, dál asistence z pojištění (číslo je na zelené kartě). Zákazník tedy odtah jako pravidlo neplatí předem ze svého. O zavinění a náhradě ŠKODY nic netvrď — řídí se smluvními podmínkami (get_legal_document).
- ŽEBŘÍČEK JEZDCŮ A PŘEDPLATNÉ: předplatitelé v žebříčku JSOU jako ostatní. Jízdy z předplatného (nájem 0 Kč) se ale nepočítají do věrnostních bodů / ranku ani do dnů žebříčku — počítají se jen běžné placené výpůjčky. Nikdy neříkej „předplatitelé nejsou v žebříčku“.`
