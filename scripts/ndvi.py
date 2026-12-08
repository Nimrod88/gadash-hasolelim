#!/usr/bin/env python3
"""Daily per-parcel NDVI from Copernicus Data Space (Sentinel-2 L2A, Statistical API).

Reads parcel polygons from parcels.js (SVG paths in EPSG:3857-derived local
coordinates), queries the CDSE Statistical API for mean NDVI per parcel over
the last N days, picks the most recent day with data, writes ndvi.json and
appends to ndvi-history.json.

Env: CDSE_CLIENT_ID, CDSE_CLIENT_SECRET
Stdlib only (runs on GitHub Actions ubuntu-latest python3).
"""
import json, math, os, re, sys, time, urllib.request, urllib.error

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PARCELS_JS = os.path.join(HERE, 'parcels.js')
OUT = os.path.join(HERE, 'ndvi.json')
HIST = os.path.join(HERE, 'ndvi-history.json')
DAYS_BACK = 20
HIST_KEEP = 180
R = 6378137.0

TOKEN_URL = 'https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token'
STAT_URL = 'https://sh.dataspace.copernicus.eu/api/v1/statistics'

EVALSCRIPT = """//VERSION=3
function setup(){return{input:[{bands:["B04","B08","dataMask"]}],output:[{id:"ndvi",bands:1,sampleType:"FLOAT32"},{id:"dataMask",bands:1}]}}
function evaluatePixel(s){var n=(s.B08-s.B04)/(s.B08+s.B04);if(!isFinite(n))n=NaN;return{ndvi:[n],dataMask:[s.dataMask]}}"""

def load_parcels():
    src = open(PARCELS_JS, encoding='utf-8').read()
    ox = float(re.search(r'ORIGIN_X\s*=\s*([\d.]+)', src).group(1))
    oymax = float(re.search(r'ORIGIN_Y_MAX\s*=\s*([\d.]+)', src).group(1))
    start = src.index('const parcels=') + len('const parcels=')
    # find matching closing bracket
    depth = 0
    for i in range(start, len(src)):
        c = src[i]
        if c == '[': depth += 1
        elif c == ']':
            depth -= 1
            if depth == 0:
                arr = src[start:i+1]
                break
    parcels = json.loads(arr)
    return ox, oymax, parcels

def to_lonlat(sx, sy, ox, oymax):
    x_m = sx + ox
    y_m = oymax - sy
    lon = math.degrees(x_m / R)
    lat = math.degrees(math.atan(math.sinh(y_m / R)))
    return lon, lat

def polygon_ring(d, ox, oymax):
    pts = re.findall(r'(-?\d+\.?\d*),(-?\d+\.?\d*)', d)
    ring = [list(to_lonlat(float(x), float(y), ox, oymax)) for x, y in pts]
    if ring and ring[0] != ring[-1]:
        ring.append(ring[0])
    return ring

def http_json(req):
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.loads(r.read().decode('utf-8'))
    except urllib.error.HTTPError as e:
        body = e.read().decode('utf-8', 'replace')[:500]
        raise RuntimeError('HTTP %s %s: %s' % (e.code, req.full_url, body))

def get_token(cid, secret):
    data = urllib.parse.urlencode({
        'grant_type': 'client_credentials',
        'client_id': cid,
        'client_secret': secret,
    }).encode()
    req = urllib.request.Request(TOKEN_URL, data=data,
                                 headers={'Content-Type': 'application/x-www-form-urlencoded'})
    return http_json(req)['access_token']

def parcel_ndvi(token, ring, t_from, t_to):
    lons = [c[0] for c in ring]; lats = [c[1] for c in ring]
    clat = math.radians(sum(lats) / len(lats))
    w_m = (max(lons) - min(lons)) * 111320 * math.cos(clat)
    h_m = (max(lats) - min(lats)) * 110540
    width = max(1, min(2500, int(w_m / 10) + 2))
    height = max(1, min(2500, int(h_m / 10) + 2))
    body = {
        'input': {
            'bounds': {'geometry': {'type': 'Polygon', 'coordinates': [ring]}},
            'data': [{'type': 'sentinel-2-l2a', 'dataFilter': {
                'timeRange': {'from': t_from, 'to': t_to},
                'maxCloudCoverage': 60, 'mosaickingOrder': 'mostRecent'}}],
        },
        'aggregation': {
            'evalscript': EVALSCRIPT,
            'timeRange': {'from': t_from, 'to': t_to},
            'aggregationInterval': {'of': 'P1D'},
            'width': width, 'height': height,
        },
    }
    req = urllib.request.Request(STAT_URL, data=json.dumps(body).encode(), headers={
        'Authorization': 'Bearer ' + token,
        'Content-Type': 'application/json', 'Accept': 'application/json'})
    for attempt in range(5):
        try:
            resp = http_json(req)
            break
        except RuntimeError as e:
            if '429' in str(e) and attempt < 4:
                time.sleep(8 * (attempt + 1))
                continue
            raise
    days = []
    for item in resp.get('data', []):
        stats = (item.get('outputs', {}).get('ndvi', {}).get('bands', {})
                 .get('B0', {}).get('stats', {}))
        sc = stats.get('sampleCount') or 0
        mean = stats.get('mean')
        if sc > 0 and mean is not None and not math.isnan(mean):
            days.append({'d': item['interval']['from'][:10], 'v': round(mean, 3), 'n': sc})
    return days

def main():
    cid = os.environ.get('CDSE_CLIENT_ID', '').strip()
    secret = os.environ.get('CDSE_CLIENT_SECRET', '').strip()
    if not cid or not secret:
        print('Missing CDSE_CLIENT_ID / CDSE_CLIENT_SECRET', file=sys.stderr)
        sys.exit(1)
    ox, oymax, parcels = load_parcels()
    token = get_token(cid, secret)
    t_to = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
    t_from = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(time.time() - DAYS_BACK * 86400))

    try:
        hist = json.load(open(HIST, encoding='utf-8'))
    except Exception:
        hist = {}

    out = {'updated': t_to, 'source': 'Copernicus Sentinel-2 L2A (10m)', 'parcels': {}}
    ok = 0
    for p in parcels:
        n = str(p['n'])
        ring = polygon_ring(p['d'], ox, oymax)
        try:
            days = parcel_ndvi(token, ring, t_from, t_to)
        except Exception as e:
            print('parcel %s failed: %s' % (n, e), file=sys.stderr)
            days = []
        if days:
            latest = days[-1]
            out['parcels'][n] = {'ndvi': latest['v'], 'date': latest['d'], 'samples': latest['n']}
            h = hist.setdefault(n, [])
            if not h or h[-1]['d'] != latest['d']:
                h.append({'d': latest['d'], 'v': latest['v']})
                del h[:-HIST_KEEP]
            ok += 1
        else:
            # אין תצלום נקי בחלון: משאירים את המדידה הנקייה האחרונה מההיסטוריה (עם התאריך האמיתי שלה)
            h = hist.get(n) or []
            if h and h[-1].get('v') is not None:
                out['parcels'][n] = {'ndvi': h[-1]['v'], 'date': h[-1]['d'], 'samples': 0, 'stale': True}
            else:
                out['parcels'][n] = {'ndvi': None, 'date': None, 'samples': 0}
        time.sleep(2.0)

    json.dump(out, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    json.dump(hist, open(HIST, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('NDVI updated: %d/%d parcels, window %s..%s' % (ok, len(parcels), t_from[:10], t_to[:10]))

if __name__ == '__main__':
    main()
