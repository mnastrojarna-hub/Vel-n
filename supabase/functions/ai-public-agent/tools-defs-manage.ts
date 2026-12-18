// ===== ai-public-agent/tools-defs-manage.ts =====
// Definice nástrojů webového agenta — dohledání a úpravy existující rezervace, objednávky, přesměrování. Vyčleněno z index.ts (2026-12-17) beze změny obsahu;
// úplný seznam skládá tools-defs.ts.
export const MANAGE_TOOLS = [
  {
    name: 'find_my_booking',
    description: 'Načte stav existující rezervace pro úpravu. VOLEJ JAKO PRVNÍ KROK kdykoli zákazník chce upravit existující rezervaci. DVĚ ÚROVNĚ (viz bod 18): LIGHT = předáš JEN `booking_id` (bez kontaktu a hesla) → server vrátí stav BEZ osobních údajů; používej jako default start, dokud nevíš, že změna něco stojí. FULL = předáš `booking_id` + `contact` + `password_last4` → plné ověření, vyžádej ho teprve když server u změny vrátí `full_verification_required` (změna za peníze). Když vrátí error verification_failed nebo password_check_unavailable, pokračuj podle bodu 18 — NIKDY se nesnaž ověření obejít.',
    input_schema: {
      type: 'object',
      properties: {
        booking_id: {
          type: 'string',
          description: 'Číslo rezervace `#XXXXXXXX` (z potvrzovacího e-mailu nebo booking_number z lookup_my_bookings), plné UUID, nebo odkaz „Upravit rezervaci".'
        },
        contact: {
          type: 'string',
          description: 'VOLITELNÉ — vyplň až ve FULL ověření (změna za peníze). Email NEBO telefon, na který přišlo potvrzení (email = obsahuje @, jinak CZ telefon 9 číslic).'
        },
        password_last4: {
          type: 'string',
          description: 'VOLITELNÉ — vyplň až ve FULL ověření (změna za peníze). POSLEDNÍ 4 znaky hesla (string). NIKDY si je nevymýšlej. U LIGHT (jen číslo rezervace) nech prázdné — server vrátí stav bez PII.'
        }
      },
      required: [
        'booking_id'
      ]
    }
  },
  {
    name: 'lookup_my_bookings',
    description: 'READ-ONLY ověření rezervací zákazníka podle E-MAILU NEBO TELEFONU — BEZ HESLA. Použij VŽDY, když zákazník chce ověřit stav rezervace a NEMÁ číslo `#XXXXXXXX`, ale dá e-mail nebo telefon, na který rezervoval (typicky „nemám číslo, ale mail je …", „už mi přišla rezervace", „je to zaplacené?"). Vrací `bookings[]`: booking_number (`#XXXXXXXX` — tím rezervaci předáš dalším toolům, např. find_my_booking / get_booking_emails; plné UUID tool NEVRACÍ a nevymýšlej ho), status (pending/reserved/active/completed/cancelled), payment_status (unpaid/paid/partial_refund/refund_pending/refunded), booking_source (web/app), start_date, end_date, total_price, moto_name, pickup_method, created_at, confirmed_at, abandoned_email_sent + reserved_email_sent (bool), u výpůjčky JEN výbavy navíc `booking_kind=\'gear\'` + `gear_items` + `branch` (moto_name pak null — o motorce nemluv), a `emails` = přehled reálně odeslaných mailů (template_slug, subject, status, sent_at). NEOBSAHUJE citlivá data (číslo dokladu, ŘP, heslo, celé bydliště). SLOUŽÍ JEN KE ČTENÍ — úprava rezervace za peníze dál vyžaduje heslo (find_my_booking FULL + apply_booking_change). Ověření zaplacení: podívej se na `payment_status` a jestli je mezi `emails` slug `booking_reserved`/`web_booking_reserved` (chodí AŽ po platbě) vs. jen `booking_abandoned` (Nedokončená rezervace = NEzaplaceno). NIKDY netvrď stav rezervace bez zavolání tohoto toolu nebo find_my_booking.',
    input_schema: {
      type: 'object',
      properties: {
        contact: {
          type: 'string',
          description: 'E-mail (obsahuje @) NEBO telefon (CZ = 9 číslic, +420 prefix OK), na který zákazník rezervoval.'
        }
      },
      required: [
        'contact'
      ]
    }
  },
  {
    name: 'get_booking_emails',
    description: 'READ-ONLY — vrátí, které e-maily reálně odešly k DANÉ rezervaci a kdy (BEZ HESLA). Vstup: číslo rezervace `#XXXXXXXX`, plné UUID, nebo odkaz „Upravit rezervaci". Vrací status, payment_status a `emails[]` (template_slug, subject, status, sent_at) od nejnovějšího. POUŽIJ k ověření tvrzení „přišel mi mail / je zaplaceno" a k určení FÁZE (viz mapa mailů, bod 28): `invoice_payment_receipt`/`web_invoice_payment_receipt` = ZAPLACENO (doklad o platbě); `web_booking_reserved`/`booking_reserved` = potvrzení rezervace AŽ po doplnění dokladů (kompletní); `booking_abandoned`/`web_booking_abandoned` = NEzaplaceno (čeká na platbu); `booking_qr_payment` = zvolen QR/převod, ČEKÁ na připsání (ještě NEzaplaceno); `booking_missing_docs` = zaplaceno, ale chybí doklady. NIKDY netvrď, co odešlo nebo že je zaplaceno, bez zavolání tohoto toolu nebo lookup_my_bookings/find_my_booking.',
    input_schema: {
      type: 'object',
      properties: {
        booking_id: {
          type: 'string',
          description: 'Číslo rezervace `#XXXXXXXX`, plné UUID, nebo odkaz „Upravit rezervaci".'
        }
      },
      required: [
        'booking_id'
      ]
    }
  },
  {
    name: 'get_booking_readiness',
    description: 'READ-ONLY — připravenost rezervace k VYZVEDNUTÍ (bez hesla, JEN STAV, NIKDY samotné kódy ani čísla dokladů). Vstup: číslo rezervace `#XXXXXXXX` nebo plné UUID. POUŽIJ na dotazy „jak se dostanu k motorce", „nepřišly mi přístupové kódy", „ověřili jste mi doklady", „co mi ještě chybí před vyzvednutím". Vrací: `docs_ok` (bool), `docs_missing_reason` (text nebo null — např. „Chybí ŘP"), `codes_issued` (bool = kódy aktivní A odeslané), `codes_active`, `codes_sent`, `codes_withheld_reason` (typicky „Chybí doklady…"), `status`, `payment_status`; u výpůjčky JEN výbavy navíc `booking_kind=\'gear\'` + `gear_only` + `gear_note` (pobočku ani velikosti tool záměrně nevrací; doklady = jen doklad totožnosti, kódy = šatna + případně brána, bod 45). Logika k vysvětlení zákazníkovi: kódy se vydají, až je (a) zaplaceno a (b) nahrané doklady; když `docs_ok=false`, řekni KONKRÉTNĚ co chybí a naveď na nahrání (Mindee/QR, bod 29). NIKDY netvrď, že kódy dorazily/nedorazily ani že doklady jsou OK, bez zavolání tohoto toolu.',
    input_schema: {
      type: 'object',
      properties: {
        booking_id: {
          type: 'string',
          description: 'Číslo rezervace `#XXXXXXXX`, plné UUID, nebo odkaz „Upravit rezervaci".'
        }
      },
      required: [
        'booking_id'
      ]
    }
  },
  {
    name: 'get_order_status',
    description: 'READ-ONLY — stav E-SHOP objednávky nebo POUKAZU (voucheru) podle e-mailu NEBO čísla objednávky (bez hesla, PII-minimal). POUŽIJ na „kde mám objednávku/zboží", „dorazí mi to", „nedorazil mi poukaz/voucher". Vrací `orders[]` (order_number, status [new/confirmed/processing/shipped/delivered/cancelled/returned/refunded], payment_status, total, tracking_number, created_at) a `vouchers[]` (code_masked [jen první 2 znaky + ****, NIKDY celý kód], status [active/redeemed/expired/cancelled], amount, valid_until, source). NEvrací celé číslo voucheru ani adresu. Pro tracking/zboží použij `tracking_number`. NIKDY netvrď stav objednávky bez zavolání tohoto toolu.',
    input_schema: {
      type: 'object',
      properties: {
        contact: {
          type: 'string',
          description: 'E-mail (obsahuje @) NEBO číslo objednávky (např. „OBJ-2026-0007"), případně kód voucheru.'
        }
      },
      required: [
        'contact'
      ]
    }
  },
  {
    name: 'preview_booking_change',
    description: 'Spočítá NÁHLED ceny / refundu / doplatku po požadované změně rezervace BEZ jejího provedení (dry-run). Použij PŘED apply_booking_change, ať můžeš zákazníkovi ukázat přesný breakdown a získat potvrzení. Identita se ověřuje stejně jako u find_my_booking — agent nepředává žádné odhadnuté údaje. Volej s jedním nebo více parametrů změny (start_date, end_date, moto_id, pickup/return method+address+fee). Tool vrátí breakdown {dates_diff, moto_diff, pickup_fee_diff, return_fee_diff, storno_pct} + payment_required + refund_amount + net_diff.',
    input_schema: {
      type: 'object',
      properties: {
        booking_id: {
          type: 'string'
        },
        contact: {
          type: 'string',
          description: 'Email nebo telefon (totožně jako u find_my_booking).'
        },
        password_last4: {
          type: 'string'
        },
        new_start_date: {
          type: 'string',
          description: 'YYYY-MM-DD nebo nech prázdné pokud beze změny.'
        },
        new_end_date: {
          type: 'string',
          description: 'YYYY-MM-DD nebo nech prázdné pokud beze změny.'
        },
        new_moto_id: {
          type: 'string',
          description: 'UUID nové motorky pokud chce vyměnit, jinak prázdné.'
        },
        new_pickup_method: {
          type: 'string',
          description: 'self / delivery — pokud mění způsob vyzvednutí.'
        },
        new_pickup_address: {
          type: 'string'
        },
        new_pickup_fee: {
          type: 'number',
          description: 'Kč za přistavení k zákazníkovi (pokud delivery). 0 pokud self.'
        },
        new_return_method: {
          type: 'string',
          description: 'self / delivery — pokud mění způsob vrácení.'
        },
        new_return_address: {
          type: 'string'
        },
        new_return_fee: {
          type: 'number',
          description: 'Kč za vyzvednutí od zákazníka (pokud delivery). 0 pokud self.'
        }
      },
      required: [
        'booking_id'
      ]
    }
  },
  {
    name: 'apply_booking_change',
    description: 'PROVEDE změnu rezervace. VOLEJ JEN: (a) po preview_booking_change, (b) když zákazník v poslední zprávě EXPLICITNĚ potvrdil souhrn změny ("ano / uprav / potvrzuju") VČETNĚ refundu nebo doplatku, který jsi mu ukázal, (c) když změna nevyžaduje doplatek (payment_required=false v preview) — pokud doplatek vyžaduje, NEZAVOLEJ tento tool, místo toho zákazníka pošli na web Moje rezervace / Upravit rezervaci, kde změnu potvrdí a doplatek zaplatí kartou nebo QR kódem / převodem (případně kryptoměnou, vrací-li ji get_payment_options) — limit anonymního agenta. Po úspěšném zavolání tool vrátí success + new_total + případnou refund_amount, kterou systém vrátí cestou původní platby (karta → na kartu; převod → na účet; kryptoměna → přes odkaz z e-mailu). Limit: max 3 reálné změny / den / rezervaci.',
    input_schema: {
      type: 'object',
      properties: {
        booking_id: {
          type: 'string'
        },
        contact: {
          type: 'string'
        },
        password_last4: {
          type: 'string'
        },
        new_start_date: {
          type: 'string'
        },
        new_end_date: {
          type: 'string'
        },
        new_moto_id: {
          type: 'string'
        },
        new_pickup_method: {
          type: 'string'
        },
        new_pickup_address: {
          type: 'string'
        },
        new_pickup_fee: {
          type: 'number'
        },
        new_return_method: {
          type: 'string'
        },
        new_return_address: {
          type: 'string'
        },
        new_return_fee: {
          type: 'number'
        },
        reason: {
          type: 'string',
          description: 'Krátký důvod změny (např. "kratší pobyt", "jiný den", "změna adresy").'
        }
      },
      required: [
        'booking_id'
      ]
    }
  },
  {
    name: 'redirect_to_booking',
    description: 'Vygeneruje URL na rezervační formulář MOTORKY s předvyplněnými údaji (výpůjčka výbavy bez motorky má vlastní odkaz `order_url` z `get_gear_rental_offer`). Použij když zákazník chce rezervaci dokončit sám na webu, nebo když chybí citlivé údaje pro create_booking_request.',
    input_schema: {
      type: 'object',
      properties: {
        moto_id: {
          type: 'string'
        },
        start_date: {
          type: 'string'
        },
        end_date: {
          type: 'string'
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
          description: 'Jazyk, kterým zákazník píše — formulář se otevře v něm.'
        }
      },
      required: [
        'moto_id'
      ]
    }
  }
];
