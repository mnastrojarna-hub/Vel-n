// ===== _shared/reasons/specific-cs-c.ts — česká věta pro zákazníka ke konkrétnímu kódu (slevy a zrušení koupě předplatného) =====
export const SPEC_CS_C: Record<string, string> = {
  'cancel_unsupported': 'Objednávku teď zrušit nejde. Napište nám prosím, zrušíme ji za vás.',
  'code_exhausted': 'Tento slevový kód je už vyčerpaný.',
  'code_expired': 'Platnost tohoto slevového kódu už skončila.',
  'code_invalid': 'Takový slevový kód ani poukaz neznáme. Zkontrolujte prosím, jestli je napsaný správně.',
  'code_not_yet_valid': 'Tento slevový kód ještě neplatí.',
  'min_order': 'Tento kód platí až od částky {min} Kč.',
  'not_free': 'Sleva nepokrývá celou platbu — načtěte prosím stránku a zkontrolujte částku.',
  'voucher_used': 'Tento dárkový poukaz je už uplatněný.',
}
