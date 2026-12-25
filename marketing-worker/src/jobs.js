// Druhy práce ve frontě mkt_jobs → kdo je vyřizuje.
import { seed } from './seed.js'
import { ideas, script, revise } from './studio/write.js'
import { produce } from './studio/produce.js'
import { adsSync } from './ads/sync.js'
import { adsRun } from './ads/run.js'
import { adsApply, adsRollback } from './ads/apply.js'
import { measure } from './measure.js'

export const HANDLERS = {
  seed,                 // načíst předlohy (texty + referenční obrázky) z repozitáře do Velínu
  ideas,                // navrhnout náměty dílů
  script,               // napsat scénář
  revise,               // přepsat scénář podle komentáře
  produce,              // vyrobit video (hlas → záběry → sestřih → titulky)
  reshoot: produce,     // přetočit označené záběry a znovu sestavit
  ads_sync: adsSync,    // stáhnout stav kampaní
  ads_run: adsRun,      // vyhodnotit kampaně a navrhnout změny
  ads_apply: adsApply,  // provést schválenou změnu
  ads_rollback: adsRollback,
  measure,              // počasí, denní čísla, očekávání
}
