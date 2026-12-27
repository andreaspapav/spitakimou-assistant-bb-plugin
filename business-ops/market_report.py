"""Monthly asking-price and rent report from the owner's read-only listing exports.

Input: business-ops/market-data/<YYYY-MM>.csv (live listings) and, optionally,
<YYYY-MM>-sold-rented.csv. Output: <YYYY-MM>-results.json and <YYYY-MM>-tables.md
next to them. Uses the CSVs only; no database, network or model. Every figure
carries its listing count and is withheld below MIN_LISTINGS. These are asking
prices on Spitakimou, never sale or transaction prices.
See bb-plugin-spitakimou-assistant/MARKET-REPORT.md.
"""
import argparse
from collections import Counter, defaultdict
import csv
from datetime import datetime, timedelta
import hashlib
from html import escape
import json
from pathlib import Path
import re
from statistics import median

DATA_DIR = Path(__file__).resolve().parent / "market-data"
MIN_LISTINGS = 10
CYPRUS_CITIES = ("nicosia", "limassol", "larnaca", "paphos", "famagusta")
# Types published on their own. "other" mixes homes and commercial property, and
# businesses, storage and residential buildings are too few or too varied.
PUBLISHED_TYPES = ("flats", "houses", "land", "offices", "shops")
# Land keeps its size in plot_size_m2 (exported from January 2027). Without it, land
# medians mix small plots with large fields, so land is not published at all.
LAND = "land"
# Obvious data errors. Price rules remove the listing; size rules only remove
# it from price-per-m² figures, because the asking price itself is still valid.
MIN_SALE_PRICE = 5_000
MIN_RENT = 100
MAX_RENT = 100_000
MIN_SIZE_M2 = 10
MAX_SIZE_M2 = 10_000
RANK_SIZE = 10
# An area figure dominated by one agency describes that agency's stock, not the area.
AREA_MAX_AGENCY_SHARE = 0.75


def load(path):
    with open(path, newline="", encoding="utf-8") as handle:
        return list(csv.DictReader(handle))


def number(value):
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def clean(rows):
    """Returns (kept rows, excluded counts by reason). Rules are applied in order; each row counts once."""
    excluded = Counter()
    kept = []
    for row in rows:
        price = number(row["price_eur"])
        city = (row["city"] or "").strip().lower()
        if city not in CYPRUS_CITIES:
            excluded["location outside Cyprus or not provided"] += 1
        elif price is None or price <= 0:
            excluded["no price or price of zero"] += 1
        elif row["sale_type"] == "sale" and price < MIN_SALE_PRICE:
            excluded[f"sale price below €{MIN_SALE_PRICE:,}"] += 1
        elif row["sale_type"] == "rent" and not MIN_RENT <= price <= MAX_RENT:
            excluded[f"monthly rent below €{MIN_RENT} or above €{MAX_RENT:,}"] += 1
        else:
            area = (row["area"] or "").strip().lower()
            size = number(row.get("plot_size_m2")) if row["property_type"] == LAND else number(row["size_m2"])
            kept.append({**row, "city": city, "area": "" if area in ("", "null") else area, "price": price, "size": size})
    # The same property advertised by two agencies counts once. Identical rows from one
    # agency are kept: they are usually separate units in one development.
    seen = {}
    unique = []
    for row in kept:
        key = (row["sale_type"], row["property_type"], row["city"], row["area"], row["price"], row["size"], row["bedrooms"])
        agency = seen.setdefault(key, row["agency_key"])
        if agency != row["agency_key"]:
            excluded["same property listed by another agency"] += 1
            continue
        unique.append(row)
    return unique, excluded


def per_m2(row):
    if row["size"] is None:
        return None
    if row["property_type"] != LAND and not MIN_SIZE_M2 <= row["size"] <= MAX_SIZE_M2:
        return None
    return row["price"] / row["size"]


