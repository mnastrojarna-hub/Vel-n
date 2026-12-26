// ===== ai-public-agent/tools-defs-create.ts =====
// Definice nástroje pro založení rezervace MOTORKY přímo v chatu (create_booking_request). Do seznamu nástrojů se
// dostane JEN se zapnutým vypínačem `ai_chat_booking_moto` (viz tools-defs.ts → publicTools). Výbava a předplatné:
// tools-defs-create-2.ts.
export const CREATE_MOTO_TOOL = {
  name: 'create_booking_request',
  description: 'Vytvoří skutečnou rezervaci MOTORKY v systému (status pending) a spustí platbu — NIKDY ne pro výpůjčku výbavy bez motorky (ta má vlastní postup — viz ŽIVÝ STAV KANÁLU WEB). NOVÝ FLOW (platba PŘED doklady): čísla dokladů (OP/pas, ŘP) ANI jejich fotky se v chatu vůbec NESBÍRAJÍ — zákazník je doplní až PO zaplacení přímo v rezervaci na webu / v appce. NIKDY tedy nevyžaduj číslo OP, číslo ŘP, platnost ŘP ani sken/foto dokladu; s doklady zákazníka v chatu NEOTRAVUJ. ABSOLUTNÍ PODMÍNKY VOLÁNÍ (musí být splněny VŠECHNY): (1) máš vyplněna VŠECHNA povinná pole bez výjimky (moto_id, start_date, end_date, name, email, phone, street, city, zip, date_of_birth, password); (1b) máš consent_vop=true a consent_gdpr=true, protože zákazník v chatu VÝSLOVNĚ odsouhlasil VOP a zpracování osobních údajů (GDPR) — bez obou souhlasů tool NIKDY nevol (na webu jsou to povinné checkboxy, tady je nahrazuje výslovné „souhlasím"); (2) v poslední uživatelské zprávě je EXPLICITNÍ potvrzení rezervace ("ano / rezervuj / potvrzuju / pošli platbu") jako reakce na tvůj kompletní souhrn (motorka, termín, vyzvednutí/vrácení, extras, cena) VČETNĚ potvrzení souhlasů; (3) ŽÁDNÉ pole nesmí být odhadnuté nebo "doplněné z hlavy" — pokud zákazník údaj neřekl, doptej se a tool nevol. PLATEBNÍ METODA: parametr `payment_method` — "card" = online kartou (Stripe, okamžité potvrzení, default), "qr" = QR kód / bankovní převod (zákazník dostane číslo účtu + VS + QR; lhůtu k úhradě vrátí výsledek; potvrzení samo po připsání platby se správným VS). Zeptej se zákazníka, kterou chce, PŘED voláním. Po zavolání s "card" NEPIŠ URL platební brány do zprávy — systém automaticky doplní tlačítko "Pokračovat k platbě". Po zavolání s "qr" tool vrátí platební údaje (účet, IBAN, VS, částka) — ty je přehledně zopakuj v textu a řekni, že stejné údaje + QR kód dostal i e-mailem. PŘISTAVENÍ / VRÁCENÍ NA ADRESE, VOZÍK, FAKTURA NA FIRMU a jiné doplňky než příplatková výbava: tento tool je NEUMÍ — zavolej redirect_to_booking (formulář spočítá i cenu přistavení). Když tool vrátí chybu, rezervace NEVZNIKLA: neříkej opak a neposílej platební odkaz.',
  input_schema: {
    type: 'object',
    properties: {
      moto_id: {
        type: 'string'
      },
      start_date: {
        type: 'string',
        description: 'YYYY-MM-DD'
      },
      end_date: {
        type: 'string',
        description: 'YYYY-MM-DD'
      },
      name: {
        type: 'string',
        description: 'Celé jméno zákazníka (jméno + příjmení)'
      },
      email: {
        type: 'string'
      },
      phone: {
        type: 'string'
      },
      street: {
        type: 'string',
        description: 'POVINNÉ — Ulice + č.p. trvalého bydliště'
      },
      city: {
        type: 'string',
        description: 'POVINNÉ — Město trvalého bydliště'
      },
      zip: {
        type: 'string',
        description: 'POVINNÉ — PSČ'
      },
      country: {
        type: 'string',
        description: 'Stát, default CZ'
      },
      license_group: {
        type: 'string',
        enum: [
          'AM',
          'A1',
          'A2',
          'A',
          'B',
          'N'
        ],
        description: 'VOLITELNÉ — Skupina ŘP zákazníka, pokud ji z konverzace znáš (pomáhá při výběru motorky). "N" = bez ŘP (dětské motorky a terénní stroje — jen mimo veřejné komunikace). NENÍ povinná pro vytvoření rezervace — zákazník ji spolu s čísly dokladů doplní až po platbě.'
      },
      payment_method: {
        type: 'string',
        enum: [
          'card',
          'qr'
        ],
        description: 'Zvolená platební metoda: "card" = online kartou (Stripe, okamžité potvrzení; default když neuvedeno), "qr" = QR kód / bankovní převod (číslo účtu + VS; lhůtu k úhradě vrátí výsledek; potvrzení samo po připsání platby se správným VS). Zeptej se zákazníka PŘED voláním, kterou preferuje.'
      },
      password: {
        type: 'string',
        description: 'POVINNÉ — Heslo (min. 8 znaků) pro správu rezervace a přihlášení do appky MotoGo24.'
      },
      date_of_birth: {
        type: 'string',
        description: 'POVINNÉ — Datum narození zákazníka ve formátu YYYY-MM-DD. Web ho vyžaduje; nájemce (držitel smlouvy) musí být 18+.'
      },
      customer_language: {
        type: 'string',
        enum: [
          'cs',
          'en',
          'de',
          'es',
          'fr',
          'nl',
          'pl',
          'uk'
        ],
        description: 'POVINNÉ — jazyk, kterým zákazník v chatu PÍŠE (ne jazyk webu). Podle něj půjde smlouva, VOP, e-maily, SMS i platební stránka. Ruština/jiný jazyk → ten z 8, kterému zákazník rozumí (u cyrilice uk, jinak en).'
      },
      consent_vop: {
        type: 'boolean',
        description: 'POVINNÉ — nastav true JEN když zákazník v chatu VÝSLOVNĚ potvrdil souhlas s Všeobecnými obchodními podmínkami (VOP) a nájemní smlouvou. Jinak tool nevol a souhlas si nejdřív vyžádej.'
      },
      consent_gdpr: {
        type: 'boolean',
        description: 'POVINNÉ — nastav true JEN když zákazník VÝSLOVNĚ potvrdil souhlas se zpracováním osobních údajů (GDPR). Jinak tool nevol.'
      },
      marketing_consent: {
        type: 'boolean',
        description: 'VOLITELNÉ — souhlas s marketingem (newsletter/akce). true jen když zákazník souhlasil, jinak false. Nevynucuj.'
      },
      consent_photo: {
        type: 'boolean',
        description: 'VOLITELNÉ — souhlas s fotografováním dokladů (potřebné k ověření identity). Default true; nastav false jen když zákazník výslovně odmítne.'
      },
      promo_code: {
        type: 'string',
        description: 'Slevový kód NEBO kód dárkového poukazu (i ze Slevomatu), který zákazník chce uplatnit — nejdřív ho ověř přes validate_promo_or_voucher a cenu přes calculate_price. Server ho ověří znovu; neplatný kód = rezervace se NEVYTVOŘÍ a zákazníkovi to řekneš.'
      },
      note: {
        type: 'string'
      },
      pickup_time: {
        type: 'string',
        description: 'Čas vyzvednutí HH:MM — doptej se u VŠECH poboček (řídí slevu 50 % na 1. den při vyzvednutí od 12:00 a výpůjčce 2+ dny). POVINNÉ — bez něj rezervace nevznikne; neříká-li zákazník čas, zeptej se (nedoplňuj sám). U OBSLUŽNÉ pobočky nejdřív za 1 hodinu od teď (pražského času), u samoobslužné kdykoli od teď. U SAMOOBSLUŽNÉ pobočky: s časem od 12:00 (a slevou) kiosk vydá motorku i šatnu až od 12:00 v den začátku — řekni to zákazníkovi; čas VRÁCENÍ se tam nevolí.'
      },
      extras: {
        type: 'array',
        description: 'Příplatková výbava, kterou zákazník chce: passenger_gear = výbava spolujezdce, boots_rider = boty pro řidiče, boots_passenger = boty pro spolujezdce. Cenu dopočítá server z ceníku (get_extras_catalog → gear_pricing) — neposílej ji. Nic jiného sem nepatří: přistavení / vrácení na adrese, vozík a další doplňky jdou JEN přes rezervační formulář (redirect_to_booking).',
        items: {
          type: 'object',
          properties: {
            type: {
              type: 'string',
              enum: [
                'passenger_gear',
                'boots_rider',
                'boots_passenger'
              ]
            }
          },
          required: [
            'type'
          ]
        }
      },
      helmet_size: {
        type: 'string',
        description: 'Velikost helmy řidiče (velikost přesně ze seznamu get_extras_catalog → gear_pricing.sizes). SAMOOBSLUŽNÁ pobočka: POVINNÉ, pokud si helmu půjčuje (bez velikosti nedostane výbavu ani kód šatny); OBSLUŽNÁ: volitelné — vybere si na místě.'
      },
      jacket_size: {
        type: 'string',
        description: 'Velikost bundy řidiče (velikost přesně ze seznamu get_extras_catalog → gear_pricing.sizes). SAMOOBSLUŽNÁ pobočka: POVINNÉ, pokud si bundu půjčuje (bez velikosti nedostane výbavu ani kód šatny); OBSLUŽNÁ: volitelné — vybere si na místě.'
      },
      pants_size: {
        type: 'string',
        description: 'Velikost kalhot řidiče (velikost přesně ze seznamu get_extras_catalog → gear_pricing.sizes). SAMOOBSLUŽNÁ pobočka: POVINNÉ, pokud si kalhoty půjčuje (bez velikosti nedostane výbavu ani kód šatny); OBSLUŽNÁ: volitelné — vybere si na místě.'
      },
      boots_size: {
        type: 'string',
        description: 'Velikost bot řidiče (velikost přesně ze seznamu get_extras_catalog → gear_pricing.sizes). Za příplatek — když je chce, je velikost POVINNÁ (u samoobslužné pobočky bez ní není výbava ani kód šatny).'
      },
      gloves_size: {
        type: 'string',
        description: 'Velikost rukavic řidiče (velikost přesně ze seznamu get_extras_catalog → gear_pricing.sizes). SAMOOBSLUŽNÁ pobočka: POVINNÉ, pokud si rukavice půjčuje (bez velikosti nedostane výbavu ani kód šatny); OBSLUŽNÁ: volitelné — vybere si na místě.'
      },
      passenger_helmet_size: {
        type: 'string',
        description: 'Pokud bere spolujezdce — velikost jeho helmy. Za příplatek — když ji chce, je velikost POVINNÁ (u samoobslužné pobočky bez ní není výbava ani kód šatny).'
      },
      passenger_jacket_size: {
        type: 'string',
        description: 'Velikost bundy spolujezdce. Za příplatek — když ji chce, je velikost POVINNÁ (u samoobslužné pobočky bez ní není výbava ani kód šatny).'
      },
      passenger_pants_size: {
        type: 'string',
        description: 'Velikost kalhot spolujezdce. Za příplatek — když je chce, je velikost POVINNÁ (u samoobslužné pobočky bez ní není výbava ani kód šatny).'
      },
      passenger_boots_size: {
        type: 'string',
        description: 'Velikost bot spolujezdce. Za příplatek — když je chce, je velikost POVINNÁ (u samoobslužné pobočky bez ní není výbava ani kód šatny).'
      },
      passenger_gloves_size: {
        type: 'string',
        description: 'Velikost rukavic spolujezdce. Za příplatek — když je chce, je velikost POVINNÁ (u samoobslužné pobočky bez ní není výbava ani kód šatny).'
      }
    },
    required: [
      'moto_id',
      'start_date',
      'end_date',
      'name',
      'email',
      'phone',
      'street',
      'city',
      'zip',
      'date_of_birth',
      'password',
      'consent_vop',
      'consent_gdpr',
      'customer_language',
      'pickup_time'
    ]
  }
};
