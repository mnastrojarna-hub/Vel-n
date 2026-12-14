// Centrální index všech stránek webu pro textovou zprávu
import { PAGE_HOME } from './webTextsHome'
import { PAGE_KATALOG } from './webTextsKatalog'
// PAGE_JAK_OVERVIEW (rozcestník /jak-pujcit) odstraněn — stránka byla smazána
// a v menu zůstává jen jako neklickatelný rozcestník nad podmenu.
import { PAGE_PUJCOVNA } from './webTextsPujcovna'
// PAGE_OBLASTI* odstraněny 2026-11-26 — krajské stránky /oblasti zrušeny (nahradily je
// SEO stránky poboček /motopujcovna-brno a /motopujcovna-vysocina, texty inline na webu).
import { PAGE_POSTUP, PAGE_PRISTAVENI } from './webTextsPostup'
import { PAGE_VYZVEDNUTI, PAGE_CO_V_CENE, PAGE_DOKUMENTY } from './webTextsVyzvednuti'
import { PAGE_VRACENI_PUJCOVNA, PAGE_VRACENI_JINDE } from './webTextsVraceni'
import { PAGE_KONTAKT, PAGE_POUKAZY, PAGE_REZERVACE, PAGE_KOUPIT_POUKAZ } from './webTextsKontakt'
import { PAGE_BLOG, PAGE_ESHOP, PAGE_MAPA_STRANEK, PAGE_ESHOP_DETAIL, PAGE_KATALOG_DETAIL, PAGE_DOKUMENTY_DETAIL } from './webTextsBlogShopSitemap'
import { PAGE_POBOCKY, PAGE_POBOCKA_MEZNA, PAGE_POBOCKA_NEMCICE } from './webTextsPobocky'
import { PAGE_UPRAVIT_REZERVACE } from './webTextsUpravit'
import { PAGE_KOSIK, PAGE_OBJEDNAVKA, PAGE_POTVRZENI } from './webTextsCheckout'
import { PAGE_LAYOUT } from './webTextsFaq'
import { PAGE_PREDPLATNE, PAGE_PREDPLATNE_UI, PAGE_CRYPTOPAY } from './webTextsSubscription'
// Pozn.: PAGE_FAQ byl odstraněn — FAQ má teď vlastní DB-driven UI
// (FaqSection.jsx → tabulka `faq_items`).

export const WEB_PAGES = [
  PAGE_HOME,
  PAGE_KATALOG,
  PAGE_PUJCOVNA,
  PAGE_POSTUP,
  PAGE_PRISTAVENI,
  PAGE_VYZVEDNUTI,
  PAGE_VRACENI_PUJCOVNA,
  PAGE_VRACENI_JINDE,
  PAGE_CO_V_CENE,
  PAGE_DOKUMENTY,
  PAGE_POUKAZY,
  PAGE_KOUPIT_POUKAZ,
  PAGE_KONTAKT,
  PAGE_POBOCKY,
  PAGE_POBOCKA_MEZNA,
  PAGE_POBOCKA_NEMCICE,
  PAGE_REZERVACE,
  PAGE_UPRAVIT_REZERVACE,
  PAGE_KOSIK,
  PAGE_OBJEDNAVKA,
  PAGE_POTVRZENI,
  PAGE_PREDPLATNE,
  PAGE_PREDPLATNE_UI,
  PAGE_CRYPTOPAY,
  PAGE_BLOG,
  PAGE_ESHOP,
  PAGE_ESHOP_DETAIL,
  PAGE_KATALOG_DETAIL,
  PAGE_DOKUMENTY_DETAIL,
  PAGE_MAPA_STRANEK,
  PAGE_LAYOUT,
]
