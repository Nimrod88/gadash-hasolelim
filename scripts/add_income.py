#!/usr/bin/env python3
"""מוסיף תעודת שקילה/מכירה ל-incomes.json. קלט: JSON אחד (או מערך) ב-stdin.
שדות: date (YYYY-MM-DD), buyer, crop, tons, amount (₪ לפני מע"מ), ticket (מס' תעודה), note,
parcels:[n..] (פיצול לפי דונם) או alloc:[{n, tons?, amount?}] (פיצול מפורש; החסר מחושב יחסית לפי הטונות/הסכום).
כפילות: אותו ticket+buyer או אותו id מדלגת."""
import json, sys, re
if '--demo' not in sys.argv:
    sys.exit('אסור: incomes.json בריפו ציבורי (מוגש באתר ללא התחברות). נתוני אמת לא נכנסים לכאן. השתמש ב---demo לנתוני דמה בלבד, או במסלול הפרטי (ראו EXPENSES.md).')
P = 'incomes.json'
d = json.load(open(P, encoding='utf8'))
known = {p for p in range(1, 400)}
inp = json.load(sys.stdin)
if isinstance(inp, dict): inp = [inp]
out = []
for x in inp:
    for k in ('date', 'tons'):
        if not x.get(k): sys.exit(f'חסר {k}')
    if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', x['date']): sys.exit('תאריך בפורמט YYYY-MM-DD')
    if not x.get('parcels') and not x.get('alloc'): sys.exit('חסרות חלקות (parcels או alloc)')
    tons = float(x['tons']); amt = float(x['amount']) if x.get('amount') not in (None, '') else None
    if x.get('alloc'):
        al = x['alloc']
        for a in al:
            a['n'] = int(a['n'])
        st = sum(float(a.get('tons') or 0) for a in al)
        sa = sum(float(a.get('amount') or 0) for a in al)
        for a in al:
            if not a.get('tons') and sa and amt is not None: a['tons'] = round(tons * float(a['amount']) / sa, 3)
            if a.get('amount') in (None, '') and st and amt is not None: a['amount'] = round(amt * float(a['tons']) / st, 2)
        if amt is not None and abs(sum(float(a.get('amount') or 0) for a in al) - amt) > 1: print('אזהרה: סכום החלוקה שונה מהסכום הכולל')
        if abs(sum(float(a.get('tons') or 0) for a in al) - tons) > 0.05: print('אזהרה: טונות החלוקה שונות מהסכום הכולל')
    else:
        x['parcels'] = [int(n) for n in x['parcels']]
    x['tons'] = tons
    if amt is not None: x['amount'] = amt
    else: x['amount'] = 0; print('אזהרה: אין סכום, נרשמו טונות בלבד')
    dup = [i for i in d['incomes'] if (x.get('ticket') and i.get('ticket') == x['ticket'] and i.get('buyer') == x.get('buyer')) or i['id'] == x.get('id')]
    if dup: print('כפילות, דילוג:', x.get('ticket') or x.get('id')); continue
    x.setdefault('id', 'inc-%s-%s' % (x['date'], x.get('ticket') or len(d['incomes']) + len(out) + 1))
    out.append(x)
d['incomes'] += out
d['incomes'].sort(key=lambda i: i['date'])
json.dump(d, open(P, 'w', encoding='utf8'), ensure_ascii=False, indent=1)
print('נוספו', len(out), 'סה"כ', len(d['incomes']))
