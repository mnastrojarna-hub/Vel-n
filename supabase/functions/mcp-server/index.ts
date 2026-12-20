/**
 * MotoGo24 — Edge Function: MCP Server (HTTP Transport)
 *
 * Implementuje Model Context Protocol (MCP) přes HTTP/JSON-RPC 2.0.
 * Specifikace: https://modelcontextprotocol.io/specification/
 *
 * Klient (Claude Desktop / Cursor / Cline / Smithery / vlastní agent) se
 * připojí přes HTTP transport a získá:
 *   - tools/list  → seznam dostupných nástrojů (search, quote, book...)
 *   - tools/call  → vykonat nástroj
 *   - resources/list + resources/read → veřejné MD/JSON zdroje
 *
 * Auth: anonymous pro read tools, optional X-Api-Key pro vyšší rate-limit
 * Jen pro čtení (2026-12-18): rezervaci nezakládá, `motogo_booking_link` vrací odkaz na formulář.
 *
 * URL pro registraci v Claude Desktop:
 *   {
 *     "mcpServers": {
 *       "motogo24": {
 *         "url": "https://vnwnqteskbykeucanlhk.supabase.co/functions/v1/mcp-server"
 *       }
 *     }
 *   }
 */

import { SUPPORT_HOURS_EN } from '../_shared/agent-knowledge/contact-hours.ts'
import { subscriptionFaq } from '../_shared/subscription/public-info.ts'
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { normLang, siteUrl } from '../_shared/agent-knowledge/site-url.ts'
import { branchModeCs, branchPublicFieldsEn } from '../_shared/agent-knowledge/branch-facts.ts'
import { LANG_ENUM, keyFacts, dbFaq, foreignTravelCs, factsMarkdown } from './facts.ts'
import { EXPLORE_TOOLS, execExplore } from './explore.ts'
import { SERVER_INSTRUCTIONS, negotiateVersion } from './protocol.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || ''
const SUPABASE_SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-api-key, mcp-session-id',
}

const sb = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY)

// ============================================================================
// MCP Protocol — JSON-RPC 2.0
// ============================================================================

interface JsonRpcRequest {
  jsonrpc: '2.0'
  id?: string | number | null
  method: string
  params?: Record<string, unknown>
}

interface JsonRpcResponse {
  jsonrpc: '2.0'
  id: string | number | null
  result?: unknown
  error?: { code: number; message: string; data?: unknown }
}

function rpcOk(id: string | number | null | undefined, result: unknown): JsonRpcResponse {
  return { jsonrpc: '2.0', id: id ?? null, result }
}

function rpcErr(id: string | number | null | undefined, code: number, message: string, data?: unknown): JsonRpcResponse {
  return { jsonrpc: '2.0', id: id ?? null, error: { code, message, ...(data !== undefined ? { data } : {}) } }
}

// ============================================================================
// Tool definitions (MCP tools/list)
// ============================================================================