def summary(rows):
    """Median price and median price per m² (the median of each listing's own €/m²), each with its count."""
    prices = [row["price"] for row in rows]
    rates = [rate for rate in map(per_m2, rows) if rate is not None]
    agencies = Counter(row["agency_key"] for row in rows)
    land_without_size = bool(rows) and rows[0]["property_type"] == LAND and len(rates) < MIN_LISTINGS
    return {
        "listings": len(prices),
        "median_price": round(median(prices)) if len(prices) >= MIN_LISTINGS and not land_without_size else None,
        "listings_with_size": len(rates),
        "median_price_per_m2": round(median(rates), 1) if len(rates) >= MIN_LISTINGS else None,
        # Agency spread behind the figure: disclosed in the methodology, never published per agency.
        "agencies": len(agencies),
        "largest_agency_share": round(max(agencies.values()) / len(prices), 3) if prices else None,
    }


def group(rows, *keys):
    groups = defaultdict(list)
    for row in rows:
        groups[tuple(row[key] for key in keys)].append(row)
    return groups


def area_ranking(rows):
    """Flats to rent by area, ranked by median monthly rent. An area qualifies with at least MIN_LISTINGS
    listings from two or more agencies, none supplying more than AREA_MAX_AGENCY_SHARE. Fewer than RANK_SIZE
    qualifying areas: the ranking is held; fewer than twice RANK_SIZE: one list instead of two overlapping ones."""
    flats = [row for row in rows if row["sale_type"] == "rent" and row["property_type"] == "flats" and row["area"]]
    ranked = []
    for (city, area), members in group(flats, "city", "area").items():
        stats = summary(members)
        if stats["median_price"] is None:
            continue
        stats.update(city=city, area=area, median_bedrooms=median(int(row["bedrooms"]) for row in members),
                     median_size_m2=round(median(row["size"] for row in members if row["size"])))
        stats["qualifies"] = stats["agencies"] >= 2 and stats["largest_agency_share"] <= AREA_MAX_AGENCY_SHARE
        ranked.append(stats)
    ranked.sort(key=lambda item: (-item["median_price"], item["city"], item["area"]))
    qualifying = [item for item in ranked if item["qualifies"]]
    result = {"areas_with_enough_listings": len(ranked), "areas_qualifying": len(qualifying), "candidates": ranked}
    if len(qualifying) < RANK_SIZE:
        return {"mode": "held", **result}
    if len(qualifying) < 2 * RANK_SIZE:
        return {"mode": "single_ranking", **result, "ranking": qualifying}
    return {"mode": "top_and_bottom", **result, "most_expensive": qualifying[:RANK_SIZE], "least_expensive": qualifying[-RANK_SIZE:][::-1]}


def sold_rented(rows, month_end, months=12):
    """Listings the feeds marked sold or let in the trailing window: counts and days on Spitakimou before it.
    created_at is when a listing reached Spitakimou (bulk feed imports included), not when it was first
    marketed, so days listed are a floor. Listing age of live stock is not reported for the same reason."""
    start = (month_end - timedelta(days=round(months * 30.44))).isoformat()
    window = [row for row in rows if start <= row["outcome_at"][:10] <= month_end.isoformat()
              and (row["city"] or "").lower() in CYPRUS_CITIES]
    result = {"window_start": start, "window_end": month_end.isoformat(), "by_month": dict(sorted(Counter(row["outcome_at"][:7] for row in window).items())), "groups": []}
    for (sale_type, kind), members in sorted(group(window, "sale_type", "property_type").items()):
        if kind not in PUBLISHED_TYPES:
            continue
        days = [int(row["days_listed"]) for row in members if row["days_listed"] not in ("", None)]
        result["groups"].append({"sale_type": sale_type, "property_type": kind, "listings": len(members),
                                 "median_days_listed": round(median(days)) if len(days) >= MIN_LISTINGS else None,
                                 "median_last_asking_price": round(median(float(row["asking_price_eur"]) for row in members)) if len(members) >= MIN_LISTINGS else None})
    return result


