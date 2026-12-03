# „Přidat kus“ — add one more piece of gear to a gear-only booking: interface contract

Backend package 2026-12-04. Three SQL drafts (`sql/20261204a–c`, NOT applied — owner approval pending)
and edge code that is already safe on the branch (inactive until the SQL exists).
Web and app can build and ship their UI before the SQL is applied: see §1.

Scope of the feature (owner's decisions): only a KIND that is not in the booking yet (`helmet`, `jacket`,
`pants`, `gloves`, `boots`; one piece per kind per booking); only until pickup; set pricing applies when
the pieces form a set; a PAID booking gets the piece only AFTER the surcharge is paid; an UNPAID draft
or a 0 Kč surcharge is applied at once.

Marks: **[SQL]** = exists only after the drafts are applied · **[EDGE]** = edge code on the branch.

---

## 1. Is the feature available? (UI may ship first)

Call `rpc('get_gear_add_options', { p_booking_id })` with the customer's session.

| Answer | Meaning | UI |
|---|---|---|
| PostgREST error `PGRST202` / HTTP 404 (function not found) | SQL not applied yet | hide „Přidat kus“ completely, no message |
| `{success:true, editable:true, items:[…]}` with at least one item | available | show the button |
| `{success:true, editable:true, items:[]}` | booking already holds all five kinds | hide the button |
| `{success:true, editable:false, reason}` | not possible for this booking (§2.1) | hide the button |
| `{success:false, error:'not_found' \| 'unauthenticated'}` | not the owner / not a gear booking / no session | hide the button |

Never decide availability from the booking row alone — always from this RPC. Nothing else has to be
checked (no feature flag, no app_settings read).

Without the SQL the payment endpoint refuses the new payload exactly like any other unsupported gear
change today: `409 {success:false, code:'change_not_applicable', reason:'gear_app_format', error:'…'}`
and nothing is charged. So a UI that (wrongly) skipped the check still cannot take money.

---

## 2. RPCs **[SQL]**

All three return `jsonb`. Caller = signed-in customer (role `authenticated`); `anon` has no access.
Only the booking's owner gets data; anybody else gets `not_found`.

### 2.1 `get_gear_add_options(p_booking_id uuid)` — what can be added, sizes, prices (read only)

```
{ success:true, editable:true,
  booking_id, mode:'paid'|'unpaid',
  days: 3,            // days of the booking
  charged_days: 3,    // days the surcharge is charged for (running booking: today..end)
  old_per_day: 200, total: 600,
  sizes: { helmet:'M' },               // kinds already in the booking
  stock_checked: true|false,           // false = stock is not tracked → every size is offered
  self_service: true|false,
  items: [                              // kinds that CAN be added, in price-list order
    { key:'pants', label:'Kalhoty',     // label = Czech name from the price list
      list_price_per_day: 150,          // price-list price of the piece
      added_per_day: 150,               // what the booking's price per day really rises by (set pricing included)
      new_per_day: 350,
      surcharge: 450,                   // added_per_day × charged_days (never negative)
      payment_required: true,           // true only for mode 'paid' with surcharge > 0
      amount_due: 450,                  // what must be paid now (0 when payment_required is false)
      forms_set: false, set_key: null, set_label: null,   // true + set name when set pricing was used
      sizes: [ { size:'S', available:true },
               { size:'XL', available:false, reason:'out_of_stock' },
               { size:'5XL', available:false, reason:'self_service' } ] } ] }
```
Not available: `{ success:true, editable:false, reason, items:[] }` with `reason`:

| reason | When | UI |
|---|---|---|
| `not_editable` | gear already picked up, booking ended / cancelled / active, or reserved but unpaid | hide the button |
| `disabled` | gear rental is switched off in Velín | hide the button |

Notes:
- Prices in `items` are per KIND; they do not depend on the size. `added_per_day` can be lower than
  `list_price_per_day` (the pieces now form a set) or `0` (the piece returns into a set the customer
  still pays in full). Show `surcharge`, not your own multiplication.
- A kind without a size run has one entry `{size:'UNI', available:true}` — send `'UNI'`.
- `available:false` sizes should be shown disabled (`out_of_stock` = „není volná“, `self_service` =
  size not issued by the self-service branch).
- Translated names: `gear_rental_prices.translations` is publicly readable as today; `label` is Czech.
- The list is a snapshot. The binding answer is always §2.2 (dry run) / the payment endpoint.

### 2.2 `customer_add_gear_item(p_booking_id uuid, p_key text, p_size text, p_dry_run boolean default false)`

`p_key` ∈ `helmet|jacket|pants|gloves|boots`, `p_size` = exactly one of the offered sizes.

**Dry run (`p_dry_run:true`)** — price and feasibility, writes nothing:
```
{ success:true, dry_run:true, applied:false,
  key, size, mode:'paid'|'unpaid',
  payment_required: true|false, amount_due, surcharge,
  days, charged_days, list_price_per_day, added_per_day, old_per_day, new_per_day,
  forms_set, set_key, set_label,
  old_total, new_total,                // booking total before / after
  from:{helmet:'M'}, sizes:{helmet:'M', pants:'L'},
  lines:[…] }                          // new price lines (same shape as bookings.gear_lines)
```

