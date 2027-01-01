// Tržba a vytížení pro AI Copilota — port velin/src/lib/metrics.js + revenueUtils.js (držet shodné!).
// TRŽBA = doklady: přijaté platby (DP + KF + e-shop) − dobropisy, podle DATA DOKLADU (rozhodnutí majitele 2026-12-29).
// VYTÍŽENÍ = půjčené dny / dny, kdy motorka půjčená být mohla (ve flotile, ne v servisu, pobočka neměla zavřeno).
import { bookingBranchOf, fetchAllRows } from './tools-constants.ts';
import { buildFleetTimeline, dayNum, loadMotoMoves, summarizeByBranch } from './tools-branch-fleet.ts';
export const REVENUE_NOTE = 'Tržba = přijaté platby podle dokladů minus dobropisy, podle data dokladu (stejné číslo jako Velín → Finance a Analýza).';
export const UTIL_NOTE = 'Vytížení = půjčené dny z dní, kdy motorka půjčená být mohla (ve flotile, ne v servisu, pobočka neměla zavřeno).';
const PAID_TYPES = [
  'payment_receipt',
  'final',
  'shop_final',
  'credit_note'
];
export const invoiceDay = (i)=>String(i?.issue_date || i?.created_at || '').slice(0, 10);
/** Kalendářní den v Praze 'YYYY-MM-DD' před `back` dny. */ export const pragueDay = (d = new Date())=>new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Prague',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(d);
/** Řádky tržby z dokladů: bez stornovaných a testovacích, e-shop objednávka s dokladem o platbě se nepočítá podruhé. */ export function revenueRows(invoices) {
  const rows = (invoices || []).filter((i)=>i.status !== 'cancelled' && i.status !== 'refunded' && i.bookings?.is_test !== true && i.profiles?.is_test_account !== true && PAID_TYPES.includes(i.type));
  const withReceipt = new Set(rows.filter((i)=>i.type === 'payment_receipt' && i.order_id).map((i)=>i.order_id));
  return rows.filter((i)=>!(i.type === 'shop_final' && i.order_id && withReceipt.has(i.order_id))).map((i)=>({
      ...i,
      amount: Number(i.total) || 0,
      day: invoiceDay(i)
    }));
}
export const inPeriod = (rows, from, to = null)=>rows.filter((r)=>(!from || r.day >= from) && (!to || r.day <= to));
export const sumAmount = (rows)=>Math.round(rows.reduce((s, r)=>s + r.amount, 0) * 100) / 100;
export async function loadRevenue(sb) {
  return revenueRows(await fetchAllRows(()=>sb.from('invoices').select('id, type, status, total, issue_date, created_at, booking_id, order_id, customer_id, bookings:booking_id(is_test), profiles:customer_id(is_test_account)').in('type', PAID_TYPES).order('created_at', {
      ascending: false
    }).order('id')));
}
/** Rozpad tržby přes rezervaci dokladu; doklad bez rezervace (e-shop, poukaz, předplatné) = `other`.
 *  Trvale vyřazené motorky: v total a byBranch zůstávají, v byMoto nejsou (`retired`, `retiredByBranch`). */ export function splitRevenue(rows, bookings, motorcycles) {
  const byId = Object.fromEntries(bookings.map((b)=>[
      b.id,
      b
    ])), motoBranch = Object.fromEntries(motorcycles.map((m)=>[
      m.id,
      m.branch_id
    ]));
  const gone = new Set(motorcycles.filter((m)=>m.status === 'retired').map((m)=>m.id));
  const out = {
    total: 0,
    byBooking: {},
    byMoto: {},
    byBranch: {},
    byCustomer: {},
    gearByBranch: {},
    gear: 0,
    other: 0,
    retired: 0,
    retiredByBranch: {}
  };
  const add = (o, k, v)=>{
    if (k) o[k] = (o[k] || 0) + v;
  };
  for (const r of rows){
    out.total += r.amount;
    const b = r.booking_id ? byId[r.booking_id] : null;
    add(out.byCustomer, r.customer_id || b?.user_id, r.amount);
    if (!b) {
      out.other += r.amount;
      continue;
    }
    add(out.byBooking, b.id, r.amount);
    const br = bookingBranchOf(b, motoBranch);
    add(out.byBranch, br, r.amount);
    if (b.booking_kind === 'gear') {
      out.gear += r.amount;
      add(out.gearByBranch, br, r.amount);
    } else if (gone.has(b.moto_id)) {
      out.retired += r.amount;
      add(out.retiredByBranch, br, r.amount);
    } else add(out.byMoto, b.moto_id, r.amount);
  }
  return out;
}
const emptyUtil = ()=>({
    motoDays: 0,
    rentedDays: 0,
    serviceDays: 0,
    closedDays: 0,
    availableDays: 0
  });
