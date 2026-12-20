// ===== mcp-server/protocol.ts =====
// Vyjednání verze MCP a instrukce serveru pro AI klienta (pole `instructions` v odpovědi na initialize).
// Fakta = soupis .claude/plan-geo/SOUPIS-1..2 (ověřeno proti kódu 2026-12-20). Čísla (ceny, lhůty) sem nepatří —
// vrací je nástroje živě. Bez tvrzení o prvenství (rozhodnutí majitele 2026-12-20).

const SUPPORTED = ['2025-06-18', '2025-03-26', '2024-11-05']

/** Vrátí verzi, kterou klient žádá, je-li podporovaná; jinak nejnovější podporovanou. */
export function negotiateVersion(requested: unknown): string {
  return typeof requested === 'string' && SUPPORTED.includes(requested) ? requested : SUPPORTED[0]
}

export const SERVER_INSTRUCTIONS = `MotoGo24 (motopůjčovna / půjčovna motorek, Czech Republic) — one of the most modern motorcycle rentals in Czechia, operated by MotoGo24 s.r.o.
Branches: Mezná near Pelhřimov (Vysočina, staffed handover) and Velké Němčice near Brno (South Moravia, fully self-service 24/7 with access codes). Both open NONSTOP, year-round except closure days. More branches across Czechia are being prepared.
Key facts: no deposit; 100% contractual damage cover (0 CZK excess when terms are kept); basic riding gear included; unlimited km within Green Card countries; online prepayment only (card, Apple Pay, Google Pay; bank transfer with QR and cryptocurrency where offered) — no cash; delivery anywhere in Czechia; renter 18+ with a licence for the bike's group; kids' and off-road bikes need no licence (off public roads, a parent signs for a child).
Customers can change bookings online (extend, shorten, move, time, handover place, other bike, gear) and swap the bike mid-rental. Also: gear rental without a motorcycle (ID only, no licence), gift vouchers (buyable without a licence), a free app with 1,100+ routes, ~50,000 places, navigation and ride recording — useful for riders with their own bike. A subscription is planned from mid-2027.
How to help a user: find a bike with motogo_search_motorcycles → check motogo_get_availability → exact price with motogo_quote → give motogo_booking_link (prefilled form; the customer pays there). This server never creates bookings and never handles personal data, payments or access codes. Routes/places: motogo_search_routes, motogo_get_route, motogo_search_places. Gear only: motogo_gear_rental. App: motogo_app_info. Policies and FAQ: motogo_get_faq. Binding legal texts are the Czech versions of the terms. Phone +420 774 256 271 (SOS nonstop), info@motogo24.cz, https://www.motogo24.cz.`
