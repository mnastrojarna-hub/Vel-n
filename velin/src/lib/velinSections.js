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

export const VELIN_SECTIONS = [
  { id: 'dashboard', path: '/', label: 'Velín', icon: '⚡' },
  { id: 'fleet', path: '/flotila', label: 'Flotila', icon: '🏍️' },
  { id: 'bookings', path: '/rezervace', label: 'Rezervace', icon: '📅', badgeKey: 'refunds' },   // nevyřízené vratky (admin_open_refunds)
  { id: 'customers', path: '/zakaznici', label: 'Zákazníci', icon: '👥' },
  { id: 'finance', path: '/finance', label: 'Finance', icon: '💰', badgeKey: 'bank' },   // bankovní pohyby + krypto platby k vyřešení (Finance → Banka / Krypto)
  { id: 'documents', path: '/dokumenty', label: 'Dokumenty', icon: '📄' },
  { id: 'branches', path: '/pobocky', label: 'Pobočky', icon: '🏢', badgeKey: 'kiosk' },   // poplach samoobsluhy (kiosk_alerts)
  { id: 'logistics', path: '/logistika', label: 'Logistika zboží', icon: '📦', badgeKey: 'gear', extraPaths: ['/sklady'] },
  { id: 'trasy', path: '/trasy', label: 'Trasy', icon: '🛣️' },
  { id: 'service', path: '/servis', label: 'Servis', icon: '🔧', badgeKey: 'service' },   // servisní intervaly po termínu (get_service_due_count)
  { id: 'messages', path: '/zpravy', label: 'Zprávy', icon: '💬', badgeKey: 'messages' },
  { id: 'cms', path: '/cms', label: 'Texty webu', icon: '🌐' },
  { id: 'analyza', path: '/analyza', label: 'Analýza', icon: '🧠' },
  { id: 'discount-codes', path: '/slevove-kody', label: 'Slevové kódy', icon: '🏷️' },
  { id: 'eshop', path: '/e-shop', label: 'E-shop', icon: '🛒' },
  // Předplatné (P3 §3): v menu jen když je nasazené SQL (Sidebar → subscriptionProbe), jinak skryté
  { id: 'subscriptions', path: '/predplatne', label: 'Předplatné', icon: '🎫', needsSql: 'subscriptions', badgeKey: 'subRefunds' },   // vratky předplatného k odeslání (admin_open_refunds)
  // Marketing (videa, sítě, kampaně): v menu jen když je nasazené SQL (Sidebar → marketing/mktProbe), jinak skryté
  { id: 'marketing', path: '/marketing', label: 'Marketing', icon: '📣', needsSql: 'marketing' },
  { id: 'government', path: '/statni-sprava', label: 'Státní správa', icon: '🏛️' },
  { id: 'ai', path: '/ai-copilot', label: 'AI Copilot', icon: '🤖' },
  // Skryto z menu (majitel 2026-12-29): nastavení živých agentů, briefing a priority jsou v AI Copilotovi
  // (záložka Agenti). Oprávnění dál rozhoduje, kdo je smí měnit → v seznamu oprávnění se jmenuje podle toho.
  { id: 'orchestrator', path: '/orchestrator', label: 'AI Ředitel', accessLabel: 'Nastavení AI agentů', icon: '👔', hidden: true },
  { id: 'sos', path: '/sos', label: 'SOS Panel', icon: '🚨', badgeKey: 'sos' },
  // Skryto z menu (majitel 2026-12-29). Pozor: seznam zaměstnanců čte Servis (výběr technika + hodinová
  // sazba — pages/service/ServiceFormFields.jsx); stránka je dál na adrese /zamestnanci.
  { id: 'employees', path: '/zamestnanci', label: 'Zaměstnanci', icon: '👷', hidden: true },
  { id: 'users', path: '/uzivatele', label: 'Uživatelé Velína', icon: '🔑', superadminOnly: true },
]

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
