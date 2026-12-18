// ===== _shared/agent-knowledge/topic-subscription-company.ts =====
// Faktura na firmu (firemní údaje) při KOUPI předplatného — majitel 17. 12. 2026: bude to možné, funkce se staví.
// Agent to smí tvrdit AŽ když to server ohlásí v nabídce (get_subscription_offer). Název klíče se čte VÝHRADNĚ tady
// (pracovní název `company_invoice`; snese true / { enabled } i pár příbuzných názvů) — až server klíč pošle,
// nic dalšího se nemění. Když chybí → „fakturu na firmu k předplatnému zařídí obsluha“ (dnešní chování).

type Row = Record<string, unknown>

const KEYS = ['company_invoice', 'company_details', 'invoice_company', 'company_billing']

/** Hlásí nabídka, že při koupi předplatného jdou zadat firemní údaje? Chybějící / nečitelné pole = ne. */
export function subCompanyInvoice(offer: Row | null | undefined): boolean {
  if (!offer) return false
  for (const k of KEYS) {
    const v = offer[k]
    if (v === undefined || v === null) continue
    if (v === true) return true
    if (typeof v === 'object' && !Array.isArray(v)) return (v as Row).enabled === true || (v as Row).supported === true
    return false
  }
  return false
}

export const SUB_COMPANY_OFF_NOTE = 'Fakturu na firmu k předplatnému zařídí obsluha — firemní údaje při koupi teď zadat nejdou.'
export const SUB_COMPANY_ON_NOTE = 'Při koupi předplatného jde zadat firemní údaje (název, IČO, DIČ, sídlo) — doklady pak nesou firmu jako odběratele.'

export function subCompanyInvoiceCs(on: boolean): string {
  return on
    ? `FAKTURA NA FIRMU U PŘEDPLATNÉHO: server ji TEĎ hlásí jako možnou. ${SUB_COMPANY_ON_NOTE} Smlouva o předplatném je dál na fyzickou osobu, která bude řídit.`
    : `FAKTURA NA FIRMU U PŘEDPLATNÉHO: server ji teď při koupi NEHLÁSÍ → řekni: „${SUB_COMPANY_OFF_NOTE}“ Neslibuj termín ani to, že pole při koupi je. Smlouva o předplatném je vždy na fyzickou osobu, která bude řídit.`
}
