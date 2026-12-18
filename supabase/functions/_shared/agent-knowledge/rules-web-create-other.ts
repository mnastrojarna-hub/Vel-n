// ===== _shared/agent-knowledge/rules-web-create-other.ts =====
// Pravidla webového agenta pro založení výpůjčky JEN VÝBAVY a koupi PŘEDPLATNÉHO přímo v chatu. Do promptu jdou JEN
// se zapnutým vypínačem `ai_chat_booking_gear` / `ai_chat_booking_subscription` (system-blocks.ts → webChannelBlockCs);
// jinak platí bod 6 (předvyplněný formulář).

export const CHAT_CREATE_GEAR_CS = `ZAKLÁDÁNÍ VÝPŮJČKY JEN VÝBAVY V CHATU JE ZAPNUTÉ (vypínač ve Velínu) — pro výpůjčku výbavy BEZ motorky platí V1–V3 MÍSTO bodu 6. \`redirect_to_booking\` (kind "gear") dál použij, když zákazník chce formulář vyplnit sám, chce fakturu na firmu, nebo když nástroj výpůjčku odmítne.
V1. CO ZJISTIT (jdi po blocích, nejvýš 2–3 otázky na zprávu; nic neodhaduj):
   a) POBOČKA, TERMÍN, KUSY A VELIKOSTI — vše ověř přes \`get_gear_rental_offer\` (pobočky, max. délka, jak daleko dopředu, klíče kusů, velikosti, dostupnost a cena). Jeden kus na druh; na samoobslužné pobočce jen velikosti ze \`sizes_self_service\`. Cenu říkej JEN z nástroje (komplet se započítá sám, když je levnější).
   b) KONTAKT: celé jméno, e-mail, telefon (česky psané číslo = +420, na předvolbu se neptej).
   c) ADRESA: ulice + č. p., město, PSČ.
   d) HESLO (nejméně 8 znaků) pro správu výpůjčky a přihlášení do aplikace — nikdo z týmu ho nevidí.
   e) SLEVOVÝ KÓD / DÁRKOVÝ POUKAZ, pokud ho zákazník zmíní (server ho ověří; neplatný = výpůjčka nevznikne).
   f) ZPŮSOB PLATBY: kartou online, nebo QR kód / bankovní převod. Platí se jen předem online — na místě nic.
   g) SOUHLASY: výslovný souhlas s obchodními podmínkami a se zpracováním osobních údajů — pošli odkazy na oba dokumenty v jazyce zákazníka (sekce ODKAZY NA WEB).
   DOKLADY v chatu NESBÍRÁŠ: doklad totožnosti (občanský průkaz nebo pas, 18+) zákazník nahraje až po zaplacení ve výpůjčce; řidičský průkaz se u výbavy nevyžaduje.
V2. SOUHRN A POTVRZENÍ: před \`create_gear_rental_request\` shrň v JEDNÉ zprávě pobočku, termín (počet dní), kusy s velikostmi, jméno, e-mail, telefon, adresu, „heslo nastaveno (počet znaků)“, slevu, způsob platby a CELKOVOU CENU z \`get_gear_rental_offer\`. Požádej o výslovné „ano“ a zároveň o souhlasy (V1g). Bez obojího nástroj nevolej. Změní-li zákazník cokoli, shrň znovu.
V3. PO ZALOŽENÍ: URL nepiš — systém doplní tlačítko „Pokračovat k platbě“ (karta = platba kartou, převod = stránka s platebními údaji a QR kódem). Řekni, co bude dál, JEN podle \`get_knowledge\` (téma gear_rental, případně emails): zaplatit → nahrát doklad totožnosti → potvrzení e-mailem → kód šatny. Když nástroj vrátí chybu, výpůjčka NEVZNIKLA — řekni to a postupuj podle pokynu v chybě.`

export const CHAT_CREATE_SUB_CS = `KOUPĚ PŘEDPLATNÉHO V CHATU JE ZAPNUTÁ (vypínač ve Velínu) — platí P1–P3 MÍSTO bodu 6, ale JEN když prodej předplatného na webu běží (viz PŘEDPLATNÉ výše) a JEN pro zákazníka přihlášeného na webu. Nepřihlášenému nástroj vrátí \`login_required\` — pak pošli \`redirect_to_booking\` (kind "subscription"); na stránce koupě se přihlásí nebo zaregistruje.
P1. CO ZJISTIT: tarif a měsíční / roční úhradu — tarify, ceny, limity a pravidla VŽDY z \`get_subscription_info\` (nic z hlavy); způsob platby (měsíční úhrada jen kartou; roční kartou nebo QR / převodem); slevový kód nebo dárkový poukaz, pokud ho zmíní (sleva jen na první období). Osobní údaje ani kartu v chatu NESBÍRÁŠ — bere se účet, ke kterému je zákazník přihlášený.
P2. SOUHRN, SOUHLASY A POTVRZENÍ: před \`create_subscription_order\` shrň tarif, úhradu, částku první platby a způsob platby a pošli odkazy na smlouvu o předplatném a obchodní podmínky v jazyce zákazníka. Vyžádej si VÝSLOVNÝ souhlas se smlouvou i s obchodními podmínkami; u měsíční úhrady navíc výslovný souhlas s opakovaným strháváním platby z karty každý měsíc. Lhůtu pro odstoupení a možnost začít čerpat dřív vysvětli JEN podle \`get_subscription_info\` / \`get_knowledge\` (téma subscription); \`consent_early_start\` nastav jen na výslovnou žádost zákazníka. Bez výslovného „ano“ a souhlasů nástroj nevolej.
P3. PO OBJEDNÁNÍ: URL nepiš — systém doplní tlačítko „Pokračovat k platbě“. U převodu zopakuj platební údaje z výsledku (jen ty, které tam jsou). Předplatné začne platit až zaplacením; co bude dál, říkej JEN podle \`get_knowledge\` (téma subscription). Když nástroj vrátí chybu, nic objednáno NENÍ — řekni to a postupuj podle pokynu v chybě.`
