"""Build protocols.json from Nimrod's agronomic protocol DOCX files (via pandoc html)."""
import re, json, subprocess, sys
SRC = {
 'תירס': ('/downloads/file-7dda1e2b.docx', 'תירס לתחמיץ'),
 'כרם': ('/downloads/file-6506f7ab.docx', 'כרם יין'),
 'חיטה': ('/downloads/file-ca125239.docx', 'חיטה'),
 'כותנה': ('/downloads/file-829006b1.docx', 'כותנה'),
 'אגוזי אדמה': ('/downloads/file-3a8c3bd7.docx', 'אגוזי אדמה (בוטנים)'),
}
def clean(h):
    h = re.sub(r'<span[^>]*>|</span>', '', h)
    h = re.sub(r'\s(id|dir|class|style|width|data-[a-z-]+)="[^"]*"', '', h)
    h = re.sub(r'<colgroup>.*?</colgroup>', '', h, flags=re.S)
    h = re.sub(r'<(/?)(script|iframe|object|embed)[^>]*>', '', h)
    return h.strip()
def text(h): return re.sub(r'<[^>]+>', '', h).strip()
out = {}
for key, (path, label) in SRC.items():
    html = subprocess.run(['pandoc', path, '-t', 'html'], capture_output=True, text=True).stdout
    parts = re.split(r'(<h[12][^>]*>.*?</h[12]>)', html, flags=re.S)
    secs = []; cur = {'h': 'כללי', 'html': parts[0]}
    for i in range(1, len(parts), 2):
        secs.append(cur)
        cur = {'h': text(clean(parts[i])), 'html': parts[i + 1]}
    secs.append(cur)
    res = []
    for s in secs:
        body = clean(s['html'])
        if not text(body): continue
        if s['h'].startswith('מסמך הנחיות') or s['h'].startswith('מדריך עבודה'):
            res.append({'h': 'מבוא', 'html': body}); continue
        res.append({'h': s['h'], 'html': body})
    out[key] = {'label': label, 'sections': res}
json.dump({'updated': '2026-12-01', 'source': 'פרוטוקולים אגרונומיים שנכתבו עבור גד"ש נטופה (נמרוד, בסיוע Gemini; מבוסס שה"מ)', 'crops': out}, open('protocols.json', 'w'), ensure_ascii=False, separators=(',', ':'))
for k, v in out.items(): print(k, len(v['sections']), [s['h'][:25] for s in v['sections']])
