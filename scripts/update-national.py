#!/usr/bin/env python3
"""
The national figures on the Cost of Ownership page (the report's last page and
/market/report#cost), always from the latest published data:

  - 30-year fixed mortgage rate: Freddie Mac Primary Mortgage Market Survey,
    weekly (https://www.freddiemac.com/pmms, PMMS_history.csv)
  - Treasury yields: U.S. Treasury Daily Par Yield Curve Rates, daily closes
    (home.treasury.gov), current and prior year

Writes reports/market/national.json: the latest reading of each, the last
reading of every month, and the curve on the latest day. build.sh runs this
first on every rebuild; if a source can't be reached the last file stands and
the build says so.

    python3 scripts/update-national.py
"""
import csv, datetime, io, json, os, sys, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "reports", "market", "national.json")
PMMS = "https://www.freddiemac.com/pmms/docs/PMMS_history.csv"
TSY = ("https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/"
       "{y}/all?type=daily_treasury_yield_curve&field_tdr_date_value={y}&page&_format=csv")
TENORS = {"3 mo": "3 Mo", "2 yr": "2 Yr", "10 yr": "10 Yr", "30 yr": "30 Yr"}


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (market-report build)"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read().decode("utf-8-sig")


def month_ends(series):
    """The last reading of each month: {"2026-11": (date, value)}."""
    out = {}
    for d, v in sorted(series):
        out[d.strftime("%Y-%m")] = (d, v)
    return out


def main():
    today = datetime.date.today()
    # Freddie Mac PMMS, 30-year fixed.
    pm = []
    for r in csv.DictReader(io.StringIO(get(PMMS))):
        try:
            pm.append((datetime.datetime.strptime(r["date"], "%m/%d/%Y").date(), float(r["pmms30"])))
        except (ValueError, KeyError):
            continue
    pm = [x for x in pm if x[0].year >= today.year - 2]
    if not pm:
        raise SystemExit("no PMMS readings")
    # Treasury daily par yield curve.
    ty = {}
    for y in (today.year - 1, today.year):
        for r in csv.DictReader(io.StringIO(get(TSY.format(y=y)))):
            try:
                d = datetime.datetime.strptime(r["Date"], "%m/%d/%Y").date()
                ty[d] = {k: float(r[c]) for k, c in TENORS.items() if r.get(c)}
            except ValueError:
                continue
    if not ty:
        raise SystemExit("no Treasury readings")
    tlast = max(ty)
    mlast = max(pm)
    data = {
        "_about": "Written by scripts/update-national.py from Freddie Mac PMMS (30-yr fixed, weekly) and the U.S. Treasury daily par yield curve. Do not edit by hand.",
        "fetched": today.isoformat(),
        "mortgage": {
            "source": "Freddie Mac Primary Mortgage Market Survey, 30-year fixed",
            "latest": {"date": mlast[0].isoformat(), "rate": mlast[1]},
            "monthEnd": [{"month": k, "date": d.isoformat(), "rate": v} for k, (d, v) in month_ends(pm).items()],
        },
        "treasury": {
            "source": "U.S. Treasury Daily Par Yield Curve Rates",
            "latest": {"date": tlast.isoformat(), **ty[tlast]},
            "monthEnd": [{"month": k, "date": d.isoformat(), **v}
                         for k, (d, v) in month_ends([(d, ty[d]) for d in ty]).items()],
        },
    }
    with open(OUT, "w") as f:
        json.dump(data, f, indent=1)
        f.write("\n")
    print(f"national figures: 30-yr mortgage {mlast[1]:.2f}% (Freddie Mac, {mlast[0]:%b %-d, %Y}); "
          f"10-yr Treasury {ty[tlast]['10 yr']:.2f}% ({tlast:%b %-d, %Y}) → reports/market/national.json")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:  # keep the last published figures rather than stop the build
        if os.path.exists(OUT):
            print(f"  ! national figures not updated ({e}); the last file stands: "
                  f"{json.load(open(OUT)).get('fetched')}", file=sys.stderr)
        else:
            raise
