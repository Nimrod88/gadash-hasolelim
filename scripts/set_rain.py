#!/usr/bin/env python3
"""עדכון גשם נמדד (תחנת שכן). שימוש: python3 scripts/set_rain.py YYYY-MM-DD MM TOTAL
 DATE = יום המדידה, MM = מ"מ באותו יום, TOTAL = מצטבר עונתי נכון לאותו יום."""
import json, sys, pathlib
f = pathlib.Path(__file__).resolve().parent.parent / 'rain-measured.json'
d, mm, tot = sys.argv[1], float(sys.argv[2]), float(sys.argv[3])
j = json.loads(f.read_text(encoding='utf8'))
j['days'] = sorted([x for x in j['days'] if x['date'] != d] + [{'date': d, 'mm': mm}], key=lambda x: x['date'])
if d >= j['season']['asOf']:
    j['season'] = {'asOf': d, 'totalMm': tot}
f.write_text(json.dumps(j, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
print('ok', j['season'], j['days'][-3:])
