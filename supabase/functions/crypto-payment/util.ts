// ===== crypto-payment/util.ts =====
// Společné pro moduly crypto-payment: odpovědi s CORS, typy volajícího, kontrola UUID.
export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
export const json = (o, status = 200)=>new Response(JSON.stringify(o), {
    status,
    headers: {
      ...CORS,
      'Content-Type': 'application/json'
    }
  });
export const fail = (error, status = 400)=>json({
    success: false,
    error
  }, status);
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v)=>typeof v === 'string' && UUID.test(v);
export const privileged = (c)=>c.kind === 'service' || c.kind === 'admin';