const TOOLS = [
  {
    name: 'motogo_search_motorcycles',
    description: 'Search MotoGo24 motorcycle catalog. Returns motorcycles available for rental matching the criteria (category, license group, power range, max price). Use this when user asks for motorcycle recommendations.',
    inputSchema: {
      type: 'object',
      properties: {
        category: { type: 'string', enum: ['cestovni', 'naked', 'supermoto', 'detske'], description: 'Motorcycle category' },
        license_group: { type: 'string', enum: ['AM', 'A1', 'A2', 'A', 'B', 'N'], description: 'Required driver license group. N = no license needed (kids motorcycles).' },
        kw_min: { type: 'number', description: 'Minimum engine power in kW' },
        kw_max: { type: 'number', description: 'Maximum engine power in kW' },
        price_max: { type: 'number', description: 'Maximum price per day in CZK' },
        language: { type: 'string', enum: LANG_ENUM, description: 'Language of the end customer — returned links open the website in it (default en).' },
      },
    },
  },
  {
    name: 'motogo_get_motorcycle',
    description: 'Get detailed info about a specific motorcycle including full specs, daily prices and pickup branch.',
    inputSchema: {
      type: 'object',
      properties: { moto_id: { type: 'string', description: 'Motorcycle UUID' } },
      required: ['moto_id'],
    },
  },
  {
    name: 'motogo_get_availability',
    description: 'Get booked date ranges for a motorcycle. Use this BEFORE quoting/booking to verify date availability.',
    inputSchema: {
      type: 'object',
      properties: { moto_id: { type: 'string', description: 'Motorcycle UUID' } },
      required: ['moto_id'],
    },
  },
  {
    name: 'motogo_quote',
    description: 'Calculate exact rental price for a motorcycle and date range. Returns per-day breakdown, extras total, promo discount. Does NOT create a booking.',
    inputSchema: {
      type: 'object',
      properties: {
        moto_id: { type: 'string', description: 'Motorcycle UUID' },
        start_date: { type: 'string', format: 'date', description: 'Pickup date (YYYY-MM-DD)' },
        end_date: { type: 'string', format: 'date', description: 'Return date (YYYY-MM-DD), inclusive' },
        extras: { type: 'array', items: { type: 'object' }, description: 'Optional extras [{name, unit_price}]' },
        promo_code: { type: 'string', description: 'Optional promo code' },
      },
      required: ['moto_id', 'start_date', 'end_date'],
    },
  },
  {
    name: 'motogo_booking_link',
    description: 'Read-only server: bookings are NOT created here. Returns booking_url — the MotoGo24 booking form with the motorcycle and dates prefilled, in the customer\'s language. The customer completes the form, accepts the terms and pays there (online, in advance).',
    inputSchema: {
      type: 'object',
      properties: {
        moto_id: { type: 'string' },
        start_date: { type: 'string', format: 'date' },
        end_date: { type: 'string', format: 'date' },
        language: { type: 'string', enum: LANG_ENUM, description: 'Language the customer speaks.' },
      },
      required: ['moto_id'],
    },
  },
  {
    name: 'motogo_get_branches',
    description: 'List MotoGo24 rental branches with address, GPS, mode and opening hours. Two branches, both NONSTOP: Mezná near Pelhřimov (staffed handover at the booked time) and Velké Němčice (100 % self-service with access codes).',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'motogo_get_faq',
    description: 'Get key facts (deposit, damage cover, branches, cancellation, travel ban…) and the FAQ (questions + answers) in the requested language. Optional query filters by keyword (in that language).',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Optional keyword filter' },
        language: { type: 'string', enum: LANG_ENUM, description: 'FAQ language (default en).' },
      },
    },
  },
  {
    name: 'motogo_validate_promo',
    description: 'Validate a promo code. Returns {valid, type, value} if active, {valid:false} otherwise.',
    inputSchema: {
      type: 'object',
      properties: { code: { type: 'string' } },
      required: ['code'],
    },
  },
  {
    name: 'motogo_validate_voucher',
    description: 'Validate a gift voucher code.',
    inputSchema: {
      type: 'object',
      properties: { code: { type: 'string' } },
      required: ['code'],
    },
  },
]

const RESOURCES = [
  { uri: 'motogo://about',         name: 'About MotoGo24',          mimeType: 'text/markdown' },
  { uri: 'motogo://motorcycles',   name: 'Full motorcycle catalog', mimeType: 'application/json' },
  { uri: 'motogo://branches',      name: 'Rental branches',         mimeType: 'application/json' },
  { uri: 'motogo://faq',           name: 'FAQ — rental policies',   mimeType: 'text/markdown' },
  { uri: 'motogo://policies',      name: 'Rental policies summary', mimeType: 'text/markdown' },
]

// ============================================================================
// Tool implementations
// ============================================================================