**Real call (`p_dry_run:false`)**
- `payment_required` would be `false` (unpaid draft, or surcharge 0) → the piece is written at once:
  `{ success:true, applied:true, new_total, price_diff, qr_pending, …same fields as the dry run }`.
  - `mode:'unpaid'`: the booking total rises; no e-mail (the customer is about to pay the whole booking).
    `qr_pending:true` = the customer had already asked for QR / bank transfer details for this booking;
    the amount changed → reload the payment details (request them again) before showing them.
  - `mode:'paid'` with surcharge 0: one „Rezervace upravena“ e-mail goes out.
- paid booking with surcharge > 0 → **nothing is written**:
  `{ success:false, error:'payment_required', applied:false, amount_due, …same fields… }` → go to §3.

Errors (both modes): `{ success:false, error:<code>, … }`

| error | Meaning | UI text (cs, suggestion) |
|---|---|---|
| `unauthenticated` | no session | „Přihlas se prosím znovu.“ |
| `not_found` | not the owner / not a gear booking | „Výpůjčku se nepodařilo najít.“ |
| `not_editable` | picked up / ended / cancelled / reserved-unpaid | „Výpůjčku už nejde upravit.“ |
| `disabled` | gear rental switched off | „Půjčování výbavy je teď pozastavené.“ |
| `bad_item` | unknown or deactivated kind | „Tenhle kus teď přidat nejde.“ |
| `already_has_item` | the kind is already in the booking | „Tenhle druh výbavy už ve výpůjčce máš.“ → reload options |
| `bad_size` | size not in the price list; with `reason:'self_service'` = not issued by a self-service branch | „Tuhle velikost nemáme v nabídce.“ |
| `out_of_stock` (+`items`) | not free on the branch for the booking's dates | „Tahle velikost už není volná. Zvol jinou.“ → reload options |
| `payment_required` | see above (real call only) | not an error for the customer — continue to payment |
| `failed` | unexpected server error (logged) | „Nepodařilo se to, zkus to prosím znovu.“ |

Recommended flow: options (§2.1) → customer picks kind + size → dry run → show `surcharge` /
`new_total` → on confirm: `payment_required` ? payment (§3) : real call.

### 2.3 `apply_paid_gear_add(…)` — service_role only, never called by UI
Called by the edge functions after the money arrived. Listed here only so nobody tries to call it.

---

## 3. Paying the surcharge (paid booking) **[EDGE]** — same endpoint and steps as any paid booking change

`POST /functions/v1/process-payment` with the customer's session JWT (`Authorization: Bearer <access_token>`,
`apikey: <anon key>`). The service checks the owner, runs the dry run itself and takes the amount from
the server — the client's `amount` is only compared.

