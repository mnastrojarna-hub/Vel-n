import { serve } from 'https://deno.land/std@0.177.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { requireAdminOrService, forbidden } from '../_shared/auth.ts'
// Patička e-mailu: provozovatel z app_settings.company_info (_shared/company.ts), nic natvrdo.
import { emailFooterCompanyHtml, loadCompany } from '../_shared/company.ts'

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY') || ''
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || ''
const SUPABASE_SERVICE_KEY = (Deno.env.get('SB_SECRET_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')) || ''
const FROM_EMAIL = Deno.env.get('FROM_EMAIL') || 'noreply@motogo24.cz'
const SITE_URL = Deno.env.get('SITE_URL') || 'https://www.motogo24.cz'
const FB_URL = 'https://www.facebook.com/profile.php?id=61581614672839'
const IG_URL = 'https://www.instagram.com/moto.go24/'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  })
}

interface OrderItem {
  name: string
  sku?: string
  quantity: number
  unit_price?: number
}

interface OrderEmailRequest {
  supplier_email: string
  supplier_name: string
  items: OrderItem[]
  notes?: string
  order_id?: string
  order_number?: string
}

function buildOrderHtml(req: OrderEmailRequest): string {
  const itemRows = req.items.map(it => {
    const total = (it.quantity || 0) * (it.unit_price || 0)
    return `<tr>
      <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb">${it.name}${it.sku ? ` <span style="color:#6b7280">(${it.sku})</span>` : ''}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;text-align:center">${it.quantity}</td>
      ${it.unit_price ? `<td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;text-align:right">${Number(it.unit_price).toLocaleString('cs-CZ')} Kč</td>` : ''}
      ${it.unit_price ? `<td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;text-align:right;font-weight:bold">${total.toLocaleString('cs-CZ')} Kč</td>` : ''}
    </tr>`
  }).join('')

  const grandTotal = req.items.reduce((s, it) => s + (it.quantity || 0) * (it.unit_price || 0), 0)
  const hasPrice = req.items.some(it => it.unit_price)

  return `<!DOCTYPE html><html lang="cs"><head><meta charset="UTF-8"></head>
<body style="margin:0;padding:0;background:#d9dee2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f1a14;-webkit-font-smoothing:antialiased">
  <div style="max-width:780px;margin:0 auto;background:#ffffff">
    <div style="background:#000000;padding:36px 24px;text-align:center">
      <img src="${SITE_URL}/gfx/logo-icon.png" alt="MotoGo24" width="110" height="110" style="display:inline-block;border:0;margin-bottom:16px"/>
      <div style="color:#ffffff;font-size:32px;font-weight:900;letter-spacing:3px;line-height:1">MOTO GO 24</div>
      <div style="color:#ffffff;font-size:11px;font-weight:400;letter-spacing:6px;margin-top:8px">PŮJČOVNA MOTOREK</div>
    </div>
    <div style="padding:32px;color:#0f1a14;font-size:14px;line-height:1.7">
      <p style="color:#374151;font-size:14px;line-height:1.7">Dobrý den,</p>
      <p style="color:#374151;font-size:14px;line-height:1.7">rádi bychom objednali následující položky${req.order_number ? ` (č. obj. <strong>${req.order_number}</strong>)` : ''}:</p>

      <table style="width:100%;border-collapse:collapse;margin:20px 0;font-size:13px">
        <thead>
          <tr style="background:#f9fafb">
            <th style="padding:8px 12px;text-align:left;border-bottom:2px solid #d1d5db">Položka</th>
            <th style="padding:8px 12px;text-align:center;border-bottom:2px solid #d1d5db">Množství</th>
            ${hasPrice ? '<th style="padding:8px 12px;text-align:right;border-bottom:2px solid #d1d5db">Cena/ks</th>' : ''}
            ${hasPrice ? '<th style="padding:8px 12px;text-align:right;border-bottom:2px solid #d1d5db">Celkem</th>' : ''}
          </tr>
        </thead>
        <tbody>${itemRows}</tbody>
        ${hasPrice ? `<tfoot><tr style="background:#f0fdf4">
          <td colspan="3" style="padding:8px 12px;text-align:right;font-weight:bold">Celkem:</td>
          <td style="padding:8px 12px;text-align:right;font-weight:bold;color:#1a8a18">${grandTotal.toLocaleString('cs-CZ')} Kč</td>
        </tr></tfoot>` : ''}
      </table>

      ${req.notes ? `<p style="color:#374151;font-size:14px;line-height:1.7"><strong>Poznámka:</strong> ${req.notes}</p>` : ''}

      <p style="color:#374151;font-size:14px;line-height:1.7;margin-top:24px">Prosíme o potvrzení objednávky a předpokládaný termín dodání.</p>
      <p style="color:#374151;font-size:14px;line-height:1.7">Děkujeme,<br><strong>MotoGo24</strong></p>
    </div>
    <div style="background:#000000;padding:24px 32px">
      <div style="border:1px solid #74FB71;border-radius:6px;padding:16px;color:#ffffff;font-size:12px;line-height:1.7">
        <div style="font-size:14px;font-weight:800;color:#ffffff">Motogo24</div>
        ${emailFooterCompanyHtml()}
        <div><span style="color:#9ca3af">Telefon:</span> <span style="color:#74FB71">+420 774 256 271</span></div>
        <div><span style="color:#9ca3af">E-mail:</span> <span style="color:#74FB71">info@motogo24.cz</span></div>
        <div><span style="color:#9ca3af">Web:</span> <span style="color:#74FB71">www.motogo24.cz</span></div>
      </div>
      <div style="text-align:center;margin-top:18px;padding-top:16px;border-top:1px solid #1f3a2c">
        <div style="color:#9ca3af;font-size:11px;letter-spacing:2px;margin-bottom:10px">SLEDUJTE NÁS</div>
        <a href="${FB_URL}" style="display:inline-block;margin:0 6px;text-decoration:none" target="_blank" rel="noopener"><img src="${SITE_URL}/gfx/facebook-footer.svg" alt="Facebook" width="32" height="32" style="display:inline-block;border:0"/></a>
        <a href="${IG_URL}" style="display:inline-block;margin:0 6px;text-decoration:none" target="_blank" rel="noopener"><img src="${SITE_URL}/gfx/instagram-footer.svg" alt="Instagram" width="32" height="32" style="display:inline-block;border:0"/></a>
      </div>
    </div>
  </div>
</body></html>`
}

async function sendWithRetry(payload: Record<string, unknown>, retries = 3): Promise<Response> {
  for (let attempt = 1; attempt <= retries; attempt++) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    if (res.ok) return res
    if (attempt < retries) await new Promise(r => setTimeout(r, attempt * 2000))
  }
  throw new Error('Resend: all retries failed')
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS })

  // Bezpečnostní gate: objednávkové maily dodavatelům jen service_role nebo admin.
  const auth = await requireAdminOrService(req)
  if (!auth.ok) return forbidden(CORS, auth.reason)

  try {
    const body: OrderEmailRequest = await req.json()
    const { supplier_email, supplier_name, items, notes, order_id, order_number } = body

    if (!supplier_email || !items?.length) {
      return json({ error: 'Missing supplier_email or items' }, 400)
    }

    await loadCompany(createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY)) // patička = kdo objednává (aktuální provozovatel)
    const html = buildOrderHtml(body)
    const subject = `Objednávka${order_number ? ` ${order_number}` : ''} — MotoGo24`

    await sendWithRetry({
      from: FROM_EMAIL,
      to: [supplier_email],
      subject,
      html,
    })

    // Log to DB
    const sb = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY)

    // Odesláno = stav 'ordered' (hodnotu 'sent' tabulka nezná, zápis by se neprovedl)
    if (order_id) {
      await sb.from('purchase_orders').update({
        status: 'ordered',
        sent_at: new Date().toISOString(),
      }).eq('id', order_id)
    }

    // Log the sent email
    await sb.from('debug_log').insert({
      source: 'send-order-email',
      action: 'order_email_sent',
      component: 'edge_function',
      status: 'ok',
      request_data: { supplier_email, supplier_name, order_number, item_count: items.length },
    })

    return json({ success: true, message: `Order email sent to ${supplier_email}` })
  } catch (e) {
    // Log failure
    try {
      const sb = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY)
      await sb.from('debug_log').insert({
        source: 'send-order-email',
        action: 'order_email_failed',
        component: 'edge_function',
        status: 'error',
        error_message: e.message,
      })
    } catch {}
    return json({ error: e.message }, 500)
  }
})
