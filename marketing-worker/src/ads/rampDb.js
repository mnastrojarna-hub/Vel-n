// Postupný náběh rozpočtu — čtení z databáze (pravidla a výpočty jsou v ramp.js).
import { sb, must } from '../db.js'
import { rampSteps, rampLimits } from './ramp.js'

/** Kampaně založené z Velínu, které vznikly s náběhem (mkt_ad_builds.result.ramp). */
export async function rampBuilds() {
  return must(await sb.from('mkt_ad_builds').select('platform, campaign_id, result').eq('status', 'built').not('campaign_id', 'is', null).limit(500), 'založené kampaně')
    .filter((b) => b.result?.ramp)
}

/** Horní meze rozpočtu pro pojistky (prázdné, když náběh není nastavený). */
export async function loadRampLimits(ads, today) {
  return rampSteps(ads).length ? rampLimits(ads, await rampBuilds(), today) : new Map()
}
