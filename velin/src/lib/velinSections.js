// Sekce hlavního menu Velína — JEDINÝ zdroj pravdy pro Sidebar, ochranu routes
// (SectionGuard) i zaškrtávací seznam oprávnění u uživatele (Uživatelé Velína).
//
// Oprávnění: `admin_users.permissions` jsonb ve tvaru `{ "sections": ["service", "finance"] }`.
//  - role `superadmin` vidí VŽDY vše (bez ohledu na permissions),
//  - chybějící `permissions.sections` (starší účty) = vše (zpětná kompatibilita),
//  - pole `sections` = jen vyjmenované sekce (i detaily pod nimi: /flotila/:id → fleet …),
//  - sekce `users` (správa účtů) je VÝHRADNĚ pro superadmina, i kdyby byla v poli.
//
// `hidden: true` = sekce NENÍ v menu (majitel 2026-12-29: nepoužívá se). Nic se nemaže: adresa funguje
// dál, oprávnění se hlídá stejně; vrácení do menu = smazat `hidden`.

// Skupiny menu (majitel 2026-12-29: zaměstnanec se má v menu vyznat). Id sekcí se NEMĚNÍ — jsou v oprávněních účtů.
export const SECTION_GROUPS = [
  { id: 'provoz', label: 'Denní provoz' },
  { id: 'obchod', label: 'Obchod' },
  { id: 'penize', label: 'Peníze a doklady' },
  { id: 'nastaveni', label: 'Nastavení' },
]

export const VELIN_SECTIONS = [
  { id: 'dashboard', group: 'provoz', path: '/', label: 'Přehled dne', icon: '⚡' },
  { id: 'bookings', group: 'provoz', path: '/rezervace', label: 'Rezervace', icon: '📅', badgeKey: 'refunds' },   // nevyřízené vratky (admin_open_refunds)
  { id: 'customers', group: 'provoz', path: '/zakaznici', label: 'Zákazníci', icon: '👥' },
  { id: 'messages', group: 'provoz', path: '/zpravy', label: 'Zprávy', icon: '💬', badgeKey: 'messages' },
  { id: 'sos', group: 'provoz', path: '/sos', label: 'SOS', icon: '🚨', badgeKey: 'sos' },
  { id: 'fleet', group: 'provoz', path: '/flotila', label: 'Flotila', icon: '🏍️' },
  { id: 'service', group: 'provoz', path: '/servis', label: 'Servis', icon: '🔧', badgeKey: 'service' },   // servisní intervaly po termínu (get_service_due_count)
  { id: 'branches', group: 'provoz', path: '/pobocky', label: 'Pobočky', icon: '🏢', badgeKey: 'kiosk' },   // poplach samoobsluhy (kiosk_alerts)
  { id: 'logistics', group: 'provoz', path: '/logistika', label: 'Sklad a výbava', icon: '📦', badgeKey: 'gear', extraPaths: ['/sklady'] },
  { id: 'trasy', group: 'provoz', path: '/trasy', label: 'Trasy', icon: '🛣️' },
  { id: 'discount-codes', group: 'obchod', path: '/slevove-kody', label: 'Slevy a poukazy', icon: '🏷️' },
  { id: 'eshop', group: 'obchod', path: '/e-shop', label: 'E-shop', icon: '🛒' },
  // Předplatné (P3 §3): v menu jen když je nasazené SQL (Sidebar → subscriptionProbe), jinak skryté
  { id: 'subscriptions', group: 'obchod', path: '/predplatne', label: 'Předplatné', icon: '🎫', needsSql: 'subscriptions', badgeKey: 'subRefunds' },   // vratky předplatného k odeslání (admin_open_refunds)
  // Marketing (videa, sítě, kampaně, návštěvnost webu): v menu jen když je nasazené SQL (Sidebar → marketing/mktProbe), jinak skryté
  { id: 'marketing', group: 'obchod', path: '/marketing', label: 'Marketing', icon: '📣', needsSql: 'marketing', badgeKey: 'marketing' },   // čeká na schválení (marketing/mktTodo.js)
  { id: 'finance', group: 'penize', path: '/finance', label: 'Finance', icon: '💰', badgeKey: 'bank' },   // bankovní pohyby + krypto platby k vyřešení (Finance → Banka / Krypto)
  { id: 'documents', group: 'penize', path: '/dokumenty', label: 'Dokumenty', icon: '📄' },
  { id: 'analyza', group: 'penize', path: '/analyza', label: 'Analýza', icon: '🧠' },
  { id: 'cms', group: 'nastaveni', path: '/cms', label: 'Web a přepínače', icon: '🌐' },
  // Dřív „Státní správa“ — jediné, co se z ní používá, jsou Firemní údaje (provozovatel a účet na dokladech, webu a v e-mailech)
  { id: 'government', group: 'nastaveni', path: '/statni-sprava', label: 'Firemní údaje', icon: '🏛️' },
  { id: 'ai', group: 'nastaveni', path: '/ai-copilot', label: 'AI Copilot', icon: '🤖' },
  // Skryto z menu (majitel 2026-12-29): nastavení živých agentů, briefing a priority jsou v AI Copilotovi
  // (záložka Agenti). Oprávnění dál rozhoduje, kdo je smí měnit → v seznamu oprávnění se jmenuje podle toho.
  { id: 'orchestrator', group: 'nastaveni', path: '/orchestrator', label: 'AI Ředitel', accessLabel: 'Nastavení AI agentů', icon: '👔', hidden: true },
  // Skryto z menu (majitel 2026-12-29). Pozor: seznam zaměstnanců čte Servis (výběr technika + hodinová
  // sazba — pages/service/ServiceFormFields.jsx); stránka je dál na adrese /zamestnanci.
  { id: 'employees', group: 'nastaveni', path: '/zamestnanci', label: 'Zaměstnanci', icon: '👷', hidden: true },
  { id: 'users', group: 'nastaveni', path: '/uzivatele', label: 'Uživatelé Velína', icon: '🔑', superadminOnly: true },
]