async function execTool(name: string, args: Record<string, unknown>): Promise<unknown> {
  switch (name) {
    case 'motogo_search_motorcycles': {
      let q = sb.from('motorcycles')
        .select('id, model, brand, category, engine_cc, power_kw, license_required, color, image_url, branch_id, price_mon, price_tue, price_wed, price_thu, price_fri, price_sat, price_sun, ideal_usage, branches(is_open)')
        .eq('status', 'active')
        .order('model')
      if (args.category) q = q.ilike('category', `%${args.category}%`)
      if (args.license_group) q = q.eq('license_required', args.license_group)
      if (args.kw_min) q = q.gte('power_kw', Number(args.kw_min))
      if (args.kw_max) q = q.lte('power_kw', Number(args.kw_max))
      const { data, error } = await q
      if (error) throw new Error(error.message)
      // Trvale zavřená pobočka (is_open=false) se nikde nenabízí — ani její motorky.
      let result = (data || []).filter((m: Record<string, unknown>) =>
        (m.branches as Record<string, unknown> | null)?.is_open !== false)
      if (args.price_max) {
        const maxP = Number(args.price_max)
        result = result.filter((m: Record<string, unknown>) => {
          const prices = ['price_mon','price_tue','price_wed','price_thu','price_fri','price_sat','price_sun']
            .map((k) => Number((m as Record<string, unknown>)[k] || 0))
            .filter((p) => p > 0)
          return prices.length > 0 && Math.min(...prices) <= maxP
        })
      }
      return {
        count: result.length,
        motorcycles: result.map((m: Record<string, unknown>) => ({
          id: m.id, name: `${m.brand || ''} ${m.model}`.trim(),
          category: m.category, power_kw: m.power_kw, engine_cc: m.engine_cc,
          license: m.license_required, color: m.color,
          min_price_per_day: Math.min(...['price_mon','price_tue','price_wed','price_thu','price_fri','price_sat','price_sun']
            .map((k) => Number((m as Record<string, unknown>)[k] || 0)).filter((p) => p > 0)),
          ideal_usage: m.ideal_usage, image_url: m.image_url,
          url: siteUrl(normLang(args.language, 'en'), `/katalog/${m.id}`),
        })),
      }
    }

    case 'motogo_get_motorcycle': {
      // branches má jen gps_lat/gps_lng (latitude/longitude neexistují → dotaz padal).
      const { data, error } = await sb.from('motorcycles')
        .select('*, branches(name, address, city, gps_lat, gps_lng, is_open)')
        .eq('id', args.moto_id)
        .maybeSingle()
      if (error) throw new Error(error.message)
      // Motorka na zavřené pobočce se navenek nenabízí → jako neexistující.
      if (!data || (data.branches as Record<string, unknown> | null)?.is_open === false) {
        throw new Error('Motorcycle not found')
      }
      return data
    }

    case 'motogo_get_availability': {
      const { data, error } = await sb.rpc('get_moto_booked_dates', { p_moto_id: args.moto_id })
      if (error) throw new Error(error.message)
      return { moto_id: args.moto_id, booked_ranges: data || [] }
    }

    case 'motogo_quote': {
      const { moto_id, start_date, end_date, extras = [], promo_code } = args as Record<string, unknown>
      const { data: moto, error: mErr } = await sb.from('motorcycles')
        .select('id, model, price_mon, price_tue, price_wed, price_thu, price_fri, price_sat, price_sun')
        .eq('id', moto_id).maybeSingle()
      if (mErr) throw new Error(mErr.message)
      if (!moto) throw new Error('Motorcycle not found')
      const days = ['sun','mon','tue','wed','thu','fri','sat']
      const start = new Date(String(start_date)), end = new Date(String(end_date))
      let total = 0, count = 0
      const breakdown: Array<{date:string;day:string;price:number}> = []
      const d = new Date(start)
      while (d <= end) {
        const dn = days[d.getDay()]
        const p = Number((moto as Record<string, unknown>)['price_' + dn] ?? 0)
        total += p; count++
        breakdown.push({ date: d.toISOString().slice(0,10), day: dn, price: p })
        d.setDate(d.getDate() + 1)
      }
      const extrasTotal = Array.isArray(extras) ? (extras as Array<{unit_price?:number}>).reduce((s,e) => s + Number(e.unit_price || 0), 0) : 0
      let discount = 0, promoMsg = null
      if (promo_code) {
        const { data: pr } = await sb.rpc('validate_promo_code', { p_code: promo_code })
        if (pr && (pr as Record<string, unknown>).valid) {
          const p = pr as Record<string, unknown>
          if (p.type === 'percent') discount = Math.round(total * Number(p.value) / 100)
          else if (p.type === 'fixed') discount = Number(p.value)
          promoMsg = `Promo aplikováno: −${discount} Kč`
        } else { promoMsg = 'Promo neplatí' }
      }
      return {
        moto_id, days: count, breakdown, rental_total: total, extras_total: extrasTotal,
        promo_discount: discount, promo_message: promoMsg,
        grand_total: total + extrasTotal - discount, currency: 'CZK',
      }
    }

    case 'motogo_booking_link':
    case 'motogo_create_booking': {
      // Jen pro čtení (rozhodnutí majitele 2026-12-18): rezervaci dokončí zákazník sám ve formuláři na webu.
      const a = args as Record<string, unknown>
      const q = new URLSearchParams()
      if (/^[0-9a-f-]{36}$/i.test(String(a.moto_id || ''))) q.set('moto', String(a.moto_id).toLowerCase())
      const iso = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '')
      const st = iso(a.start_date), en = iso(a.end_date)
      if (st) { q.set('start', st); q.set('end', en && en >= st ? en : st) }
      return {
        created: false,
        booking_url: siteUrl(normLang(a.language, 'en'), `/rezervace${q.toString() ? `?${q}` : ''}`),
        message: 'No booking was created — this server is read-only. Give the customer booking_url: the form opens with the motorcycle and dates prefilled; the customer completes it, accepts the terms and pays online there.',
      }
    }

    case 'motogo_get_branches': {
      const { data, error } = await sb.from('branches').select('*').order('name')
      if (error) throw new Error(error.message)
      // Neaktivní / zavřená pobočka se nikde nenabízí (stejně jako web a AI agent).
      const branches = (data || []).filter((b: Record<string, unknown>) => b.active !== false && b.is_open !== false)
        // Režim + čitelná provozní doba místo syrového jsonb opening_hours (AI klient by četl starý seed
        // „Ne zavřeno“); obě pobočky NONSTOP (majitel 2026-10-10).
        .map(({ opening_hours: _oh, ...b }: Record<string, unknown>) => ({ ...b, ...branchPublicFieldsEn(b), mode_cs: branchModeCs(b.type) }))
      return { count: branches.length, branches }
    }

    case 'motogo_get_faq': {
      // Klíčová fakta (opravená dle majitele 2026-10-10 + site.policies) + FAQ z DB v jazyce klienta
      // (dřív 11 natvrdo českých odpovědí s chybami: zahraničí bez omezení, 24/7 přes kódy, 1 pobočka…).
      const lang = normLang(args.language, 'en')
      const query = String(args.query || '').toLowerCase()
      const facts = keyFacts(lang, await foreignTravelCs(sb))
      const subFaq = await subscriptionFaq(sb)
      if (subFaq) facts.push(subFaq)
      const keyHits = query ? facts.filter((f) => (f.q + ' ' + f.a).toLowerCase().includes(query)) : facts
      const faqs = (await dbFaq(sb, lang, query)).slice(0, 40)
      return { language: lang, binding_language: 'cs', key_facts: keyHits, count: faqs.length, faqs }
    }

    case 'motogo_validate_promo': {
      const { data, error } = await sb.rpc('validate_promo_code', { p_code: args.code })
      if (error) throw new Error(error.message)
      return data || { valid: false }
    }

    case 'motogo_validate_voucher': {
      const { data, error } = await sb.rpc('validate_voucher_code', { p_code: args.code })
      if (error) throw new Error(error.message)
      return data || { valid: false }
    }

    default:
      throw new Error(`Unknown tool: ${name}`)
  }
}