/** Vytížení v % (1 desetinné místo), bez dat null. */ export const utilPct = (u)=>u && u.availableDays > 0 ? Math.round(u.rentedDays / u.availableDays * 1000) / 10 : null;
export function utilization(tl, closures, services, today) {
  const span = (rows, key, a, z)=>{
    const m = {};
    for (const r of rows){
      const s = dayNum(r[a]), e = dayNum(r[z]) ?? today;
      if (r[key] && s != null) (m[r[key]] ||= []).push([
        s,
        Math.max(s, e)
      ]);
    }
    return m;
  };
  const closed = span(closures, 'branch_id', 'closed_from', 'closed_to'), inService = span(services, 'moto_id', 'service_date', 'completed_date');
  const hit = (list, d)=>!!list && list.some(([s, e])=>d >= s && d <= e);
  const out = {
    total: emptyUtil(),
    byMoto: {},
    byBranch: {},
    byCategory: {}
  };
  for (const t of tl.motos){
    const base = [
      out.total,
      out.byMoto[t.moto.id] ||= emptyUtil(),
      out.byCategory[t.moto.category || 'unknown'] ||= emptyUtil()
    ];
    for(let i = 0; i < t.loc.length; i++){
      const d = t.start + i, b = t.loc[i];
      const kind = t.rented[i] ? 'rentedDays' : hit(inService[t.moto.id], d) ? 'serviceDays' : b && hit(closed[b], d) ? 'closedDays' : null;
      for (const g of b ? [
        ...base,
        out.byBranch[b] ||= emptyUtil()
      ] : base){
        g.motoDays++;
        if (kind) g[kind]++;
        if (!kind || kind === 'rentedDays') g.availableDays++;
      }
    }
  }
  return out;
}
/** Vše pro analýzy za posledních `months` měsíců: řádky tržby, rozpad, vytížení a moto-dny poboček. */ export async function loadMetrics(sb, months, motorcycles) {
  const since = new Date();
  since.setMonth(since.getMonth() - months);
  const today = dayNum(new Date()), fromDay = dayNum(since), from = pragueDay(since);
  const [rows, bookings, moves, closures, services] = await Promise.all([
    loadRevenue(sb),
    fetchAllRows(()=>sb.from('bookings').select('id, user_id, moto_id, trailer_moto_id, branch_id, booking_kind, start_date, end_date, total_price, status, payment_status, is_test').not('is_test', 'is', true).order('id')),
    loadMotoMoves(sb),
    fetchAllRows(()=>sb.from('branch_closures').select('branch_id, closed_from, closed_to').order('id')).catch(()=>[]),
    fetchAllRows(()=>sb.from('maintenance_log').select('id, moto_id, service_date, completed_date, status').in('status', [
        'in_service',
        'completed'
      ]).order('id')).catch(()=>[])
  ]);
  const tl = buildFleetTimeline({
    motorcycles,
    bookings: bookings.filter((b)=>b.status !== 'cancelled'),
    moves,
    fromDay,
    toDay: today,
    today
  });
  const period = inPeriod(rows, from);
  return {
    days: today - fromDay + 1,
    from,
    allRows: rows,
    rows: period,
    bookings,
    split: splitRevenue(period, bookings, motorcycles),
    util: utilization(tl, closures, services, today),
    byBranch: summarizeByBranch(tl)
  };
}
