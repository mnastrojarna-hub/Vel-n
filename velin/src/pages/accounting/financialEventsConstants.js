export const PER_PAGE = 25

export const STATUS_MAP = {
  pending:   { label: 'Čeká',        color: '#6b7280', bg: '#f3f4f6' },
  enriched:  { label: 'Ke schválení', color: '#b45309', bg: '#fef3c7' },
  validated: { label: 'Připraveno',    color: '#2563eb', bg: '#dbeafe' },
  exported:  { label: 'Odesláno',     color: '#7c3aed', bg: '#ede9fe' },
  approved:  { label: 'Schváleno',    color: '#1a8a18', bg: '#dcfce7' },
  submitted: { label: 'Podáno FÚ',   color: '#059669', bg: '#d1fae5' },
  error:     { label: 'Chyba',        color: '#dc2626', bg: '#fee2e2' },
}

export const TYPE_MAP = {
  revenue: { label: 'Příjem',  color: '#1a8a18', bg: '#dcfce7' },
  expense: { label: 'Výdaj',   color: '#dc2626', bg: '#fee2e2' },
  asset:   { label: 'Majetek', color: '#7c3aed', bg: '#ede9fe' },
  payroll: { label: 'Mzdy',    color: '#b45309', bg: '#fef3c7' },
}

export const SOURCE_LABELS = { stripe: 'Stripe', ocr: 'OCR', system: 'Systém', manual: 'Ručně', scanner: 'Skener' }

export const DOC_TYPE_MAP = {
  faktura_prijata: { label: 'Faktura přijatá', color: '#2563eb', bg: '#dbeafe', route: 'Faktury přijaté' },
  dodaci_list: { label: 'Dodací list', color: '#0891b2', bg: '#cffafe', route: 'Dodací listy' },
  záloha: { label: 'Zálohová faktura', color: '#7c3aed', bg: '#ede9fe', route: 'Faktury' },
  doklad_platby: { label: 'Doklad k platbě', color: '#059669', bg: '#d1fae5', route: 'Faktury' },
  smlouva: { label: 'Smlouva', color: '#b45309', bg: '#fef3c7', route: 'Smlouvy' },
  pracovni_smlouva: { label: 'Pracovní smlouva', color: '#92400e', bg: '#fef3c7', route: 'Smlouvy' },
  zadost_dovolena: { label: 'Žádost o dovolenou', color: '#0284c7', bg: '#e0f2fe', route: 'Zaměstnanci' },
  objednavka: { label: 'Objednávka', color: '#1a8a18', bg: '#dcfce7', route: 'Objednávky' },
  skladovy_doklad: { label: 'Skladový doklad', color: '#6d28d9', bg: '#ede9fe', route: 'Sklad' },
  pokladni_doklad: { label: 'Pokladní doklad', color: '#dc2626', bg: '#fee2e2', route: 'Pokladna' },
  other: { label: 'Nerozpoznáno', color: '#6b7280', bg: '#f3f4f6', route: null },
}

export const STORAGE_FOLDERS = {
  faktura_prijata: 'faktury-přijaté',
  dodaci_list: 'dodaci-listy',
  záloha: 'faktury-přijaté',
  doklad_platby: 'faktury-přijaté',
  smlouva: 'smlouvy',
  pracovni_smlouva: 'zamestnanecke',
  zadost_dovolena: 'zamestnanecke',
  objednavka: 'objednavky',
  skladovy_doklad: 'sklad',
  pokladni_doklad: 'pokladna',
  other: 'ostatni',
}

export const CATEGORY_LABELS = {
  phm: 'PHM', pojištění: 'Pojištění', pojisteni: 'Pojištění', servis_opravy: 'Servis', nájem: 'Nájem', najem: 'Nájem',
  energie: 'Energie', telekomunikace: 'Telekom', marketing: 'Marketing',
  kancelar: 'Kancelář', mzdy: 'Mzdy', dane_odvody: 'Daně a odvody', ostatni_naklady: 'Ostatní',
  pronajem_motorek: 'Pronájem', prodej_zbozi: 'E-shop', dlouhodoby_majetek: 'Dlouhodobý majetek',
  kratkodoby_majetek: 'Krátkodobý majetek', zbozi: 'Zboží', drobna_rezie: 'Režie', material: 'Materiál',
  sluzba: 'Služba',
}

export const ASSET_TYPE_LABELS = {
  dlouhodoby_majetek: 'Dlouhodobý majetek',
  kratkodoby_majetek: 'Krátkodobý majetek',
  zbozi: 'Zboží',
  material: 'Materiál',
  drobna_rezie: 'Drobná režie',
  sluzba: 'Služba',
}

export const PAYMENT_LABELS = {
  bank_transfer: 'Bankovní převod',
  cash: 'Hotovost',
  card: 'Karta',
}

export const ALL_STATUSES = ['pending', 'enriched', 'validated', 'exported', 'approved', 'submitted', 'error']
export const ALL_TYPES = ['revenue', 'expense', 'asset', 'payroll']
export const ALL_SOURCES = ['stripe', 'ocr', 'system', 'manual', 'scanner']
export const ALL_DOC_TYPES = Object.keys(DOC_TYPE_MAP)
