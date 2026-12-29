import { pragueDateStr } from '../../lib/latePickup'

/**
 * Skóre zákazníka — čistý výpočet bez databáze a bez JSX (stejný vzorec má počítat i server → profiles.reliability_score).
 *
 * POZITIVNÍ faktory (max ~100 bodů):
 *   1. Celkový obrat — LINEÁRNĚ: 2500 Kč = 1 bod (100 000 Kč = max 40 bodů)
 *   2. Počet dokončených rezervací — max 20 bodů (10+ = max) → OBJEM obchodů
 *   3. Průměrná délka půjčení (dny) — max 10 bodů (7+ dní = max)
 *   4. Průměrná cena motorky za den — < 1800 Kč/den = max 1 bod, 6000+ Kč/den = max 10 bodů
 *   5. Věrnost — max 10 bodů → OPAKOVANOST (návratnost), 1 rezervace = 0, 10 rezervací = 10
 *
 * HODNOCENÍ ADMINEM (obousměrné, −10 až +10 bodů):
 *   6. Admin ručně ohodnotí, zda zákazník dává pozitivní/negativní recenze a na kolika
 *      platformách (Google, Heureka, Firmy.cz…). Kladné = chválí nás, záporné = haní nás.
 *
 * ROZDÍL „Dokončené rezervace" vs „Věrnost":
 *   - Dokončené rezervace = ČISTÝ POČET realizovaných pronájmů (objem byznysu).
 *   - Věrnost = míra OPAKOVANÉHO využití. Jednorázový zákazník (1 rezervace) má věrnost 0,
 *     protože se zatím nevrátil. Body rostou s každou další rezervací + bonus za dlouhodobost.
 *
 * NEGATIVNÍ faktory (tvrdé srážky):
 *   7. SOS incidenty — -15 low, -30 medium, -50 high, -80 critical
 *   8. SOS s vinou zákazníka — TROJNÁSOBNÁ srážka (1 critical s vinou = -240!)
 *   9. Pozdní vrácení — progresivní: 1 den=-8, 2 dny=-18, 3 dny=-30 (strmě roste)
 *  10. Storna zákazníkem — eskalující: 1.=-5, 2.=-8, 3.=-11 (každé další horší)
 *  11. Reklamace — rejected -15, open -10, resolved -3
 *
 * NEGATIVNÍ faktory MAJÍ max limity (jako pozitivní):
 *   SOS incidenty — max 40 bodů srážky
 *   Pozdní vrácení — max 20 bodů
 *   Storna — max 15 bodů
 *   Reklamace — max 25 bodů
 *
 * Výsledné skóre: clamp(-100, 100) = pozitivní faktory + hodnocení adminem − srážky
 * Rank: S (90+), A (75+), B (55+), C (35+), D (20+), F (<20)
 *
 * HODNOTÍ SE AŽ OD DRUHÉ PŮJČKY (majitel 2026-12-29): po jedné půjčce vychází kvůli malému obratu „Rizikový“ i bezvadnému
 * zákazníkovi. Dřív jen když je proč — SOS, pozdní vrácení, reklamace, nebo ruční hodnocení (`rated`; stejně na serveru).
 */

const RANK_MAP = [
  { min: 90, rank: 'S', label: 'VIP', color: '#7c3aed', bg: '#ede9fe' },
  { min: 75, rank: 'A', label: 'Výborný', color: '#1a8a18', bg: '#dcfce7' },
  { min: 55, rank: 'B', label: 'Dobrý', color: '#2563eb', bg: '#dbeafe' },
  { min: 35, rank: 'C', label: 'Průměrný', color: '#b45309', bg: '#fef3c7' },
  { min: 20, rank: 'D', label: 'Problémový', color: '#dc2626', bg: '#fee2e2' },
  { min: 0, rank: 'F', label: 'Rizikový', color: '#fff', bg: '#7f1d1d' },
  { min: -100, rank: 'F', label: 'Rizikový', color: '#fff', bg: '#7f1d1d' },
]

export function getRank(total) {
  return RANK_MAP.find(r => total >= r.min) || RANK_MAP[RANK_MAP.length - 1]
}

export function getScoreColor(total) {
  const r = getRank(total)
  return { color: r.color, bg: r.bg }
}

