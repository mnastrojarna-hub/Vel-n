// Přístupy pracovníka (GitHub → Settings → Secrets and variables → Actions). Hodnoty se nikam nevypisují.
export const env = (k) => (process.env[k] || '').trim()

export const SECRET_NAMES = [
  'ANTHROPIC_API_KEY',        // Claude: scénáře, kontrola, vyhodnocení kampaní
  'KLING_API_KEY',            // Kling AI: video
  'OPENAI_API_KEY',           // OpenAI: druhý kreslíř obrázků scén (nepovinné)
  'GEMINI_API_KEY',           // Google (Gemini API): druhý výrobce videa (nepovinné)
  'ELEVENLABS_API_KEY',       // ElevenLabs: hlas
  'GOOGLE_ADS_SA_JSON',       // Google Ads: klíč servisního účtu (celý JSON) — doporučená cesta
  'GOOGLE_ADS_CLIENT_ID',     // Google Ads: druhá cesta (OAuth) — tři hodnoty
  'GOOGLE_ADS_CLIENT_SECRET',
  'GOOGLE_ADS_REFRESH_TOKEN',
  'SKLIK_API_KEY',            // Sklik: klíč API Fénix
]

/** Které přístupy jsou uložené (jen ano / ne) — ukazuje Velín → Marketing → Nastavení. */
export const presentSecrets = () => Object.fromEntries(SECRET_NAMES.map((k) => [k, env(k).length > 0]))

export const hasGoogleAds = () =>
  !!env('GOOGLE_ADS_SA_JSON') || (!!env('GOOGLE_ADS_CLIENT_ID') && !!env('GOOGLE_ADS_CLIENT_SECRET') && !!env('GOOGLE_ADS_REFRESH_TOKEN'))

/** Chyba, kterou má vidět obsluha tak, jak je (bez opakování úlohy). */
export class UserError extends Error {
  constructor(message) { super(message); this.name = 'UserError'; this.final = true }
}
