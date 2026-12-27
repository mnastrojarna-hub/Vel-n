// Úloha „voice“ s payload { catalog: true }: seznam hlasů z knihovny ElevenLabs pro výběr ve Velínu
// (Předlohy → postava → „Vybrat hlas z knihovny“: jazyk → muž / žena → hlas). Nic nenamlouvá a nic nestojí —
// ukázky jsou hotové nahrávky ElevenLabs. Každý jazyk má vlastní soubor voices/katalog-<jazyk>.json
// { at, lang, male: [...], female: [...] }, hlasy od nejpoužívanějšího.
import { upload, http } from '../db.js'
import { env, UserError } from '../env.js'

export const CATALOG_LANGS = ['cs', 'sk', 'en', 'ur', 'hi']
const GENDERS = ['male', 'female']
const PAGES = { cs: 3 }   // čeština celá (až 300 hlasů na pohlaví), ostatní jazyky stovka nejpoužívanějších
export const catalogPath = (lang) => `voices/katalog-${lang}.json`

/** Jeden hlas knihovny → řádek seznamu (jen to, co Velín ukazuje a co je potřeba k použití hlasu). */
export function catalogEntry(v, lang) {
  const own = (v.verified_languages || []).find((l) => l.language === lang && l.preview_url)
  return {
    voice_id: v.voice_id, owner: v.public_owner_id || '', name: String(v.name || '').slice(0, 80),
    age: String(v.age || '').replace(/[_-]/g, ' '), accent: String(v.accent || '').replace(/_/g, ' '),
    tags: [v.descriptive, v.use_case].filter(Boolean).join(', ').replace(/_/g, ' ').slice(0, 80),
    note: String(v.description || '').replace(/\s+/g, ' ').trim().slice(0, 160),
    preview: own?.preview_url || v.preview_url || '',
  }
}

export async function voiceCatalog(job) {
  const wanted = (Array.isArray(job.payload?.languages) ? job.payload.languages : CATALOG_LANGS).filter((l) => CATALOG_LANGS.includes(l))
  const base = env('ELEVENLABS_BASE_URL') || 'https://api.elevenlabs.io'
  const result = {}
  for (const lang of wanted) {
    const out = { at: new Date().toISOString(), lang }
    for (const gender of GENDERS) {
      const seen = new Set(), list = []
      for (let page = 0; page < (PAGES[lang] || 1); page++) {
        const p = new URLSearchParams({ language: lang, gender, page_size: '100', page: String(page), sort: 'usage_character_count_1y', include_custom_rates: 'false', include_live_moderated: 'false' })
        const r = await http(`${base}/v1/shared-voices?${p}`, { headers: { 'xi-api-key': env('ELEVENLABS_API_KEY') } })
        if (r.status === 401 || r.status === 403) {
          throw new UserError(`ElevenLabs nedovolil načíst seznam hlasů (${String(r.data?.detail?.message || r.data?.detail?.status || r.text).slice(0, 160)}). Na elevenlabs.io/app/developers/api-keys u klíče zapněte oprávnění „Voices“ (čtení), nebo vypněte „Restrict Key“, a zkuste to znovu.`)
        }
        if (!r.ok) throw new Error(`ElevenLabs seznam hlasů: HTTP ${r.status} ${r.text.slice(0, 200)}`)
        for (const v of r.data.voices || []) {
          if (!v.voice_id || seen.has(v.voice_id) || v.live_moderation_enabled || Number(v.rate ?? 1) > 1) continue
          if (v.gender && String(v.gender).toLowerCase() !== gender) continue
          const e = catalogEntry(v, lang)
          if (!e.preview) continue   // bez ukázky není podle čeho vybírat
          seen.add(v.voice_id); list.push(e)
        }
        if (!r.data.has_more) break
      }
      out[gender] = list
    }
    await upload(catalogPath(lang), Buffer.from(JSON.stringify(out)), 'application/json')
    result[lang] = `${out.male.length} mužských, ${out.female.length} ženských`
    console.log(`  hlasy ${lang}: ${result[lang]}`)
  }
  return { result, cost_czk: 0 }
}
