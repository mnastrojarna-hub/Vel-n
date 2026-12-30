// ===== _shared/crypto/links.ts =====
// Odkazy do e-mailů: stránka se stavem platby a stránka pro zadání adresy vratky (web K5). Čeština na
// motogo24.cz, ostatní jazyky na motogo24.com (+ ?lang= jako u návratů ze Stripe — stripe-customer.ts).
// Cesty jsou ČESKÉ (/potvrzeni, /upravit-rezervaci, /vratka-krypto) — web je musí obsloužit na všech doménách.
const DOMAIN_CS = 'https://www.motogo24.cz';
const DOMAIN_INTL = 'https://motogo24.com';
export const siteFor = (lang)=>lang === 'cs' ? DOMAIN_CS : DOMAIN_INTL;
function withLang(url, lang) {
  if (lang === 'cs' || lang === 'en') return url;
  return url + (url.includes('?') ? '&' : '?') + 'lang=' + lang;
}
/** Stránka se stavem platby (čekací panel webu). */ export function payStatusUrl(lang, t) {
  const base = siteFor(lang);
  if (t.kind === 'shop_order' && t.orderId) return withLang(`${base}/potvrzeni?order_id=${t.orderId}&flow=crypto`, lang);
  if (t.kind === 'booking_change' && t.bookingId) return withLang(`${base}/upravit-rezervaci?crypto_pay=${t.bookingId}`, lang);
  return withLang(`${base}/potvrzeni?booking_id=${t.bookingId}&flow=cryptodocs`, lang);
}
/** Stránka pro adresu vratky (token z crypto_refunds.address_token). */ export const refundUrl = (lang, token)=>withLang(`${siteFor(lang)}/vratka-krypto?t=${encodeURIComponent(token)}`, lang);