Change payload (the ONLY allowed keys; anything else makes it a different kind of change):
```
change: { _gear_add: { key:'pants', size:'L' },
          _base: { p: <options 'total' / dry run 'old_total'> },   // optional, recommended
          new_total: <number> }                                    // optional, ignored by the server
```
`_base.p` (the booking's current `total_price`) lets the server answer `stale_booking` when the booking
changed elsewhere since the page loaded. `_base` may also carry `s` / `e` like the existing edit page
sends them (first 10 characters of `start_date` / `end_date` exactly as the API returns them) — not needed
here, `p` is enough. `amount` = `amount_due` from the dry run.

### 3.1 App — card in the app (PaymentIntent), exactly like today's surcharge of a booking change
Request (what `StripeService.createPaymentIntent(type:'extension', …)` already sends):
```
{ type:'extension', mode:'intent', method:<as today>, booking_id, amount, change,
  card_min:true, attempt_id:'<new id per tap>', payment_method_id?:'<saved card>' }
```
`amount`: `amount_due`; when `amount_due` < 15 send `15` (card minimum, existing helper `cardCharge()`).
Answer 200: `{ success:true, client_secret, payment_intent_id, amount, currency:'czk', customer_id, ephemeral_key }`
(saved card: `{ success:true, off_session:true, status:'succeeded', client_secret, … }` as today).
After the sheet succeeds: `{ action:'complete_extension', payment_intent_id }` (existing `completeExtension()`
+ the existing queue for a lost answer) → §3.4.

### 3.2 Web — card (Stripe hosted Checkout)
```
{ type:'extension', mode:'checkout', booking_id, amount, change, locale?,
  success_url:'<site>/upravit-rezervaci?paid_booking=<booking_id>&session_id={CHECKOUT_SESSION_ID}',
  cancel_url:'<site>/upravit-rezervaci' }
```
`amount` = `amount_due` (also when it is under 15 Kč — the server rounds up itself).
Answer 200: `{ success:true, checkout_url, session_id, amount, currency:'czk' }`; for a surcharge between
1 and 15 Kč additionally `{ due:<real surcharge>, card_rounding, charge:15 }` and `amount` is 15.
The Stripe page shows the line „MotoGo24 — Doplatek za výbavu“ (translated by `locale`).
After the redirect back: `{ action:'complete_extension', session_id }` (existing code of the edit page) → §3.4.

### 3.3 Web — QR / bank transfer
Same body as §3.2 plus `pay_method:'bank'`. Everything in `fioqr/CONTRACT.md` §4.1 applies unchanged
(answer `{ success:true, pay_method:'bank', status:'pending', request_id, vs, amount, spd, qr_url, iban,
account, expires_at, hold_minutes:60, deadline_text, … }`, exact amount without the card minimum, polling
`get_bank_payment_request(p_booking_id)`, cancel `cancel_bank_payment_request`, e-mail with the details).
`change_kind` of the request is `'gear'`. The app does not offer the bank method.

### 3.4 After the payment
The piece is written by the server only (webhook, `complete_extension`, or the bank sync) — the client
never writes it. Booking row, „Rezervace upravena“ e-mail with the payment receipt and the app message
appear together. Repeated calls never add anything twice.

`complete_extension` answers (unchanged shapes):

| HTTP / body | Meaning | UI |
|---|---|---|
| 200 `{success:true, state:'applied' \| 'already_applied', booking_id, total_price}` | piece added | reload the booking, show success |
| 200 `{success:true, state:'already_applied', duplicate_refunded:true}` | the same piece was paid twice; this payment is being returned | reload, „druhá platba se vrací“ |
| 202 `{state:'pending', code:'payment_processing' \| 'payment_unconfirmed'}` | payment not finished yet | wait and ask again |
| 200 `{success:false, state:'not_paid'}` | not paid | back to the form |
| 503 `{state:'retry', code:'apply_failed'}` | could not be written right now | ask again later (the server also retries by itself) |
| 200 `{success:false, state:'failed', code:'change_failed', reason, refund:'auto' \| 'staff', amount, error}` | the piece could not be added any more; booking unchanged; the surcharge is returned (`auto` = card refund started, `staff` = staff return it) | show `error`; reload options |

`reason` values specific to this feature: `out_of_stock`, `already_has_item`, `not_editable`, `bad_size`,
`bad_item`, `disabled`, `gear_price_changed` (the surcharge changed between pricing and payment —
price list, booking contents, or a day passed on a running booking), `not_paid`, `not_found`.
Bank transfer: final state from `get_bank_payment_request` — `paid` / `failed` (+ same `reason`; staff
return the money by transfer) / `expired` / `cancelled`.

### 3.5 Refusals of the payment request (nothing is charged)

| HTTP | code | reason / extra | Meaning |
|---|---|---|---|
| 401 | `auth_required` | | session missing / expired |
| 403 | `forbidden` | | not the owner |
| 409 | `stale_booking` | | `_base` does not match the booking → reload and repeat |
| 409 | `change_not_applicable` | `reason`: `already_has_item`, `out_of_stock`, `bad_size`, `bad_item`, `not_editable`, `disabled`, `not_found`, `unauthenticated` | dry run refused; `error` holds a ready Czech sentence |
| 409 | `change_not_applicable` | `reason:'gear_add_free'` | nothing to pay (unpaid draft / 0 Kč) → use the real call of §2.2 |
| 409 | `change_not_applicable` | `reason:'gear_app_format'` | SQL not applied yet (or the payload has extra keys) |
| 409 | `validation_unavailable` | | the server could not verify the change → try again |
| 409 | `wrong_status` | | booking cancelled / completed |
| 400 | `amount_mismatch` | `expected` | `amount` differs from the server's surcharge by more than 1 Kč → reload and repeat |
| 400 | `below_minimum` | `due`, `charge:15`, `update_required` | app: surcharge under 15 Kč sent without `card_min` / with the exact amount |
| 409 | `payment_in_progress` | `previous_change?`, `pending_change?` | another paid change of this booking is not finished yet (existing behaviour) |
| 503 | `bank_unavailable` | | bank only: request could not be created → offer the card |
| 400 | `bank_not_allowed` | | `pay_method:'bank'` outside `mode:'checkout'` |

All refusals have the shape `{ success:false, code, error, … }`; `code` is the stable key, `error` a Czech
fallback sentence.

---

## 4. What the booking looks like afterwards
- size column of the kind (`pants_size`, …) filled, `gear_lines` / `gear_per_day` / `total_price` updated;
  `discount_amount` and vouchers unchanged;
- `modification_history` gets `{ type:'gear_add', key, size, from, to, gear_changes:{<key>:{from:null,to:<size>}},
  from_per_day, to_per_day, from_total, to_total, charged_days, surcharge, price_diff, forms_set,
  card_rounding?, paid?, payment_ref?, chg_hash?, source:'web'|'stripe_webhook'|'bank_transfer', at }`;
- customers read the booking through the existing gear RPCs / RLS exactly as today.

## 5. Not part of this package
- Removing a piece, changing sizes, changing dates — existing functions, unchanged.
- A second piece of the same kind (stays a second booking).
- Velín: no change (staff edits keep using the existing admin functions).
- Mixed payloads (`_gear_add` together with `p_new_*`, `_gear`, columns…) are NOT a gear add: the server
  treats them exactly as before this package (`_gear_add` is ignored or the change is refused).
