// ===== ai-public-agent/tools-defs-catalog.ts =====
// Definice nástrojů webového agenta — katalog, ceny, dostupnost, znalosti a doplňky. Vyčleněno z index.ts (2026-12-17) beze změny obsahu;
// úplný seznam skládá tools-defs.ts.
import { GEAR_OFFER_TOOL } from '../_shared/agent-knowledge/gear-offer.ts';
export const CATALOG_TOOLS = [
  {
    name: 'search_motorcycles',
    description: 'Vyhledá motorky v MotoGo24 katalogu. Filtruj podle značky, modelu, kategorie, ŘP, výkonu, ceny nebo dostupnosti k danému datu. Když uživatel řekne "máš kawu/Kawasaki/BMW na pondělí" — ZAVOLEJ s `brand` a `available_on`, neinteroguj. **KOMPLETNÍ SPECS V ODPOVĚDI** (totožné s tím, co web zobrazuje na detailu motorky `/katalog/<id>`): id, name, brand, model, year, category, engine_cc (objem ccm), engine_type, power_kw, power_hp, torque_nm (točivý moment), weight_kg, seat_height_mm (výška sedla), top_speed_kmh (max. rychlost), fuel_tank_l (objem nádrže), fuel_consumption_l100km (spotřeba), fuel_type (Natural 95...), transmission (převodovka — text), drivetrain (chain/shaft/belt = řetěz/kardan/řemen), brake_type, has_abs, has_asc, seats_count (1 nebo 2), license (povinný ŘP), color, min_rental_days, max_rental_days, min_price_kc, ideal_usage (k čemu se hodí), description, features, suitable_for (komu je motorka vhodná), image_url, url (odkaz na detail). **Pro porovnání motorek (větší/menší/silnější/lehčí/dražší) používej VÝHRADNĚ tyto fieldy** — engine_cc, power_kw, weight_kg, seat_height_mm — nikdy ne modelové číslo v názvu. **Když je field null/prázdný**, v DB to chybí — NEIMPROVIZUJ, řekni „to v datech nemám" nebo „mrkni na detail [link]". **CENY V ODPOVĚDI:** `min_price_kc` = NEJLEVNĚJŠÍ den v týdnu pro orientaci; používej JEN když zákazník neuvedl termín. Pokud je v requestu `available_on` (jeden den) NEBO `available_from` + `available_to` (rozsah), result obsahuje navíc `requested_price_total_kc` (přesná cena za poptávaný termín), `requested_per_day` (rozpis po dnech) a u jednodenního dotazu `requested_price_kc_for_day` + `requested_weekday`. **TY POUŽIJ TUHLE PŘESNOU CENU**, ne `min_price_kc`. Když customer dostane „od 3367 Kč" místo „v neděli 3 667 Kč", je to pro něj matoucí a poškozující.',
    input_schema: {
      type: 'object',
      properties: {
        brand: {
          type: 'string',
          description: 'Značka, např. "Kawasaki", "BMW", "Yamaha", "Honda", "KTM", "Husqvarna", "Ducati", "Suzuki", "Triumph". Case-insensitive substring match.'
        },
        model_query: {
          type: 'string',
          description: 'Volnotextový dotaz na model (např. "Z 900", "MT-09", "S 1000", "Versys"). Použij kombinovaně s brand pro přesnost.'
        },
        category: {
          type: 'string',
          enum: [
            'cestovni',
            'naked',
            'supermoto',
            'detske',
            'scootery',
            'sportovni',
            'chopper',
            'ostatni'
          ],
          description: 'Kategorie dle DB. Skútry = "scootery". Sportovní stroje = "sportovni", choppery = "chopper", nezařazené (např. vozík) = "ostatni".'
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
          description: 'Skupina ŘP zákazníka. Vyšší skupina zahrnuje nižší (A→A2/A1/AM). "B" = běžný autořidičák — tool pro něj vrací i stroje A1 s automatickou převodovkou (typicky skútr 125), které v ČR držitel B smí řídit; u takového kusu vrátí `license_note`, kterou zákazníkovi sděl. "N" = bez ŘP — stroje, na které řidičské oprávnění NENÍ potřeba: dětské motorky I terénní stroje (pitbike/cross) pro dospělé; jezdí se s nimi výhradně mimo veřejné komunikace. Na dotaz „bez řidičáku / do terénu / na pole / pitbike" zavolej s license_group="N".'
        },
        kw_min: {
          type: 'number'
        },
        kw_max: {
          type: 'number'
        },
        price_max: {
          type: 'number',
          description: 'Max Kč/den'
        },
        available_on: {
          type: 'string',
          description: 'Datum YYYY-MM-DD — vrátí jen motorky volné v tento den. Použij při dotazech "na pondělí", "na 3. května" atp.'
        },
        available_from: {
          type: 'string',
          description: 'Spolu s available_to — rozsah YYYY-MM-DD pro celé období rezervace.'
        },
        available_to: {
          type: 'string'
        }
      }
    }
  },
  {
    name: 'get_availability',
    description: 'Zkontroluje obsazené termíny pro konkrétní motorku. Vrací `today` (dnešní datum), `booked` (rezervace), `service_blocks` (plánované servisní odstávky s rozsahem `from`–`to` a příznakem `in_progress`) a `in_service_today`. Servisní blok blokuje motorku JEN ve svém rozsahu datumů — budoucí plánovaný servis NEZNAMENÁ, že je motorka v servisu teď. Použij PŘED kalkulací nebo rezervací a VŽDY, než o motorce tvrdíš, že je/bude v servisu.',
    input_schema: {
      type: 'object',
      properties: {
        moto_id: {
          type: 'string'
        }
      },
      required: [
        'moto_id'
      ]
    }
  },
  {
    name: 'calculate_price',
    description: 'Vypočítá přesnou cenu pronájmu pro motorku a termín z reálného denního ceníku. NEVYTVÁŘÍ rezervaci. S `pickup_time` od 12:00 a výpůjčkou 2+ dny odečte slevu 50 % na 1. den (`late_pickup_discount`).',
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
        promo_code: {
          type: 'string'
        },
        pickup_time: {
          type: 'string',
          description: 'Volitelně čas vyzvednutí HH:MM — od 12:00 (a 2+ dny) sleva 50 % na 1. den.'
        }
      },
      required: [
        'moto_id',
        'start_date',
        'end_date'
      ]
    }
  },
  {
    name: 'get_faq',
    description: 'Vyhledá v interní FAQ (CMS) podle klíčového slova (kauce, pojištění, řidičák, zahraničí, storno...). Vrací jen reálná data z administrace — pokud není v CMS, vrátí prázdno a TY pak zákazníkovi přiznáš, že to nevíš a doporučíš kontakt.',
    input_schema: {
      type: 'object',
      properties: {
        query: {
          type: 'string'
        }
      }
    }
  },
  {
    name: 'get_policies',
    description: 'Vrátí oficiální podmínky půjčovny z CMS (storno, kauce, co je v ceně, cenu přistavení, foreign travel, dokumenty pro vyzvednutí, tankování, věkové limity skupin ŘP). VŽDY zavolej, než zákazníkovi sdělíš jakékoliv konkrétní procento storno-poplatku, výši kauce, cenu přistavení nebo platnost pojištění mimo EU. Pokud tool vrátí prázdno, NEUVÁDĚJ konkrétní čísla z hlavy — řekni "tohle ti přesně neporadím, ozvi se na info@motogo24.cz".',
    input_schema: {
      type: 'object',
      properties: {
        topic: {
          type: 'string',
          description: 'Volitelně téma — cancellation, deposit, included, addons, delivery_pricing, foreign_travel, fuel, license_groups, documents, mileage, complaints, invoicing, late_return.'
        }
      }
    }
  },
  {
    name: 'get_legal_document',
    description: 'Vrátí ZÁVAZNÉ ČESKÉ znění (pole `text`) oficiálních smluvních a právních dokumentů půjčovny ze šablon a webu + odkaz `url` v jazyce zákazníka (ověřený aktuální překlad jen v poli `translation`, je-li). Částky, odpovědnost, lhůty a čísla článků ber jen z českého `text`, zákazníkovi odpověz v jeho jazyce a řekni, že závazná je česká verze. Dokumenty: Všeobecné obchodní podmínky (VOP), nájemní/zápůjční smlouvu, předávací protokol, GDPR / zpracování osobních údajů a další dokumenty zveřejněné na webu. POUŽIJ VŽDY, když se zákazník ptá na konkrétní smluvní/právní detail, který není v get_policies/get_faq — např. jak se vyčísluje škoda a spoluúčast, odpovědnost za poškození, reklamace, zpracování osobních údajů, storno ujednání ve smlouvě, sankce. Bez parametru `document` vrátí seznam dostupných dokumentů (klíče + názvy); s `document` vrátí plné znění; s `query` vrátí relevantní úryvky. Cituj a parafrázuj VÝHRADNĚ to, co tool vrátí — nikdy si smluvní detail nedomýšlej. Když tool dokument/odpověď nenajde, přiznej to a odkaž na kontakt.',
    input_schema: {
      type: 'object',
      properties: {
        document: {
          type: 'string',
          description: 'Klíč dokumentu — `vop`, `rental_contract`, `handover_protocol`, `gdpr`, nebo slug webového dokumentu. Vynech pro seznam dostupných dokumentů.'
        },
        query: {
          type: 'string',
          description: 'Volitelně ČESKÁ klíčová slova (dokument je česky, např. "vyčíslení škody spoluúčast") — tool vrátí jen relevantní úseky textu místo celého dokumentu.'
        }
      }
    }
  },
  {
    name: 'get_motorcycle_manual',
    description: 'Otevře a přečte NÁVOD / uživatelskou příručku konkrétní motorky (nahrané PDF ze storage, nebo externí odkaz na stránku výrobce) a vrátí z něj text. POUŽIJ na technické „super-detaily", které NEJSOU v základních specs z `search_motorcycles` / snapshotu flotily: tlak v pneumatikách, druh a množství oleje, servisní intervaly, význam kontrolek na palubce, jak nastartovat / přepnout jízdní režim, pojistky, kapaliny, utahovací momenty, výbava v sadě nářadí apod. HIERARCHIE ZDROJŮ: základní parametry (kW, ccm, hmotnost, výška sedla, ABS, kategorie, ŘP) ber VŽDY z dat motorky (specs jsou nadřazené); návod slouží jen pro hlubší detaily, které ve specs nejsou. Když je `has_manual=true` u motorky ze `search_motorcycles`, návod existuje — zavolej tenhle tool s jejím `moto_id`. Vždy předej `query` (klíčová slova dotazu, např. "tlak pneumatiky zadní", "olej výměna množství", "kontrolka oranžová"), ať dostaneš relevantní úryvky. Cituj a parafrázuj VÝHRADNĚ to, co tool vrátí — nikdy si technický údaj z návodu nedomýšlej. Když návod není k dispozici nebo z něj nejde vytáhnout text, tool to oznámí — pak zákazníkovi rovnou řekni, že přesný údaj v návodu nemáš, a nabídni přímý odkaz na návod / kontakt.',
    input_schema: {
      type: 'object',
      properties: {
        moto_id: {
          type: 'string',
          description: 'UUID motorky (z page_context, ze `search_motorcycles` nebo ze snapshotu flotily).'
        },
        query: {
          type: 'string',
          description: 'Klíčová slova technického dotazu — tool podle nich vrátí relevantní pasáže návodu místo celého textu.'
        }
      },
      required: [
        'moto_id'
      ]
    }
  },
  {
    name: 'get_extras_catalog',
    description: 'Vrátí seznam příslušenství, které lze přiobjednat K REZERVACI MOTORKY (top case, GPS, přistavení, atd.) s cenami + ceník výbavy/oblečení k motorce v `gear_pricing` (helma, bunda, kalhoty, rukavice, boty, kukla — pro řidiče i spolujezdce, vč. toho co je v ceně a co za příplatek). Samostatná výpůjčka výbavy BEZ motorky → `get_gear_rental_offer`.',
    input_schema: {
      type: 'object',
      properties: {}
    }
  },
  GEAR_OFFER_TOOL,
  {
    name: 'get_branches',
    description: 'Vrátí seznam poboček MotoGo24 s adresou, GPS, typem/režimem výdeje (`mode`) a provozní dobou (`opening_hours_text`; obě pobočky fungují NONSTOP).',
    input_schema: {
      type: 'object',
      properties: {}
    }
  },
  {
    name: 'validate_promo_or_voucher',
    description: 'Ověří promo kód nebo voucher. Vrátí typ a hodnotu slevy. Pokud je kód neplatný, vrátí valid=false.',
    input_schema: {
      type: 'object',
      properties: {
        code: {
          type: 'string'
        }
      },
      required: [
        'code'
      ]
    }
  }
];
