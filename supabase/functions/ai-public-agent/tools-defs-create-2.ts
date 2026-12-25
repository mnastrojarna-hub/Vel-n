// ===== ai-public-agent/tools-defs-create-2.ts =====
// Definice nástrojů pro založení výpůjčky JEN VÝBAVY (create_gear_rental_request) a koupi PŘEDPLATNÉHO
// (create_subscription_order) přímo v chatu. Do seznamu nástrojů se dostanou JEN se zapnutým vypínačem
// `ai_chat_booking_gear` / `ai_chat_booking_subscription` (viz tools-defs.ts → publicTools).
const LANGS = [
  'cs',
  'en',
  'de',
  'es',
  'fr',
  'nl',
  'pl',
  'uk'
];
const LANG_DESC = 'POVINNÉ — jazyk, kterým zákazník v chatu PÍŠE (ne jazyk webu). Podle něj půjdou e-maily, smlouva i platební stránka.';
export const CREATE_GEAR_TOOL = {
  name: 'create_gear_rental_request',
  description: 'Založí skutečnou výpůjčku JEN VÝBAVY bez motorky (helma, bunda, kalhoty, rukavice, boty) a připraví platbu. Cenu, komplet, slevy, sklad i otevření pobočky počítá a hlídá server — cenu nikdy neposíláš. PODMÍNKY VOLÁNÍ (všechny): (1) pobočka, termín a kusy s velikostmi jsou ověřené přes get_gear_rental_offer (klíče kusů z items[].key, velikosti z jejich sizes; na samoobslužné pobočce jen sizes_self_service) a zákazník viděl cenu z téhož nástroje; (2) máš jméno, e-mail, telefon, adresu, heslo; (3) zákazník VÝSLOVNĚ odsouhlasil obchodní podmínky a zpracování osobních údajů; (4) poslední zpráva zákazníka je výslovné potvrzení tvého kompletního souhrnu. Žádné pole neodhaduj. Doklad totožnosti se v chatu NESBÍRÁ — zákazník ho nahraje až po zaplacení ve výpůjčce (řidičský průkaz se u výbavy nevyžaduje). Po úspěchu NEPIŠ URL — systém doplní tlačítko „Pokračovat k platbě“. Když nástroj vrátí chybu, výpůjčka NEVZNIKLA: neříkej opak.',
  input_schema: {
    type: 'object',
    properties: {
      branch_id: {
        type: 'string',
        description: 'ID pobočky z get_gear_rental_offer → branches[].id.'
      },
      start_date: {
        type: 'string',
        description: 'YYYY-MM-DD'
      },
      end_date: {
        type: 'string',
        description: 'YYYY-MM-DD (včetně)'
      },
      items: {
        type: 'array',
        description: 'Kusy [{key, size}] — key z get_gear_rental_offer → items[].key, size z jeho sizes (boty = číslo). Jeden kus na druh; komplet se započítá sám, když je levnější.',
        items: {
          type: 'object',
          properties: {
            key: {
              type: 'string'
            },
            size: {
              type: 'string'
            }
          },
          required: [
            'key',
            'size'
          ]
        }
      },
      name: {
        type: 'string',
        description: 'Celé jméno (jméno + příjmení).'
      },
      email: {
        type: 'string'
      },
      phone: {
        type: 'string'
      },
      street: {
        type: 'string',
        description: 'Ulice + č. p.'
      },
      city: {
        type: 'string'
      },
      zip: {
        type: 'string'
      },
      country: {
        type: 'string',
        description: 'Stát, výchozí CZ.'
      },
      password: {
        type: 'string',
        description: 'POVINNÉ — heslo (nejméně 8 znaků) pro správu výpůjčky a přihlášení do aplikace.'
      },
      pickup_time: {
        type: 'string',
        description: 'Čas vyzvednutí HH:MM (nepovinné).'
      },
      return_time: {
        type: 'string',
        description: 'Čas vrácení HH:MM (nepovinné).'
      },
      promo_code: {
        type: 'string',
        description: 'Slevový kód nebo kód dárkového poukazu — server ho ověří; neplatný = výpůjčka nevznikne.'
      },
      payment_method: {
        type: 'string',
        enum: [
          'card',
          'qr'
        ],
        description: '"card" = kartou online (výchozí), "qr" = QR kód / bankovní převod. Zeptej se PŘED voláním.'
      },
      note: {
        type: 'string'
      },
      consent_vop: {
        type: 'boolean',
        description: 'true JEN po výslovném souhlasu zákazníka s obchodními podmínkami.'
      },
      consent_gdpr: {
        type: 'boolean',
        description: 'true JEN po výslovném souhlasu se zpracováním osobních údajů.'
      },
      marketing_consent: {
        type: 'boolean',
        description: 'Nepovinné — true jen když zákazník souhlasil s novinkami.'
      },
      customer_language: {
        type: 'string',
        enum: LANGS,
        description: LANG_DESC
      }
    },
    required: [
      'branch_id',
      'start_date',
      'end_date',
      'items',
      'name',
      'email',
      'phone',
      'street',
      'city',
      'zip',
      'password',
      'consent_vop',
      'consent_gdpr',
      'customer_language'
    ]
  }
};
export const CREATE_SUB_TOOL = {
  name: 'create_subscription_order',
  description: 'Objedná PŘEDPLATNÉ pro zákazníka PŘIHLÁŠENÉHO na webu a připraví první platbu (stejná cesta jako stránka koupě předplatného). Nepřihlášenému nástroj vrátí login_required — pak pošli redirect_to_booking (kind "subscription"). PODMÍNKY VOLÁNÍ (všechny): (1) tarif, cena a pravidla jsou z get_subscription_info a zákazník je viděl; (2) zákazník VÝSLOVNĚ odsouhlasil smlouvu o předplatném a obchodní podmínky — odkazy na oba dokumenty jsi mu poslal; (3) u měsíční úhrady výslovně souhlasil s opakovaným strháváním z karty každý měsíc; (4) poslední zpráva zákazníka je výslovné potvrzení tvého souhrnu (tarif, úhrada, částka, způsob platby). Měsíční úhrada jde jen kartou; roční kartou nebo převodem. Osobní údaje ani kartu v chatu nesbíráš. Po úspěchu NEPIŠ URL — systém doplní tlačítko „Pokračovat k platbě“. Když nástroj vrátí chybu, nic objednáno NENÍ: neříkej opak.',
  input_schema: {
    type: 'object',
    properties: {
      plan: {
        type: 'string',
        description: 'Kód tarifu z get_subscription_info (např. start, standard, premium).'
      },
      billing: {
        type: 'string',
        enum: [
          'monthly',
          'annual'
        ],
        description: 'Měsíční nebo roční úhrada.'
      },
      payment_method: {
        type: 'string',
        enum: [
          'card',
          'bank'
        ],
        description: '"card" = kartou (výchozí; u měsíční úhrady jediná možnost), "bank" = QR kód / bankovní převod (jen roční úhrada).'
      },
      promo_code: {
        type: 'string',
        description: 'Slevový kód nebo kód dárkového poukazu (sleva jen na první období) — server ho ověří.'
      },
      consent_contract: {
        type: 'boolean',
        description: 'true JEN po výslovném souhlasu se smlouvou o předplatném.'
      },
      consent_terms: {
        type: 'boolean',
        description: 'true JEN po výslovném souhlasu s obchodními podmínkami.'
      },
      consent_monthly_card: {
        type: 'boolean',
        description: 'U měsíční úhrady POVINNÉ — true JEN po výslovném souhlasu s opakovanou platbou z karty.'
      },
      consent_early_start: {
        type: 'boolean',
        description: 'Nepovinné — true jen když zákazník VÝSLOVNĚ žádá začít čerpat předplatné hned, před uplynutím lhůty pro odstoupení (viz get_subscription_info). Nikdy nenastavuj sám.'
      },
      customer_language: {
        type: 'string',
        enum: LANGS,
        description: LANG_DESC
      }
    },
    required: [
      'plan',
      'billing',
      'consent_contract',
      'consent_terms',
      'customer_language'
    ]
  }
};
