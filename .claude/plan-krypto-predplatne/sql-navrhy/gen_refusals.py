#!/usr/bin/env python3
"""Seznam odmítnutí předplatného — generuje se z těl funkcí v databázi (pg_proc), ne ručně.
Použití: python3 gen_refusals.py "<psql připojení>" > ../odmitnuti_kody.json
Výstup: JSON { generated_from, functions: {jméno: {audience, granted_to, called_by}}, refusals: [...] }.
Jedno odmítnutí = {function, kind, key, code, fields, dynamic, audience}:
  kind     return     … funkce vrátí jsonb s klíčem error / code (success=false, ok=false)
           exception  … RAISE EXCEPTION (klient dostane chybu PostgREST s message = code)
           reject     … volání _sub_reject(…, error, code) (platba vrácena; error + code + refund_id)
  fields   ostatní klíče vráceného objektu (fakta pro srozumitelnou větu); '+…' = objekt se dál skládá (||)
  audience customer / staff / server — kdo funkci (nebo funkci, která ji volá) smí spustit
"""
import json, re, subprocess, sys

conn = sys.argv[1].split() if len(sys.argv) > 1 else '-h /tmp -p 54329 -U postgres -d mg'.split()
SQL = r"""
select json_agg(json_build_object('name', p.proname, 'src', p.prosrc, 'trigger', p.prorettype = 'trigger'::regtype,
  'anon', has_function_privilege('anon', p.oid, 'execute'), 'auth', has_function_privilege('authenticated', p.oid, 'execute'),
  'service', has_function_privilege('service_role', p.oid, 'execute')))
from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prokind = 'f'
"""
rows = json.loads(subprocess.run(['psql', *conn, '-X', '-q', '-At', '-c', SQL], capture_output=True, text=True, check=True).stdout)
allf = {}
for r in rows:  # přetížení: spojit
    f = allf.setdefault(r['name'], {'src': '', 'trigger': False, 'anon': False, 'auth': False, 'service': False})
    f['src'] += '\n' + r['src']
    for k in ('trigger', 'anon', 'auth', 'service'): f[k] = f[k] or r[k]

def strip_comments(s):
    return re.sub(r'--[^\n]*', '', s)

SUBNAME = re.compile(r'subscri|^_sub_')
SUBREF = re.compile(r"subscription_id|\b_sub_[a-z_]+\(|_subscription_check|'sub_[a-z_]+'")
scope = {n: f for n, f in allf.items() if SUBNAME.search(n) or SUBREF.search(strip_comments(f['src']))}

# kdo koho volá (jen uvnitř veřejného schématu)
calls = {n: set() for n in allf}
names = sorted(allf, key=len, reverse=True)
for n, f in allf.items():
    body = strip_comments(f['src'])
    for m in set(re.findall(r'\b([a-z_][a-z0-9_]*)\s*\(', body)):
        if m in allf and m != n: calls[n].add(m)
callers = {n: set() for n in allf}
for a, bs in calls.items():
    for b in bs: callers[b].add(a)
# triggery: funkce triggeru „volá“ kdokoli, kdo zapisuje do tabulky → zákazník i obsluha
def audience(n, seen=None):
    seen = seen or set()
    if n in seen: return set()
    seen.add(n); f = allf[n]; out = set()
    if f['trigger']: out |= {'customer', 'staff', 'server'}
    if f['auth'] or f['anon']:
        out.add('staff' if n.startswith('admin_') else 'customer')
        if not n.startswith('admin_') and not n.startswith('_'): out.add('staff')   # obsluha volá zákaznické RPC z Velínu
    if f['service']: out.add('server')
    for c in callers[n]: out |= audience(c, seen)
    return out

def balanced(s, i):
    """s[i] == '(' → index za odpovídající ')' (respektuje řetězce)."""
    d = 0; j = i; n = len(s)
    while j < n:
        c = s[j]
        if c == "'":
            j += 1
            while j < n:
                if s[j] == "'":
                    if j + 1 < n and s[j + 1] == "'": j += 2; continue
                    break
                j += 1
        elif c == '(': d += 1
        elif c == ')':
            d -= 1
            if d == 0: return j + 1
        j += 1
    return n