def analyse(live_rows, sold_rows=None):
    exported_at = datetime.fromisoformat(live_rows[0]["exported_at"].replace("Z", "+00:00"))
    rows, excluded = clean(live_rows)
    by_type = {f"{sale}/{kind}": summary(members) for (sale, kind), members in sorted(group(rows, "sale_type", "property_type").items()) if kind in PUBLISHED_TYPES}
    by_city_type = {f"{sale}/{city}/{kind}": summary(members) for (sale, city, kind), members in sorted(group(rows, "sale_type", "city", "property_type").items()) if kind in PUBLISHED_TYPES}
    agencies = Counter(row["agency_key"] for row in live_rows)
    result = {
        "exported_at": exported_at.isoformat(),
        "min_listings": MIN_LISTINGS,
        "rows_exported": len(live_rows),
        "rows_excluded": dict(excluded),
        "rows_analysed": len(rows),
        "analysed_by_sale_type": dict(Counter(row["sale_type"] for row in rows)),
        "analysed_by_type": dict(Counter(row["property_type"] for row in rows).most_common()),
        "agencies": len(agencies),
        "largest_agency_share": round(max(agencies.values()) / len(live_rows), 3),
        "by_type": by_type,
        "by_city_type": by_city_type,
        "rent_flat_areas": area_ranking(rows),
    }
    if sold_rows is not None:
        result["sold_rented"] = sold_rented(sold_rows, exported_at.date())
    return result


def money(value):
    return "—" if value is None else f"€{value:,.0f}"


def tables(result):
    """Markdown tables for review; withheld figures show as a dash."""
    lines = [f"Exported {result['exported_at']}; {result['rows_exported']:,} live listings, {result['rows_analysed']:,} analysed.", "", "Excluded:"]
    lines += [f"- {reason}: {count:,}" for reason, count in result["rows_excluded"].items()]
    for sale in ("sale", "rent"):
        lines += ["", f"## {sale}: by city and type", "", "| City | Type | Listings | Median | With size | Median €/m² |", "|---|---|---:|---:|---:|---:|"]
        for key, stats in result["by_city_type"].items():
            kind, city, prop = key.split("/")
            if kind == sale:
                lines.append(f"| {city} | {prop} | {stats['listings']:,} | {money(stats['median_price'])} | {stats['listings_with_size']:,} | {money(stats['median_price_per_m2'])} |")
    ranking = result["rent_flat_areas"]
    lines += ["", f"## Flats to rent by area: {ranking['mode']} ({ranking['areas_qualifying']} of {ranking['areas_with_enough_listings']} areas qualify)", "", "| Area | City | Listings | Median rent | Median €/m² | Median size | Agencies | Largest agency share | Qualifies |", "|---|---|---:|---:|---:|---:|---:|---:|---|"]
    for item in ranking["candidates"]:
        lines.append(f"| {item['area']} | {item['city']} | {item['listings']} | {money(item['median_price'])} | {money(item['median_price_per_m2'])} | {item['median_size_m2']} m² | {item['agencies']} | {item['largest_agency_share']:.0%} | {'yes' if item['qualifies'] else 'no'} |")
    return "\n".join(lines) + "\n"


DISTRICTS = {"nicosia": ("Nicosia", "Λευκωσία"), "limassol": ("Limassol", "Λεμεσός"), "larnaca": ("Larnaca", "Λάρνακα"),
             "paphos": ("Paphos", "Πάφος"), "famagusta": ("Famagusta", "Αμμόχωστος")}
