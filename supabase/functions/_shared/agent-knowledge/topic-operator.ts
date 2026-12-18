// ===== _shared/agent-knowledge/topic-operator.ts =====
// Téma „provozovatel“ pro get_knowledge (2026-12-17): kdo půjčovnu provozuje, sídlo × pobočka, DPH, starší doklady.
// Údaje firmy jsou ŽIVĚ z app_settings.company_info (Velín) — tady je jen mechanika. Dřívějšího provozovatele
// v kódu nedržíme natvrdo (starší doklady ho nesou v invoices.issuer_snapshot); datum platnosti = company_info.valid_from.

import type { Company } from '../company.ts'

/** Řádky s údaji provozovatele (Company z _shared/company.ts = app_settings.company_info). */
export function operatorFactsCs(c: Company | null): string {
  if (!c) return 'ÚDAJE PROVOZOVATELE se teď nepodařilo načíst — neuváděj je z hlavy, odkaž na stránku Kontakt / patičku webu.'
  const lines = [
    `- Provozovatel: ${c.name}${c.ico ? `, IČO ${c.ico}` : ''}${c.dic ? `, DIČ ${c.dic}` : ''}`,
    c.address ? `- SÍDLO FIRMY (fakturační adresa — NENÍ to adresa pobočky): ${c.address}` : '',
    c.registerShort ? `- Zápis v obchodním rejstříku: ${c.registerShort}` : '',
    `- Plátce DPH: ${c.vatPayer ? 'ANO — plátce DPH' : 'NE — neplátce DPH (doklady jsou bez DPH)'}`,
    c.dataBox ? `- Datová schránka: ${c.dataBox}` : '',
    c.phone ? `- Telefon: ${c.phone}` : '', c.email ? `- E-mail: ${c.email}` : '', c.web ? `- Web: ${c.web}` : '',
    c.validFrom ? `- Současný provozovatel platí od: ${c.validFrom}` : '',
  ]
  return lines.filter(Boolean).join('\n')
}

export function operatorTopicCs(c: Company | null): string {
  return `PROVOZOVATEL MotoGo24 — ŽIVÉ ÚDAJE Z VELÍNU:
${operatorFactsCs(c)}

JAK S TÍM PRACOVAT:
- Údaje výše jsou jediný zdroj; nic z nich neměň ani nedoplňuj z hlavy, z FAQ ani z historie vlákna. Číslo účtu a IBAN sem záměrně nepatří — platební údaje sděluj jen z nástroje u konkrétní platby nebo odkaž na e-mail s platebními údaji.
- SÍDLO × POBOČKA: sídlo firmy je adresa pro faktury a úřady. KDE SE PŮJČUJE, říkej VÝHRADNĚ podle poboček (sekce POBOČKY / get_branches) — adresu pobočky nikdy nenahrazuj sídlem a naopak.
- ZMĚNA PROVOZOVATELE (majitel 17. 12. 2026: sám o ní NEMLUV — jen na přímý dotaz; rezervace i dárkové poukazy platí beze změny a jdou normálně použít): půjčovnu dříve provozoval jiný subjekt (fyzická osoba podnikatelka), nyní obchodní společnost uvedená výše. Pro zákazníka se nic nemění: rezervace, poukazy, kódy i podmínky platí dál. Doklady vystavené PŘED změnou nesou dřívějšího provozovatele a NEPŘEPISUJÍ SE — jsou platné tak, jak jsou; dobropis (opravný doklad) vždy nese vystavitele dokladu, který opravuje. Doklady vystavené po změně (i k rezervaci zaplacené dřív) vystavuje současný provozovatel. Jméno dřívějšího provozovatele říkej jen podle údajů výše nebo podle toho, co má zákazník na dokladu — nevymýšlej ho.
- „Proč mám na faktuře jiné jméno / IČO než na webu?“ → doklad vznikl před změnou provozovatele; je správně a platí. Novější doklady už nesou současného provozovatele.
- ČÍSLO ÚČTU se se změnou provozovatele změnilo: platit se má VŽDY na účet z aktuálních platebních údajů (e-mail k dané platbě / krok platby na webu). Kdo poslal peníze na starší účet, ať se ozve na kontakt firmy — obsluha platbu dohledá.
- DPH: řekni to rovně podle řádku „Plátce DPH“ výše.
- FAKTURA NA FIRMU / IČO: firemní údaje na doklad jdou zadat na webu (rezervace motorky — „Firemní údaje“ u kontaktních údajů; výbava, poukaz, e-shop, předplatné, když ho server nabízí); kde v TOMTO kanálu, vrací get_payment_options → company_invoice_for. Podrobně viz ZÁVAZNÁ FAKTA PROVOZOVATELE; co tam není (změna vystaveného dokladu, předplatné), ověří obsluha.
- FAKTURY POŠTOU neposíláme — jen elektronicky (e-mail, aplikace, web).
- SMLOUVY jsou vždy na jméno zákazníka (nájemní smlouva, smlouva o výpůjčce výbavy i smlouva o předplatném); protistranou je provozovatel platný v den uzavření.`
}