def top_args(inner):
    out = []; d = 0; cur = ''; j = 0; n = len(inner)
    while j < n:
        c = inner[j]
        if c == "'":
            k = j + 1
            while k < n:
                if inner[k] == "'":
                    if k + 1 < n and inner[k + 1] == "'": k += 2; continue
                    break
                k += 1
            cur += inner[j:k + 1]; j = k + 1; continue
        if c in '([': d += 1
        elif c in ')]': d -= 1
        if c == ',' and d == 0: out.append(cur.strip()); cur = ''
        else: cur += c
        j += 1
    if cur.strip(): out.append(cur.strip())
    return out

LIT = re.compile(r"^'((?:[^']|'')*)'(?:::text)?$")
def lit(a):
    m = LIT.match(a.strip()); return m.group(1).replace("''", "'") if m else None

refusals = []
def add(fn, kind, key, code, fields, dynamic=False):
    refusals.append({'function': fn, 'kind': kind, 'key': key, 'code': code, 'fields': sorted(set(fields)), 'dynamic': dynamic,
                     'audience': sorted(audience(fn))})

for fn in sorted(scope):
    body = strip_comments(scope[fn]['src'])
    for m in re.finditer(r'jsonb_build_object\s*\(', body):
        end = balanced(body, m.end() - 1); args = top_args(body[m.end():end - 1])
        keys = [lit(a) for a in args[0::2]]; vals = args[1::2]
        kv = {k: v for k, v in zip(keys, vals) if k}
        tail = body[end:end + 12].lstrip().startswith('||')
        fails = (kv.get('success', '').strip().lower() == 'false' or kv.get('ok', '').strip().lower() == 'false'
                 or (kv.get('allowed', '').strip().lower() == 'false'))
        for key in ('error', 'code', 'reason'):
            if key not in kv: continue
            if key != 'error' and not fails and 'error' not in kv: continue
            if key == 'reason' and ('error' in kv or 'code' in kv) and lit(kv[key]) is None: continue
            code = lit(kv[key]); fields = [k for k in kv if k not in ('success', 'ok', 'allowed', key)] + (['+…'] if tail else [])
            add(fn, 'return', key, code if code is not None else re.sub(r'\s+', ' ', kv[key])[:120], fields, code is None)
    for m in re.finditer(r"RAISE\s+EXCEPTION\s+'((?:[^']|'')*)'([^;]*);", body, re.I):
        add(fn, 'exception', 'message', m.group(1).replace("''", "'"), ['errcode ' + e for e in re.findall(r"ERRCODE\s*=\s*'([^']+)'", m.group(2))],
            '%' in m.group(1))
    for m in re.finditer(r'_sub_reject\s*\(', body):
        if fn == '_sub_reject': continue
        end = balanced(body, m.end() - 1); args = top_args(body[m.end():end - 1])
        if len(args) >= 9:
            e, c = lit(args[7]), lit(args[8])
            add(fn, 'reject', 'error', e if e is not None else args[7][:120], ['refund_id', 'code=' + (c if c is not None else args[8][:80])], e is None)

seen = set(); uniq = []
for r in refusals:
    k = json.dumps(r, sort_keys=True, ensure_ascii=False)
    if k not in seen: seen.add(k); uniq.append(r)
funcs = {n: {'audience': sorted(audience(n)), 'granted_to': [g for g in ('anon', 'authenticated', 'service_role')
             if scope[n][{'anon': 'anon', 'authenticated': 'auth', 'service_role': 'service'}[g]]],
             'trigger': scope[n]['trigger'], 'called_by': sorted(c for c in callers[n] if c in scope)} for n in sorted(scope)}
print(json.dumps({'generated_from': 'pg_proc (schéma public) — těla funkcí po všech migracích 20261215*–20261218*',
                  'counts': {'functions': len(funcs), 'refusals': len(uniq), 'codes': len({r['code'] for r in uniq if not r['dynamic']})},
                  'functions': funcs, 'refusals': uniq}, ensure_ascii=False, indent=1))