async function readResource(uri: string): Promise<{ uri: string; mimeType: string; text: string }> {
  if (uri === 'motogo://about') {
    const facts = keyFacts('en', await foreignTravelCs(sb))
    return {
      uri, mimeType: 'text/markdown',
      text: factsMarkdown('MotoGo24 — motorcycle rental, Czech Republic (Vysočina)', facts)
        + `\nContact: +420 774 256 271 (general enquiries ${SUPPORT_HOURS_EN}; SOS line 24/7) · info@motogo24.cz · Mezná 9, 393 01 Pelhřimov, CZ\nWeb: https://www.motogo24.cz (cs) · ${siteUrl('en', '/')} (en, de, es, fr, nl, pl, uk via ?lang=)\n`,
    }
  }
  if (uri === 'motogo://motorcycles') {
    const { data } = await sb.from('motorcycles').select('id, model, brand, category, power_kw, engine_cc, license_required, status, branches(is_open)').eq('status', 'active')
    // Motorky zavřené pobočky vynech; embed branches jen pro filtr, ven se nevrací.
    const motos = (data || [])
      .filter((m: Record<string, unknown>) => (m.branches as Record<string, unknown> | null)?.is_open !== false)
      .map(({ branches: _b, ...m }: Record<string, unknown>) => m)
    return { uri, mimeType: 'application/json', text: JSON.stringify(motos) }
  }
  if (uri === 'motogo://branches') {
    // Stejná data jako tool (režim + čitelná provozní doba), ne syrový jsonb opening_hours.
    const { branches } = await execTool('motogo_get_branches', {}) as { branches: unknown[] }
    return { uri, mimeType: 'application/json', text: JSON.stringify(branches) }
  }
  if (uri === 'motogo://faq') {
    const faqs = await execTool('motogo_get_faq', { language: 'en' }) as { key_facts: Array<{q:string;a:string}>; faqs: Array<{q:string;a:string}> }
    let md = '# MotoGo24 FAQ\n\n'
    for (const f of [...faqs.key_facts, ...faqs.faqs]) md += `## ${f.q}\n\n${f.a}\n\n`
    return { uri, mimeType: 'text/markdown', text: md }
  }
  if (uri === 'motogo://policies') {
    return {
      uri, mimeType: 'text/markdown',
      text: factsMarkdown('MotoGo24 Rental Policies (summary — the Czech General Terms are binding)', keyFacts('en', await foreignTravelCs(sb))),
    }
  }
  throw new Error(`Unknown resource: ${uri}`)
}

