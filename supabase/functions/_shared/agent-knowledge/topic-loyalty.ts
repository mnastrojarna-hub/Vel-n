// ===== _shared/agent-knowledge/topic-loyalty.ts =====
// Téma get_knowledge „loyalty“ (zadání majitele 2026-12-18): věrnostní program / rank. Úrovně a slevy se čtou
// ŽIVĚ z `loyalty_levels`; pravidla bodů odpovídají SQL `_loyalty_raw_points` / `_loyalty_qualifying_count`
// (20260917_loyalty_points_rank_floor_leaderboard.sql, 20261023b…_d_loyalty, 20261215a33_sub_p13_vernost).
// V aplikaci se navíc přečte rank přihlášeného zákazníka (RPC get_loyalty_status přes jeho JWT).

import type { LiveCtx } from './live-tools.ts'

type Row = Record<string, unknown>

const RULES_CS = `VĚRNOSTNÍ PROGRAM (RANK) — ZÁVAZNÁ PRAVIDLA
- CO TO JE: každý zákazník má věrnostní úroveň (rank). Čím vyšší úroveň, tím vyšší sleva na pronájem motorky. Úrovně a jejich slevy jsou v seznamu ÚROVNĚ níže (živě z Velína) — jiné neuváděj.
- KDE SLEVA PLATÍ: jen u rezervace MOTORKY udělané v aplikaci MotoGo24 — odečte se sama v souhrnu ceny, nic se nezadává. Na webu se věrnostní sleva neuplatní. Neplatí na výpůjčku samotné výbavy, na e-shop, na dárkové poukazy ani na výpůjčky z předplatného.
- JAK SE SBÍRAJÍ BODY: za každou DOKONČENOU výpůjčku motorky (vrácenou a uzavřenou) — ať byla rezervovaná v aplikaci, nebo na webu: výpůjčka na 1–6 dní = 1 bod, na 7 a více dní = 2 body. Výpůjčka samotné výbavy a jízdy z předplatného body nepřidávají. Zrušená rezervace body nepřidá.
- JAK ROSTE ÚROVEŇ: první úroveň má zákazník hned; každé 2 body = o úroveň výš (prahy jsou v seznamu ÚROVNĚ, sloupec „od bodu“).
- ÚROVEŇ SAMA NEKLESÁ: dosažená úroveň zůstává. Snížit ji může jen obsluha (například po zaviněné nehodě) — a zase ji vrátit.
- ŽEBŘÍČEK JEZDCŮ: v aplikaci je žebříček; vítěz kalendářního měsíce (rozhoduje postup v ranku za ten měsíc, při shodě najeté km a dny na motorce) získá 4 bonusové body = o 2 úrovně výš. Předplatitelé v žebříčku jsou, ale jízdy z předplatného se do bodů ani do dnů žebříčku nepočítají.
- KDE TO ZÁKAZNÍK VIDÍ: v aplikaci MotoGo24 (po přihlášení) — svůj rank, slevu a kolik výpůjček chybí do další úrovně. Na webu se rank nezobrazuje.
- CO NEŘÍKAT: neslibuj slevu na webu, nevymýšlej jiné výhody ani jiná čísla, než jsou tady a v seznamu úrovní. Konkrétní rank cizího zákazníka neznáš.`

/** Text tématu „loyalty“ s živým seznamem úrovní (a rankem přihlášeného zákazníka v aplikaci). */
export async function loyaltyTopicCs(ctx: LiveCtx): Promise<string> {
  let levels = 'ÚROVNĚ: seznam se teď nepodařilo načíst — konkrétní procenta neuváděj, řekni jen, že sleva roste s úrovní a přesný stav je v aplikaci.'
  try {
    const { data, error } = await ctx.sb.from('loyalty_levels')
      .select('level, name, discount_percent, min_booking_order').order('level', { ascending: true })
    if (!error && Array.isArray(data) && data.length) {
      levels = 'ÚROVNĚ (živě z Velína; „od bodu“ = pořadí bodu, kterým úroveň začíná):\n' + (data as Row[])
        .map((l) => `- ${l.level}. ${l.name}: sleva ${l.discount_percent} % (od bodu ${l.min_booking_order})`).join('\n')
    }
  } catch { /* neutrální text výše */ }
  let mine = ''
  if (ctx.userSb) {
    try {
      const { data } = await ctx.userSb.rpc('get_loyalty_status')
      const s = data as Row | null
      if (s && s.level != null) {
        mine = `\n\nRANK TOHOTO ZÁKAZNÍKA (živě): úroveň ${s.level} „${s.rank_name}“, sleva ${s.percent} %` +
          (s.bookings_to_next != null ? `; do další úrovně („${s.next_rank_name}“, ${s.next_percent} %) chybí ${s.bookings_to_next} bod(y).` : '; má nejvyšší úroveň.')
      }
    } catch { /* bez ranku */ }
  }
  return `${RULES_CS}\n\n${levels}${mine}`
}
