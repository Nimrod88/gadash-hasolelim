#!/usr/bin/env python3
"""Daily weather for Kibbutz HaSolelim from Open-Meteo (free, no API key). Writes weather.json."""
import json, sys, urllib.request, datetime

URL = ("https://api.open-meteo.com/v1/forecast?latitude=32.74&longitude=35.24&timezone=Asia/Jerusalem"
       "&daily=et0_fao_evapotranspiration,precipitation_sum,temperature_2m_max&hourly=precipitation&past_days=7&forecast_days=4")


def main():
    req = urllib.request.Request(URL, headers={"User-Agent": "gadash-netofa/1.0"})
    with urllib.request.urlopen(req, timeout=30) as r:
        full = json.load(r)
        d = full["daily"]
    hh = full.get("hourly", {})
    days = []
    for i, t in enumerate(d["time"]):
        days.append({"date": t, "et0": d["et0_fao_evapotranspiration"][i],
                     "rain": d["precipitation_sum"][i], "tmax": d["temperature_2m_max"][i]})
    today = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=2))).date().isoformat()
    # Israel is UTC+2 or +3; the API already uses Asia/Jerusalem, so take its own "today" = the day after the 7 past days
    ti = 7 if len(days) > 7 else len(days) - 1
    out = {
        "updated": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source": "Open-Meteo (et0_fao_evapotranspiration, precipitation_sum, temperature_2m_max)",
        "location": {"name": "קיבוץ הסוללים", "lat": 32.74, "lon": 35.24},
        "today": days[ti],
        "back": days[:ti],
        "forecast": days[ti + 1:],
        "hourly": {"time": [t for t in hh.get("time", []) if t[:10] == days[ti]["date"]],
                   "precipitation": [v for t, v in zip(hh.get("time", []), hh.get("precipitation", [])) if t[:10] == days[ti]["date"]]},
    }
    with open("weather.json", "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print("weather.json written:", out["today"], "back", len(out["back"]), "forecast", len(out["forecast"]))


if __name__ == "__main__":
    try:
        main()
    except Exception as e:  # keep the daily workflow alive; the app degrades gracefully
        print("weather fetch failed:", e, file=sys.stderr)
        sys.exit(0)