TYPES = {"flats": ("Flats", "Διαμερίσματα"), "houses": ("Houses", "Κατοικίες"), "offices": ("Offices", "Γραφεία"), "shops": ("Shops", "Καταστήματα")}
LABELS = {
    "district": ("District", "Επαρχία"), "type": ("Type", "Τύπος"), "listings": ("Listings", "Αγγελίες"),
    "price": ("Median asking price", "Διάμεση ζητούμενη τιμή"), "rent": ("Median asking rent", "Διάμεσο ζητούμενο ενοίκιο"),
    "per_m2": ("Per m²", "Ανά τ.μ."), "agencies": ("Agencies", "Μεσίτες"),
    "reason": ("Reason", "Αιτία"), "removed": ("Removed", "Αφαιρέθηκαν"),
}
REASONS = {
    "location outside Cyprus or not provided": "Τοποθεσία εκτός Κύπρου ή χωρίς τοποθεσία",
    "no price or price of zero": "Χωρίς τιμή ή με τιμή μηδέν",
    f"sale price below €{MIN_SALE_PRICE:,}": f"Τιμή πώλησης κάτω από €{MIN_SALE_PRICE:,}",
    f"monthly rent below €{MIN_RENT} or above €{MAX_RENT:,}": f"Μηνιαίο ενοίκιο κάτω από €{MIN_RENT} ή πάνω από €{MAX_RENT:,}",
    "same property listed by another agency": "Ίδιο ακίνητο από δεύτερο μεσιτικό γραφείο",
}
# Prices use English formatting in both languages: €1,250, never 1.250 €.
WRONG_PRICE_FORMAT = re.compile(r"\d\.\d{3}(?!\d)|\d\s*€")


def html_table(head, rows, numeric_from=1):
    cells = lambda tag, values: "".join(f"<{tag}{' style=\"text-align:right\"' if index >= numeric_from else ''}>{value}</{tag}>" for index, value in enumerate(values))
    body = "".join(f"<tr>{cells('td', row)}</tr>" for row in rows)
    # Scrolls sideways instead of overflowing the page on a narrow phone.
    return f"<div style=\"overflow-x:auto\"><table><thead><tr>{cells('th', head)}</tr></thead><tbody>{body}</tbody></table></div>"


def html_tables(result, lang):
    """Every article table, built from the results so no figure is retyped. Withheld figures show a dash."""
    pick = 0 if lang == "en" else 1
    label = lambda key: LABELS[key][pick]
    per_m2 = lambda value: money(value)

    def by_district(sale_type, kind, with_agencies=False):
        head = [label("district"), label("listings"), label("price" if sale_type == "sale" else "rent"), label("per_m2")] + ([label("agencies")] if with_agencies else [])
        rows = []
        for city, names in DISTRICTS.items():
            stats = result["by_city_type"].get(f"{sale_type}/{city}/{kind}")
            if not stats:
                continue
            rows.append([names[pick], f"{stats['listings']:,}", money(stats["median_price"]), per_m2(stats["median_price_per_m2"])] + ([str(stats["agencies"])] if with_agencies else []))
        return html_table(head, rows)

    def by_type(sale_type, kinds):
        rows = []
        for kind in kinds:
            stats = result["by_type"][f"{sale_type}/{kind}"]
            rows.append([TYPES[kind][pick], f"{stats['listings']:,}", money(stats["median_price"]), per_m2(stats["median_price_per_m2"])])
        return html_table([label("type"), label("listings"), label("price"), label("per_m2")], rows)

    excluded = [[escape(reason[0].upper() + reason[1:]) if pick == 0 else escape(REASONS[reason]), f"{count:,}"] for reason, count in result["rows_excluded"].items()]
    return {
        "sale-types": by_type("sale", ("flats", "houses", "offices", "shops")),
        "sale-flats": by_district("sale", "flats"),
        "sale-houses": by_district("sale", "houses"),
        "rent-flats": by_district("rent", "flats", with_agencies=True),
        "rent-houses": by_district("rent", "houses", with_agencies=True),
        "excluded": html_table([label("reason"), label("removed")], excluded),
    }


def fill(template, tables_html):
    def replace(match):
        if match.group(1) not in tables_html:
            raise SystemExit(f"Unknown table marker: {match.group(0)}")
        return tables_html[match.group(1)]
    return re.sub(r"\{\{table:([a-z-]+)\}\}", replace, template)


