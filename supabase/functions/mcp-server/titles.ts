// Lidsky čitelné názvy nástrojů (MCP `title` + `annotations.title`) —
// adresář konektorů Claude je vyžaduje u každého nástroje.
const TITLES = {
  motogo_search_motorcycles: 'Search motorcycles',
  motogo_get_motorcycle: 'Motorcycle details',
  motogo_get_availability: 'Check availability',
  motogo_quote: 'Price quote',
  motogo_booking_link: 'Booking link',
  motogo_get_branches: 'Rental branches',
  motogo_get_faq: 'Rental FAQ and policies',
  motogo_validate_promo: 'Check promo code',
  motogo_validate_voucher: 'Check gift voucher',
  motogo_search_routes: 'Search motorcycle routes',
  motogo_get_route: 'Route details',
  motogo_search_places: 'Search places',
  motogo_gear_rental: 'Gear rental',
  motogo_app_info: 'MotoGo24 app info',
  search: 'Search MotoGo24',
  fetch: 'Fetch MotoGo24 item'
};
const RO = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false
};
// deno-lint-ignore no-explicit-any
export function withTitles(tools) {
  return tools.map((t)=>{
    const title = TITLES[t.name] ?? t.name;
    return {
      ...t,
      title,
      annotations: {
        ...RO,
        ...t.annotations ?? {},
        title
      }
    };
  });
}
