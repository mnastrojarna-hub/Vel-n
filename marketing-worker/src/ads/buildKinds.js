// Typy kampaní Google Ads, které pracovník umí založit z návrhu (mkt_ad_builds.spec.type). Každý typ má
// vlastní pojistky, kontrolu obrázků a stavbu zápisu; společný postup je v build.js.
//   search  — vyhledávání (buildSpec.js)        pmax — Performance Max (pmaxSpec.js)
//   display — bannery v obsahové síti (displaySpec.js)
import { checkBuild, toOperations } from './buildSpec.js'
import { allImages, checkMedia, onlyBrandErrors } from './buildMedia.js'
import { checkPmax, pmaxPaths, pmaxKeys, checkPmaxMedia, toPmaxOps } from './pmaxSpec.js'
import { checkDisplay, displayPaths, displayKeys, checkDisplayMedia, toDisplayOps } from './displaySpec.js'
import { goalState, ensureAssets, audiencesFor } from './googleExtras.js'

export const KINDS = {
  search: {
    check: checkBuild, paths: (c) => [...allImages(c), c.logo], media: checkMedia,
    prepare: async () => ({}),
    ops: (c, id, media, x) => toOperations(c, id, media, x.brand),
    // logo a název firmy Google u účtu nepovolil: kampaň vznikne s obrázky, bez nich
    fallback: (e, labels, x) => (x.brand !== false && onlyBrandErrors(e, labels) ? { ...x, brand: false } : null),
  },
  pmax: {
    check: checkPmax, paths: pmaxPaths, media: checkPmaxMedia,
    // podklady předem (doporučený postup Googlu), cíl „zaplacená rezervace“ se najde nebo založí s kampaní
    prepare: async (acc, c, media) => ({ ...(await goalState(acc)), ready: await ensureAssets(acc, pmaxKeys(c), media) }),
    ops: toPmaxOps,
  },
  display: {
    check: checkDisplay, paths: displayPaths, media: checkDisplayMedia,
    prepare: async (acc, c, media) => {
      const a = await audiencesFor(acc, c)
      return a.reasons.length ? { reasons: a.reasons } : { audiences: a.audiences, counts: a.counts, ready: await ensureAssets(acc, displayKeys(c), media) }
    },
    ops: toDisplayOps,
  },
}
export const kindOf = (spec) => KINDS[spec?.type] || KINDS.search
