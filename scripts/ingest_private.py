#!/usr/bin/env python3
"""קליטת חשבוניות והכנסות אמיתיות לענן המוגן (Supabase records, מפתחות exp:/inc:), לא לריפו.
שימוש: INGEST_SECRET_FILE=/path python3 scripts/ingest_private.py < קלט.json
קלט: אובייקט או מערך. כל אובייקט: {"kind":"expense"|"income", ...שדות כמו ב-EXPENSES.md / add_income.py}
הסוד נקרא מקובץ ולא מודפס."""
import json, os, re, sys, urllib.request
cfg = open(os.path.join(os.path.dirname(__file__), '..', 'sync-config.js'), encoding='utf8').read()
URL = re.search(r"url:\s*'([^']+)'", cfg).group(1).rstrip('/')
KEY = re.search(r"anonKey:\s*'([^']+)'", cfg).group(1)
SECRET = open(os.environ['INGEST_SECRET_FILE']).read().strip()
def rpc(fn, body):
    req = urllib.request.Request(URL + '/rest/v1/rpc/' + fn, data=json.dumps(body).encode(), headers={'apikey': KEY, 'Authorization': 'Bearer ' + KEY, 'Content-Type': 'application/json'})
    try:
        return json.load(urllib.request.urlopen(req, timeout=30))
    except urllib.error.HTTPError as e:
        sys.exit('שגיאה %s: %s' % (e.code, e.read().decode()[:300]))
existing = rpc('ingest_list', {'secret': SECRET}) or []
have = {r['k']: r['v'] for r in existing if not r.get('del')}
inp = json.load(sys.stdin)
if isinstance(inp, dict): inp = [inp]
rows = []
for x in inp:
    kind = x.pop('kind', None)
    if kind == 'parcel':  # נתוני חלקה: {"kind":"parcel","n":12,"name","crop","variety","sowing","germination","emergence"}, ממוזג ל-ov:<n> הקיים
        n = int(x['n']); key = 'ov:%d' % n
        cur = dict(have.get(key) or {})
        for f in ('name', 'crop', 'variety'):
            if x.get(f): cur[f] = str(x[f]).strip()
        for f in ('sowing', 'germination', 'emergence'):
            if x.get(f):
                if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', x[f]): sys.exit('תאריך בפורמט YYYY-MM-DD: ' + f)
                cur[f] = x[f]
        if x.get('crop'): cur['cropSrc'] = 'manual'
        rows.append({'k': key, 'v': cur}); have[key] = cur
        continue
    if kind not in ('expense', 'income'): sys.exit('חסר kind (expense, income או parcel)')
    for k in ('date',):
        if not x.get(k): sys.exit('חסר ' + k)
    if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', x['date']): sys.exit('תאריך בפורמט YYYY-MM-DD')
    if not x.get('parcels') and not x.get('alloc'): sys.exit('חסרות חלקות (parcels או alloc)')
    if kind == 'expense':
        if x.get('amount') in (None, ''): sys.exit('חסר amount')
        ref = x.get('invoice') or x.get('ref')
        pref = 'exp'; ident = x.get('vendor', '')
    else:
        if not x.get('tons'): sys.exit('חסר tons')
        ref = x.get('ticket'); pref = 'inc'; ident = x.get('buyer', '')
        x['tons'] = float(x['tons']); x['amount'] = float(x.get('amount') or 0)
        if x.get('alloc'):
            al = x['alloc']; st = sum(float(a.get('tons') or 0) for a in al); sa = sum(float(a.get('amount') or 0) for a in al)
            for a in al:
                a['n'] = int(a['n'])
                if not a.get('tons') and sa: a['tons'] = round(x['tons'] * float(a['amount']) / sa, 3)
                if a.get('amount') in (None, '') and st: a['amount'] = round(x['amount'] * float(a['tons']) / st, 2)
        else: x['parcels'] = [int(n) for n in x['parcels']]
    if not x.get('id'):
        base = re.sub(r'[^A-Za-z0-9]+', '', str(ref or '')) or str(abs(hash((x['date'], ident, json.dumps(x, sort_keys=True)))) % 10**8)
        x['id'] = '%s-%s-%s' % (pref, x['date'], base)
    key = pref + ':' + x['id']
    if key in have: print('כפילות, דילוג:', key); continue
    if ref:
        dup = [k for k, v in have.items() if k.startswith(pref + ':') and (v.get('invoice') or v.get('ticket') or v.get('ref')) == ref and (v.get('vendor') or v.get('buyer') or '') == ident]
        if dup: print('כפילות לפי מספר מסמך, דילוג:', ref); continue
    rows.append({'k': key, 'v': x})
if rows:
    n = rpc('ingest_records', {'secret': SECRET, 'rows': rows})
    print('נקלטו', n, [r['k'] for r in rows])
else: print('לא נקלט דבר')