/** Sekce rozdělené do skupin menu: [{ id, label, items }] (prázdné skupiny vynechá). */
export function groupSections(sections) {
  return SECTION_GROUPS.map(g => ({ ...g, items: sections.filter(s => s.group === g.id) })).filter(g => g.items.length > 0)
}

/** Sekce, které lze zaškrtnout uživateli (bez superadmin-only). */
export const ASSIGNABLE_SECTIONS = VELIN_SECTIONS.filter(s => !s.superadminOnly)

export function isSuperadmin(admin) {
  return admin?.role === 'superadmin'
}

/** Pole povolených id sekcí, nebo null = bez omezení (superadmin / starý účet bez permissions). */
export function allowedSectionIds(admin) {
  if (!admin) return []
  if (isSuperadmin(admin)) return null
  const sections = admin.permissions?.sections
  if (!Array.isArray(sections)) return null
  return sections.filter(id => typeof id === 'string')
}

export function canSeeSection(admin, sectionId) {
  if (!admin) return false
  const def = VELIN_SECTIONS.find(s => s.id === sectionId)
  if (!def) return isSuperadmin(admin)
  if (def.superadminOnly) return isSuperadmin(admin)
  const allowed = allowedSectionIds(admin)
  return allowed === null || allowed.includes(sectionId)
}

/** Sekce viditelné v menu pro daného admina (v pořadí menu); skryté (`hidden`) v menu nejsou. */
export function visibleSections(admin) {
  return VELIN_SECTIONS.filter(s => !s.hidden && canSeeSection(admin, s.id))
}

/** Id sekce pro cestu (`/flotila/abc` → fleet, `/sklady` → logistics, `/` → dashboard). */
export function sectionForPath(pathname) {
  if (!pathname || pathname === '/') return 'dashboard'
  for (const s of VELIN_SECTIONS) {
    if (s.path !== '/' && (pathname === s.path || pathname.startsWith(s.path + '/'))) return s.id
    for (const p of s.extraPaths || []) {
      if (pathname === p || pathname.startsWith(p + '/')) return s.id
    }
  }
  return null
}

/** První cesta, kam smí admin (pro přesměrování z nepovolené sekce); null = nikam. */
export function firstAllowedPath(admin) {
  // účet, který smí jen do skryté sekce, se pošle tam (ne na „bez přístupu“)
  const first = visibleSections(admin)[0] || VELIN_SECTIONS.find(s => canSeeSection(admin, s.id))
  return first ? first.path : null
}

/** Popis sekcí do seznamu uživatelů („Flotila, Servis, +3“). */
export function describeSections(admin) {
  if (isSuperadmin(admin)) return 'Vše (superadmin)'
  const allowed = allowedSectionIds(admin)
  if (allowed === null) return 'Vše'
  const labels = ASSIGNABLE_SECTIONS.filter(s => allowed.includes(s.id)).map(s => s.accessLabel || s.label)
  if (labels.length === 0) return 'Nic (bez přístupu)'
  if (labels.length <= 3) return labels.join(', ')
  return `${labels.slice(0, 3).join(', ')} +${labels.length - 3}`
}
