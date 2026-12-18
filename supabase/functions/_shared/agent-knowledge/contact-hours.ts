// ===== _shared/agent-knowledge/contact-hours.ts =====
// Dostupnost telefonu — JEDINÉ místo v kódu (majitel 2026-12-18): SOS linka je nonstop, telefon pro běžné dotazy
// (jen informace) denně 8:00–19:00 včetně sobot a nedělí; vše ostatní (rezervace, výdej, AI asistent) běží 24/7. V DB (app_settings.company_info) takové nastavení není; až vznikne, stačí
// přepsat tento modul na čtení z něj. Číslo telefonu se bere z company_info (ne odsud).

/** Zákaznická podpora — běžné dotazy (denně, včetně víkendů). */
export const SUPPORT_HOURS = '8:00–19:00'

/** „denně 8:00–19:00“ v jazycích agentů (hlášky vypnutého asistenta, MCP). */
export const SUPPORT_HOURS_L: Record<string, string> = {
  cs: `denně ${SUPPORT_HOURS}`, en: `daily ${SUPPORT_HOURS}`, de: `täglich ${SUPPORT_HOURS}`, es: `todos los días ${SUPPORT_HOURS}`,
  fr: 'tous les jours 8h–19h', nl: `dagelijks ${SUPPORT_HOURS}`, pl: `codziennie ${SUPPORT_HOURS}`, uk: `щодня ${SUPPORT_HOURS}`,
}

export const SUPPORT_HOURS_CS = `denně ${SUPPORT_HOURS} (včetně sobot a nedělí)`
export const SUPPORT_HOURS_EN = `daily ${SUPPORT_HOURS} (including weekends, Prague time)`
export const SOS_PHONE_CS = 'NONSTOP (24/7)'

/** Jedna věta o telefonu pro prompty a nástroje. */
export function contactHoursCs(phone: string): string {
  return `TELEFON ${phone}: SOS (nehoda, porucha, krádež, nouze na cestě) ${SOS_PHONE_CS}; běžné dotazy a zákaznická podpora ${SUPPORT_HOURS_CS}`
}
