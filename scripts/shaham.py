#!/usr/bin/env python3
"""Daily fetch of Shaham (Ministry of Agriculture Extension Service) publications
per crop via the public MCP wrapper -> shaham.json (consumed by the web app).

Every publication links directly to its gov.il page; the wrapper is only an index.
"""
import datetime
import json
import urllib.request

MCP = "https://shaham-mcp.ariw96.workers.dev/mcp"

# Crops relevant to HaSolelim field crops (current + 2027 plan).
# crop_overview resolves these Hebrew names against the publications corpus.
CROPS = ["חיטה", "שיבולת שועל", "בקיה", "תירס", "אבוקדו", "כרם", "אבטיח", "קצח", "מללי",
         "אגוזי אדמה", "כותנה", "עגבניות"]  # last three: future-season candidates Nimrod named
MAX_PER_CROP = 5

# Per-crop title filters: HaSolelim's 'כרם' key is the wine vineyard (the olive
# parcels were uprooted in 2026), so olive-specific publications are noise there.
EXCLUDE_TITLE_CONTAINS = {"כרם": ["זית"]}


def call(tool, args):
    req = urllib.request.Request(
        MCP,
        data=json.dumps(
            {"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": tool, "arguments": args}}
        ).encode(),
        headers={
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
            "User-Agent": "gadash-netufa-shaham/1.0 (https://nimrod88.github.io/gadash-hasolelim/)",
        },
    )
    with urllib.request.urlopen(req, timeout=30) as r:
        payload = json.load(r)
    return json.loads(payload["result"]["content"][0]["text"])


def pick(overview, crop):
    """Seasonal recommendations first, then pesticide lists, then latest; newest first per bucket."""
    excluded = EXCLUDE_TITLE_CONTAINS.get(crop, [])
    pubs, seen = [], set()
    buckets = [
        overview.get("seasonal_recommendations") or [],
        overview.get("pesticide_lists") or [],
        overview.get("latest_publications") or [],
    ]
    for bucket in buckets:
        for p in sorted(bucket, key=lambda x: x.get("published") or "", reverse=True):
            pid = p.get("id")
            if not pid or pid in seen or not p.get("url"):
                continue
            if any(x in (p.get("title") or "") for x in excluded):
                continue
            seen.add(pid)
            pubs.append({"title": p.get("title", ""), "published": p.get("published", ""), "url": p["url"]})
            if len(pubs) >= MAX_PER_CROP:
                return pubs
    return pubs


def main():
    try:
        prev = json.load(open("shaham.json", encoding="utf-8"))
    except Exception:
        prev = {}
    prev_crops = prev.get("crops") or {}
    out = {
        "source": 'פרסומי שה"מ - שירות ההדרכה והמקצוע, משרד החקלאות',
        "updated": datetime.date.today().isoformat(),
        "crops": {},
    }
    for crop in CROPS:
        try:
            out["crops"][crop] = pick(call("crop_overview", {"crop": crop}), crop)
        except Exception as e:
            # transient failure: keep yesterday's list for this crop
            print(f"shaham: {crop}: ERROR {e} (keeping previous)")
            out["crops"][crop] = prev_crops.get(crop, [])
        print(f"shaham: {crop}: {len(out['crops'][crop])} publications")
    with open("shaham.json", "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
        f.write("\n")


if __name__ == "__main__":
    main()