/** Rezervace pro skóre: bez testovacích (bookings), incidenty SOS, recenze, reklamace a ruční hodnocení −10 až +10. */
export function computeScore(bookings, sosIncidents, reviews, complaints, adminRating) {
  const completed = bookings.filter(b => ['completed', 'returned'].includes(b.status) || b.returned_at)
  const cancelled = bookings.filter(b => b.status === 'cancelled' && b.cancelled_by_source === 'customer')

  // 1. Celkový obrat — LINEÁRNĚ: 2500 Kč = 1 bod, max 40 bodů (100 000 Kč)
  const totalRevenue = completed.reduce((s, b) => s + (b.total_price || 0), 0)
  const revenueScore = Math.min(40, totalRevenue / 2500)

  // 2. Počet dokončených rezervací — max 20 bodů (10+ = max) → OBJEM
  const countScore = Math.min(20, (completed.length / 10) * 20)

  // 3. Průměrná délka půjčení — max 10 bodů (7+ dní = max)
  const avgDays = completed.length > 0
    ? completed.reduce((s, b) => {
        const start = new Date(b.start_date)
        const end = new Date(b.actual_return_date || b.end_date)
        return s + Math.max(1, (end - start) / 86400000)
      }, 0) / completed.length
    : 0
  const durationScore = Math.min(10, (avgDays / 7) * 10)

  // 4. Průměrná denní cena — < 1800 Kč/den = max 1 bod, 1800→6000 Kč/den = 1→10 bodů
  const totalDays = completed.reduce((s, b) => {
    const start = new Date(b.start_date)
    const end = new Date(b.actual_return_date || b.end_date)
    return s + Math.max(1, (end - start) / 86400000)
  }, 0)
  const avgDailyPrice = totalDays > 0 ? totalRevenue / totalDays : 0
  let priceScore
  if (avgDailyPrice >= 6000) priceScore = 10
  else if (avgDailyPrice <= 1800) priceScore = (avgDailyPrice / 1800) * 1   // 0 → 1 bod
  else priceScore = 1 + ((avgDailyPrice - 1800) / (6000 - 1800)) * 9        // 1 → 10 bodů

  // 5. Věrnost — max 10 bodů → OPAKOVANOST. 1 rezervace = 0, 10 rezervací = 10
  let loyaltyScore = 0
  if (completed.length >= 2) {
    // Jádro: počet návratů (každá rezervace nad první). 10 dokončených = 8 bodů
    const repeats = completed.length - 1
    const repeatPart = Math.min(8, (repeats / 9) * 8)
    // Bonus za dlouhodobost a frekvenci — max 2 body
    const dates = completed.map(b => new Date(b.start_date)).sort((a, b) => a - b)
    const monthsSinceFirst = (Date.now() - dates[0]) / (30 * 86400000)
    const frequency = monthsSinceFirst > 0 ? completed.length / monthsSinceFirst : 0
    const freqPart = Math.min(1, (frequency / 0.5) * 1)
    const tenurePart = Math.min(1, (monthsSinceFirst / 12) * 1)
    loyaltyScore = Math.min(10, repeatPart + freqPart + tenurePart)
  }

  // 6. Hodnocení adminem — obousměrné, −10 až +10 bodů (ruční vstup)
  const ratingScore = Math.max(-10, Math.min(10, Number(adminRating) || 0))
  const avgReviewRating = reviews.length > 0 ? reviews.reduce((s, r) => s + (r.rating || 0), 0) / reviews.length : 0

  // === SRÁŽKY (každá s max limitem) ===

  // 7+8. SOS incidenty — max 40 bodů srážky
  const sevPenalty = { low: 15, medium: 30, high: 50, critical: 80 }
  let sosPenaltyRaw = 0
  sosIncidents.forEach(inc => {
    const base = sevPenalty[inc.severity] || 30
    sosPenaltyRaw += inc.is_customer_fault ? base * 3 : base
  })
  const sosPenalty = Math.min(40, sosPenaltyRaw)

  // 9. Pozdní vrácení — max 20 bodů
  let latePenaltyRaw = 0
  completed.forEach(b => {
    if (b.actual_return_date && b.end_date) {
      // Pražské kalendářní dny (2026-10-06): vrácení na kiosku zapisuje plný čas zavření kóje (D3), ruční cesty jen
      // datum — vrácení kdykoli v poslední den = 0 dní zpoždění, další den = 1 (ne podle hodin od půlnoci UTC)
      const ad = pragueDateStr(b.actual_return_date), ed = pragueDateStr(b.end_date)
      const lateDays = (ad && ed) ? Math.round((Date.parse(ad) - Date.parse(ed)) / 86400000) : 0
      if (lateDays > 0) {
        for (let d = 1; d <= lateDays; d++) latePenaltyRaw += 5 + d * 3
      }
    }
  })
  const latePenalty = Math.min(20, latePenaltyRaw)

  // 10. Storna — max 15 bodů
  let cancelPenaltyRaw = 0
  for (let i = 0; i < cancelled.length; i++) cancelPenaltyRaw += 5 + i * 3
  const cancelPenalty = Math.min(15, cancelPenaltyRaw)

  // 11. Reklamace — max 25 bodů
  let complaintPenaltyRaw = 0
  complaints.forEach(c => {
    if (c.status === 'rejected') complaintPenaltyRaw += 15
    else if (c.status === 'open' || c.status === 'in_progress') complaintPenaltyRaw += 10
    else if (c.status === 'resolved') complaintPenaltyRaw += 3
  })
  const complaintPenalty = Math.min(25, complaintPenaltyRaw)

  const totalPositive = revenueScore + countScore + durationScore + priceScore + loyaltyScore
  const totalNegative = sosPenalty + latePenalty + cancelPenalty + complaintPenalty
  const total = Math.max(-100, Math.min(100, Math.round(totalPositive + ratingScore - totalNegative)))

  const rated = completed.length >= 2 || ratingScore !== 0 || sosPenalty + latePenalty + complaintPenalty > 0

  return {
    total,
    rated,
    rank: getRank(total),
    breakdown: {
      revenue: { score: Math.round(revenueScore * 10) / 10, max: 40, value: totalRevenue },
      bookings: { score: Math.round(countScore * 10) / 10, max: 20, value: completed.length },
      duration: { score: Math.round(durationScore * 10) / 10, max: 10, value: Math.round(avgDays * 10) / 10 },
      dailyPrice: { score: Math.round(priceScore * 10) / 10, max: 10, value: Math.round(avgDailyPrice) },
      loyalty: { score: Math.round(loyaltyScore * 10) / 10, max: 10, value: completed.length },
    },
    adminRating: { value: ratingScore, reviewCount: reviews.length, avgReviewRating: Math.round(avgReviewRating * 10) / 10 },
    penalties: {
      sos: { count: sosIncidents.length, penalty: Math.round(sosPenalty), max: 40 },
      late: { penalty: Math.round(latePenalty), max: 20 },
      cancellations: { count: cancelled.length, penalty: cancelPenalty, max: 15 },
      complaints: { count: complaints.length, penalty: complaintPenalty, max: 25 },
    },
    totalPositive: Math.round(totalPositive * 10) / 10,
    totalNegative: Math.round(totalNegative),
  }
}