// ============================================================================
// Logging
// ============================================================================

async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('')
}

async function logCall(toolName: string, args: Record<string, unknown>, statusCode: number, latencyMs: number, outcome: string, ip: string, ua: string, partnerId: string | null) {
  try {
    const ipHash = await sha256Hex(ip + '|motogo24')
    await sb.from('ai_traffic_log').insert({
      source: 'mcp',
      bot_name: ua.slice(0, 100) || 'mcp-client',
      user_agent: ua.slice(0, 500),
      path: `mcp://${toolName}`,
      endpoint: toolName,
      method: 'tools/call',
      ip_hash: ipHash,
      partner_id: partnerId,
      status_code: statusCode,
      latency_ms: latencyMs,
      outcome,
      details: { args_keys: Object.keys(args) },
    })
  } catch { /* silent */ }
}

// ============================================================================
// Server
// ============================================================================

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })

  const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown'
  const ua = req.headers.get('user-agent') || 'mcp-client'

  // Optional API key auth
  let partnerId: string | null = null
  const apiKey = req.headers.get('x-api-key')
  if (apiKey) {
    const hash = await sha256Hex(apiKey)
    const { data } = await sb.from('api_keys').select('id, is_active, revoked_at').eq('key_hash', hash).maybeSingle()
    if (data && data.is_active && !data.revoked_at) partnerId = data.id
  }

  // Discovery endpoint (GET / nebo /info)
  if (req.method === 'GET' && (req.headers.get('accept') || '').includes('text/event-stream')) {
    // Streamable HTTP: samostatný SSE proud nenabízíme (server nic sám neposílá) → 405 dle specifikace.
    return new Response(null, { status: 405, headers: { ...CORS, Allow: 'POST, OPTIONS' } })
  }
  if (req.method === 'GET') {
    return new Response(JSON.stringify({
      name: 'motogo24-mcp',
      version: '1.0.0',
      description: 'MotoGo24 motorcycle rental MCP server. Read-only: search catalog, check availability, get quotes, get a link to the booking form.',
      protocolVersion: '2024-11-05',
      capabilities: {
        tools: { listChanged: false },
        resources: { listChanged: false, subscribe: false },
      },
      info: {
        provider: 'MotoGo24',
        contact: 'info@motogo24.cz',
        homepage: 'https://www.motogo24.cz',
        languages: LANG_ENUM,
        currencies: ['CZK'],
        regions: ['CZ', 'SK', 'AT', 'DE', 'PL'],
      },
    }, null, 2), {
      headers: { ...CORS, 'Content-Type': 'application/json' },
    })
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify(rpcErr(null, -32600, 'Only POST or GET allowed')), {
      status: 405, headers: { ...CORS, 'Content-Type': 'application/json' },
    })
  }

  let request: JsonRpcRequest
  try {
    request = await req.json()
  } catch {
    return new Response(JSON.stringify(rpcErr(null, -32700, 'Parse error')), {
      status: 400, headers: { ...CORS, 'Content-Type': 'application/json' },
    })
  }

  const { id, method, params } = request
  // Notifikace (bez id, např. notifications/initialized) se nepotvrzují tělem — Streamable HTTP: 202 Accepted.
  if ((id === undefined || id === null) && typeof method === 'string' && method.startsWith('notifications/')) {
    return new Response(null, { status: 202, headers: CORS })
  }
  const startedAt = Date.now()

  try {
    let result: unknown
    switch (method) {
      case 'initialize':
        result = {
          protocolVersion: negotiateVersion((params as Record<string, unknown>)?.protocolVersion),
          serverInfo: { name: 'motogo24-mcp', title: 'MotoGo24 — půjčovna motorek / motorcycle rental Czechia', version: '1.1.0' },
          capabilities: { tools: { listChanged: false }, resources: { listChanged: false } },
          instructions: SERVER_INSTRUCTIONS,
        }
        break
      case 'tools/list':
        result = { tools: [...TOOLS.map((t) => ({ ...t, annotations: { readOnlyHint: true, openWorldHint: false } })), ...EXPLORE_TOOLS] }
        break
      case 'tools/call': {
        const p = params as { name?: string; arguments?: Record<string, unknown> }
        if (!p?.name) throw new Error('Missing tool name')
        const args = p.arguments || {}
        const out = (await execExplore(sb, p.name, args, execTool)) ?? await execTool(p.name, args)
        result = {
          content: [{ type: 'text', text: typeof out === 'string' ? out : JSON.stringify(out, null, 2) }],
          isError: false,
        }
        const outcome = (p.name === 'motogo_quote' || p.name === 'motogo_booking_link') ? 'quote' : 'view'
        void logCall(p.name, p.arguments || {}, 200, Date.now() - startedAt, outcome, ip, ua, partnerId)
        break
      }
      case 'resources/list':
        result = { resources: RESOURCES }
        break
      case 'resources/read': {
        const p = params as { uri?: string }
        if (!p?.uri) throw new Error('Missing resource uri')
        const r = await readResource(p.uri)
        result = { contents: [r] }
        break
      }
      case 'ping':
        result = {}
        break
      default:
        return new Response(JSON.stringify(rpcErr(id, -32601, `Method not found: ${method}`)), {
          headers: { ...CORS, 'Content-Type': 'application/json' },
        })
    }

    return new Response(JSON.stringify(rpcOk(id, result)), {
      headers: { ...CORS, 'Content-Type': 'application/json' },
    })
  } catch (e) {
    const msg = (e as Error).message
    void logCall((params as Record<string, unknown>)?.name as string || method, (params as Record<string, unknown>)?.arguments as Record<string, unknown> || {}, 500, Date.now() - startedAt, 'error', ip, ua, partnerId)
    return new Response(JSON.stringify(rpcErr(id, -32603, msg)), {
      status: 200, // JSON-RPC error v body, ne HTTP status
      headers: { ...CORS, 'Content-Type': 'application/json' },
    })
  }
})
