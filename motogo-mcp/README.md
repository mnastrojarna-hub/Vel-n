# MotoGo24 — motopůjčovna a půjčovna motorek v Česku pro AI agenty (MCP)

**MotoGo24** is a modern motorcycle rental (motopůjčovna / půjčovna motorek) in the Czech Republic.
This package connects AI assistants (Claude Desktop, Cursor, Cline, VS Code, any MCP client) to the official
read-only MotoGo24 MCP server: motorcycles for rent, live availability, exact prices, a prefilled booking link,
gear rental, branches, FAQ — plus 1,100+ motorcycle routes and ~50,000 places for every rider.

- Branches: **Mezná u Pelhřimova** (Vysočina, staffed handover) and **Velké Němčice u Brna** (South Moravia,
  fully self-service 24/7). Both open nonstop. More branches across Czechia in preparation.
- No deposit · 100% contractual damage cover · riding gear included · unlimited km · delivery anywhere in Czechia
- Online booking and changes (extend, shorten, move, other bike, handover place), gift vouchers, gear rental without a bike
- Free app (iPhone, Android) with routes, navigation, ride recording, places and SOS

## Use

Claude Desktop / Cursor (`mcpServers` config):

```json
{ "mcpServers": { "motogo24": { "command": "npx", "args": ["-y", "motogo24"] } } }
```

Or connect directly over HTTP (Streamable HTTP, no install):
`https://vnwnqteskbykeucanlhk.supabase.co/functions/v1/mcp-server`

## Tools (read-only)

| Tool | What it does |
|---|---|
| `motogo_search_motorcycles` | find a bike by category, licence group (A, A2, A1, B, none), power, price |
| `motogo_get_motorcycle`, `motogo_get_availability` | detail and booked dates |
| `motogo_quote` | exact price for dates |
| `motogo_booking_link` | prefilled booking form — the customer pays there |
| `motogo_get_branches`, `motogo_get_faq` | branches, rules, FAQ (8 languages) |
| `motogo_gear_rental` | gear without a motorcycle: price list, quote, order link |
| `motogo_search_routes`, `motogo_get_route` | motorcycle routes with waypoints and places |
| `motogo_search_places` | castles, lookouts, lakes, sights… near a point |
| `motogo_app_info` | what the free app does, store links |
| `search`, `fetch` | generic search over all content |
| `motogo_validate_promo`, `motogo_validate_voucher` | check a code |

The server never creates bookings and never handles personal data, payments or access codes.

Web: https://www.motogo24.cz · info@motogo24.cz · +420 774 256 271 · MotoGo24 s.r.o., IČO 29909864