def sql_text(value):
    """A dollar-quoted literal with a tag that cannot occur in the value."""
    tag = "md"
    while f"${tag}$" in value:
        tag += "x"
    return f"${tag}${value}${tag}$"


def sql_array(values):
    return "ARRAY[" + ", ".join(sql_text(value) for value in values) + "]::text[]"


def article_sql(month, result):
    """Builds <month>-insert.sql from <month>-article.json and the two HTML bodies. Needs no database."""
    meta = json.loads((DATA_DIR / f"{month}-article.json").read_text(encoding="utf-8"))
    bodies = {lang: fill((DATA_DIR / f"{month}-article.{lang}.html").read_text(encoding="utf-8"), html_tables(result, lang)) for lang in ("en", "el")}
    texts = [meta["title"], meta["titleGR"], meta["summary"], meta["summaryGR"], *meta["points"], *meta["pointsGR"], *bodies.values()]
    for text in texts:
        found = WRONG_PRICE_FORMAT.search(re.sub(r"<[^>]+>", "|", text))
        if found:
            raise SystemExit(f"Price not in English format near: {text[max(0, found.start() - 30):found.end() + 30]!r}")
    # Stable per slug, so rebuilding the script after an edit keeps the same ID.
    article_id = "c" + hashlib.sha1(meta["slug"].encode()).hexdigest()[:24]
    columns = '"id", "title", "slug", "category", "images", "placeholders", "summary", "content", "points", "duration", "titleGR", "summaryGR", "contentGR", "pointsGR", "createdAt", "updatedAt"'
    values = [sql_text(article_id), sql_text(meta["title"]), sql_text(meta["slug"]), sql_text(meta["category"]), "ARRAY[]::text[]", "ARRAY[]::text[]",
              sql_text(meta["summary"]), sql_text(bodies["en"]), sql_array(meta["points"]), sql_text(meta["duration"]),
              sql_text(meta["titleGR"]), sql_text(meta["summaryGR"]), sql_text(bodies["el"]), sql_array(meta["pointsGR"]), "now()", "now()"]
    path = f"/{{lang}}/discover/{meta['category']}/{meta['slug']}"
    sql = f"""-- Spitakimou property price report {month}: inserts one bilingual Discover article.
-- Generated by business-ops/market_report.py from market-data/{month}-results.json and the reviewed
-- article files. Review it, then run it yourself. It fails, changing nothing, if the slug already exists.
-- Public pages: {path.format(lang='en')} and {path.format(lang='el')}

BEGIN;

INSERT INTO "Article" ({columns})
VALUES (
    {(','+chr(10)+'    ').join(values)}
);

SELECT "id", "slug", "category", "createdAt" FROM "Article" WHERE "slug" = {sql_text(meta["slug"])};

COMMIT;
"""
    (DATA_DIR / f"{month}-insert.sql").write_text(sql, encoding="utf-8")
    for lang, body in bodies.items():
        (DATA_DIR / f"{month}-preview.{lang}.html").write_text(body, encoding="utf-8")
    return sql


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("month", help="YYYY-MM, matching market-data/<YYYY-MM>.csv")
    parser.add_argument("--article", action="store_true", help="also build <YYYY-MM>-insert.sql from the reviewed article files")
    args = parser.parse_args()
    live = load(DATA_DIR / f"{args.month}.csv")
    sold_path = DATA_DIR / f"{args.month}-sold-rented.csv"
    result = analyse(live, load(sold_path) if sold_path.exists() else None)
    (DATA_DIR / f"{args.month}-results.json").write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    (DATA_DIR / f"{args.month}-tables.md").write_text(tables(result), encoding="utf-8")
    print(f"Wrote {args.month}-results.json and {args.month}-tables.md")
    if args.article:
        article_sql(args.month, result)
        print(f"Wrote {args.month}-insert.sql and {args.month}-preview.en/el.html")


if __name__ == "__main__":
    main()
