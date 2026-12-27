"""Ranking tracker: the search list, the Search Console scoreboard and weekly alerts.

Reads Search Console through the existing read-only login (google_reports.authenticated_session).
Raw query rows are stored per period; the search list and every match are rebuilt from them on each
run, so matching changes apply to stored data without another fetch. The monthly manual check,
diagnosis and actions live in seo_check.py. No token or credential is printed or stored here.
See bb-plugin-spitakimou-assistant/SEO-RANKING-PLAN.md.
"""
import argparse
import csv
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from itertools import combinations
import json
from pathlib import Path
import re
import sqlite3
import unicodedata
from urllib.parse import quote, urlparse
from zoneinfo import ZoneInfo

AREAS_FILE = Path(__file__).resolve().parent.parent / "bb-plugin-spitakimou-assistant" / "seo-areas.json"
SITE_ORIGIN = "https://www.spitakimou.com.cy"
PAGE_SIZE = 25000
MAX_ROWS = 100000
SCHEMA_VERSION = 2
# Position thresholds are on Search Console's average position: 1.4 counts as first, 1.5 does not.
LEVELS = (("first", 1.5), ("top3", 3.5), ("top10", 10.5))
# Dashboard lists are trimmed; the CSV files keep every row.
DASHBOARD_ROWS = 100
DASHBOARD_NOT_RANKING = 50
# Alerts consider searches with at least this many impressions in either period.
ALERT_MIN_IMPRESSIONS = 20


def stem(token):
    """Folds spelling variants. Greek: drops a final ς/ν and the trailing vowels, so λεμεσός, λεμεσό and λεμεσού
    all become λεμεσ. Latin: common transliteration variants (egkomi/engomi, dekeleia/dekelia) and a plural s."""
    if re.search("[α-ω]", token):
        return re.sub("[αεηιουω]+$", "", re.sub("[σν]$", "", token))
    for a, b in (("gk", "g"), ("ng", "g"), ("dh", "d"), ("kh", "h"), ("ei", "i"), ("y", "i")):
        token = token.replace(a, b)
    return token[:-1] if len(token) > 4 and token.endswith("s") and not token.endswith("ss") else token


def tokens(text):
    """Lowercase tokens with accents removed and final sigma folded, before stemming."""
    text = unicodedata.normalize("NFD", text.lower())
    text = "".join(c for c in text if not unicodedata.combining(c)).replace("ς", "σ")
    return re.sub(r"[^0-9a-zα-ω]+", " ", text).split()


def normalize(text):
    return [s for s in (stem(t) for t in tokens(text)) if s]


def stems(words):
    return {s for w in words for s in normalize(w)}


SALE = stems("sale sell selling buy buying πώληση πωλήσεις πωλείται πωλούνται πωλούμενα πούλημα αγορά polisi poliseis poleitai".split())
RENT = stems("rent rental rentals renting let lease ενοικίαση ενοικιάσεις ενοικιάζεται ενοικιάζονται ενοικιαζόμενα ενοικιαζόμενο "
             "ενοικιαζόμενες ενοικιαζόμενη ενοίκιο ενοίκια "
             "νοίκι μίσθωση enoikiasi enoikiaseis enoikiazetai enoikiazontai enoikio".split())
_TYPE_WORDS = {
    "flats": "flat flats apartment apartments studio studios penthouse penthouses διαμέρισμα διαμερίσματα διαμερισμάτων "
             "ρετιρέ στούντιο γκαρσονιέρα γκαρσονιέρες diamerisma diamerismata",
    "houses": "house houses home homes villa villas maisonette maisonettes bungalow bungalows σπίτι σπίτια σπιτιού σπιτιών "
              "οικία βίλα βίλες μονοκατοικία μονοκατοικίες μονοκατοικιών μεζονέτα μεζονέτες spiti spitia",
    "land": "land plot plots field fields οικόπεδο οικόπεδα οικοπέδων αγροτεμάχιο αγροτεμάχια χωράφι χωράφια oikopedo oikopeda",
    "offices": "office offices γραφείο γραφεία γραφείων",
    "shops": "shop shops showroom καταστήματα κατάστημα καταστημάτων",
    "businesses": "business businesses επιχείρηση επιχειρήσεις",
    "property": "property properties estate ακίνητο ακίνητα ακινήτων κατοικία κατοικίες κατοικιών akinita"}
TYPES = {s: kind for kind, words in _TYPE_WORDS.items() for s in stems(words.split())}
STOP = stems("for in at to of the a and real στην στο στη στον στις σε για προς του της των και cyprus κύπρος κύπρο "
             "village χωριό near κοντά available area περιοχή cheap φθηνά φθηνό φθηνές new καινούργια καινούργιο νέα "
             "furnished επιπλωμένα επιπλωμένο επιπλωμένες luxury πολυτελή used long term short μακροχρόνια".split())
GREEKLISH = stems("polisi poliseis poleitai enoikiasi enoikiaseis enoikiazetai enoikiazontai enoikio spiti spitia "
                  "diamerisma diamerismata oikopedo oikopeda akinita".split())
CITY_ALIASES = {"limassol": ["lemesos", "λεμεσοσ"], "nicosia": ["lefkosia", "λευκωσια"], "paphos": ["pafos", "παφοσ"],
                "larnaca": ["larnaka", "λαρνακα"], "famagusta": ["ammochostos", "αμμοχωστοσ"]}
# Template searches that the site should rank for; types and wordings follow the plan's examples.
TEMPLATE_TYPES = {"sale": ("flats", "houses", "land"), "rent": ("flats", "houses")}
TEMPLATE_NOUNS = {"el": {"flats": "διαμερίσματα", "houses": "σπίτια", "land": "οικόπεδα"},
                  "en": {"flats": "flats", "houses": "houses", "land": "land"}}
TEMPLATE_WORDS = {("el", "sale"): "προς πώληση", ("el", "rent"): "για ενοικίαση", ("en", "sale"): "for sale", ("en", "rent"): "for rent"}


def is_keyword(word):
    s = stem(word)
    return not s or s in STOP or s in SALE or s in RENT or s in TYPES


def place_tokens(text, exact=False):
    """The words of a query or name that are not keywords; exact keeps spellings, otherwise they are stemmed."""
    return tuple(w if exact else stem(w) for w in tokens(text) if not is_keyword(w))


def slugify(area):
    return re.sub(r"\s+", "-", area.replace(".", "").strip())


def load_areas(path=AREAS_FILE):
    return json.loads(Path(path).read_text())


class Places:
    """Place names mapped to (city, area) candidates; a city name maps to the city's 'all' page. Names are indexed
    with exact spellings and stemmed; the exact index is tried first so Latsia and Latsi stay apart."""

    def __init__(self, areas):
        self.index = {True: defaultdict(list), False: defaultdict(list)}
        self.parent = {}
        for item in areas:
            if item["type"] == "city":
                for name in [item["label"], item["labelGR"], *CITY_ALIASES.get(item["city"], [])]:
                    self._add(name, item["city"], "all")
            else:
                for name in (item["label"].split(",")[0], item["labelGR"].split(",")[0], item["area"]):
                    self._add(name, item["city"], item["area"])
                if item.get("parent"):
                    self.parent[(item["city"], item["area"])] = item["parent"]

    def _add(self, name, city, area):
        for exact in (True, False):
            key = place_tokens(name, exact)
            if key and (city, area) not in self.index[exact][key]:
                self.index[exact][key].append((city, area))

    def get(self, key, exact=False):
        return self.index[exact].get(key)

    def qualifies(self, candidate, part):
        """True when a name part is the candidate area's city or its parent district."""
        city, area = candidate
        parent = self.parent.get(candidate)
        return any(c == city and (a == "all" or a == parent or (parent and slugify(a) == slugify(parent))) for c, a in part)

    def resolve(self, query):
        """Returns ((city, area), None) or (None, reason) for the place words of a query."""
        reason = "unknown_words"
        for exact in (True, False):
            rest = place_tokens(query, exact)
            found = self._resolve(rest, exact)
            if len(found) == 1:
                return found.pop(), None
            if found:
                reason = "ambiguous_place"
        return None, reason

    def _resolve(self, rest, exact):
        whole = self.get(rest, exact)
        if whole:
            return set(whole)
        found = set()
        n = len(rest)
        # Split the words into two or three named parts: one area, the others its city or parent district.
        for cuts in [*combinations(range(1, n), 1), *combinations(range(1, n), 2)]:
            bounds = [0, *cuts, n]
            parts = [self.get(rest[a:b], exact) for a, b in zip(bounds, bounds[1:])]
            if not all(parts):
                continue
            for i, part in enumerate(parts):
                others = parts[:i] + parts[i + 1:]
                for cand in part:
                    if cand[1] != "all" and all(self.qualifies(cand, o) for o in others):
                        found.add(cand)
        return found


def place_index(areas):
    return Places(areas)


def classify(query, places):
    """Returns (search, None) for a query naming a place and a sale/rent word or property type, else (None, reason)."""
    words = normalize(query)
    sale, rent = SALE.intersection(words), RENT.intersection(words)
    kinds = {TYPES[w] for w in words if w in TYPES}
    if sale and rent:
        return None, "both_sale_and_rent"
    if not (sale or rent or kinds):
        return None, "no_sale_rent_or_type"
    if len(kinds) > 1:
        kinds.discard("property")
        if len(kinds) > 1:
            return None, "several_types"
    rest = place_tokens(query)
    if not rest:
        return None, "no_place"
    choice, reason = places.resolve(query)
    if not choice:
        return None, reason
    city, area = choice
    lang = "el" if re.search("[α-ωΑ-Ωά-ώ]", query) or GREEKLISH.intersection(words) else "en"
    sale_type = "sale" if sale else "rent" if rent else "any"
    ptype = next(iter(kinds)) if kinds else "property"
    return {"lang": lang, "sale": sale_type, "ptype": ptype, "city": city, "area": area}, None


def target_paths(search):
    """The search pages that answer a search. A search without sale or rent is answered by either page."""
    bases = {"sale": ["for-sale"], "rent": ["to-rent"], "any": ["for-sale", "to-rent"]}[search["sale"]]
    return [f"/{search['lang']}/{base}/{search['ptype']}/{search['city']}/{slugify(search['area'])}" for base in bases]


def target_path(search):
    return target_paths(search)[0]


def page_path(url):
    return urlparse(url).path.rstrip("/") or "/"


def template_searches(areas):
    for item in areas:
        for sale, types in TEMPLATE_TYPES.items():
            for ptype in types:
                for lang in ("el", "en"):
                    name = (item["labelGR"] if lang == "el" else item["label"]).split(",")[0]
                    text = f"{TEMPLATE_NOUNS[lang][ptype]} {TEMPLATE_WORDS[(lang, sale)]} {name}"
                    yield {"text": text, "lang": lang, "sale": sale, "ptype": ptype, "city": item["city"], "area": item["area"]}


SCHEMA = """
CREATE TABLE IF NOT EXISTS searches (id INTEGER PRIMARY KEY, text TEXT NOT NULL, source TEXT NOT NULL, lang TEXT NOT NULL,
  sale TEXT NOT NULL, ptype TEXT NOT NULL, city TEXT NOT NULL, area TEXT NOT NULL, target TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1, UNIQUE(source, text, city, area));
CREATE TABLE IF NOT EXISTS sc_periods (start TEXT NOT NULL, end TEXT NOT NULL, fetched_at TEXT NOT NULL, site_impressions INTEGER,
  query_rows INTEGER, truncated INTEGER NOT NULL, PRIMARY KEY (start, end));
CREATE TABLE IF NOT EXISTS sc_queries (start TEXT NOT NULL, end TEXT NOT NULL, query TEXT NOT NULL, impressions INTEGER NOT NULL,
  clicks INTEGER NOT NULL, position REAL NOT NULL, PRIMARY KEY (start, end, query));
CREATE TABLE IF NOT EXISTS sc_query_pages (start TEXT NOT NULL, end TEXT NOT NULL, query TEXT NOT NULL, page TEXT NOT NULL,
  impressions INTEGER NOT NULL, clicks INTEGER NOT NULL, position REAL NOT NULL, PRIMARY KEY (start, end, query, page));
CREATE TABLE IF NOT EXISTS alerts (id INTEGER PRIMARY KEY, period_end TEXT NOT NULL, search_id INTEGER NOT NULL REFERENCES searches(id),
  kind TEXT NOT NULL, detail TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE(period_end, search_id, kind));
"""


def migrate(db):
    """Moves phase-1 tables (matched/unmatched rows) into the raw query tables, keeping the fetched periods."""
    tables = {name for (name,) in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    if "sc_metrics" not in tables:
        return
    with db:
        db.execute("ALTER TABLE searches RENAME TO searches_v1")
        db.executescript(SCHEMA)
        db.execute("INSERT OR IGNORE INTO sc_queries SELECT m.start, m.end, s.text, m.impressions, m.clicks, m.position "
                   "FROM sc_metrics m JOIN searches_v1 s ON s.id=m.search_id")
        db.execute("INSERT OR IGNORE INTO sc_queries SELECT start, end, query, impressions, clicks, position FROM sc_unmatched")
        # Phase 1 kept only the best page per query; its own position was not stored, so the query's is used.
        db.execute("INSERT OR IGNORE INTO sc_query_pages SELECT m.start, m.end, s.text, ? || m.top_page, m.top_page_impressions, 0, m.position "
                   "FROM sc_metrics m JOIN searches_v1 s ON s.id=m.search_id WHERE m.top_page IS NOT NULL", (SITE_ORIGIN,))
        for table in ("sc_metrics", "sc_unmatched", "searches_v1"):
            db.execute(f"DROP TABLE {table}")


def connect(root):
    path = Path(root) / "seo_tracker.sqlite"
    db = sqlite3.connect(path)
    path.chmod(0o600)
    migrate(db)
    db.executescript(SCHEMA)
    import seo_check
    db.executescript(seo_check.SCHEMA)
    if "approx" not in {c[1] for c in db.execute("PRAGMA table_info(capture_results)")}:
        db.execute("ALTER TABLE capture_results ADD COLUMN approx INTEGER NOT NULL DEFAULT 0")
    db.execute(f"PRAGMA user_version={SCHEMA_VERSION}")
    return db


def refresh_searches(db, areas):
    """Rebuilds the search list: current templates, and every stored Search Console query that matches.
    Searches that no longer apply are kept for history but marked inactive."""
    places = Places(areas)
    with db:
        db.execute("CREATE TEMP TABLE IF NOT EXISTS live (id INTEGER PRIMARY KEY)")
        db.execute("DELETE FROM live")
        for item in template_searches(areas):
            db.execute("INSERT INTO searches (text, source, lang, sale, ptype, city, area, target) VALUES (?,?,?,?,?,?,?,?) "
                       "ON CONFLICT(source, text, city, area) DO UPDATE SET lang=excluded.lang, sale=excluded.sale, "
                       "ptype=excluded.ptype, target=excluded.target, active=1",
                       (item["text"], "template", item["lang"], item["sale"], item["ptype"], item["city"], item["area"], target_path(item)))
            db.execute("INSERT OR IGNORE INTO live SELECT id FROM searches WHERE source='template' AND text=? AND city=? AND area=?",
                       (item["text"], item["city"], item["area"]))
        existing = {text: sid for sid, text in db.execute("SELECT id, text FROM searches WHERE source='search_console'")}
        for (query,) in db.execute("SELECT DISTINCT query FROM sc_queries").fetchall():
            found, _ = classify(query, places)
            if not found:
                continue
            values = (found["lang"], found["sale"], found["ptype"], found["city"], found["area"], target_path(found))
            if query in existing:
                db.execute("UPDATE searches SET lang=?, sale=?, ptype=?, city=?, area=?, target=?, active=1 WHERE id=?", (*values, existing[query]))
                sid = existing[query]
            else:
                sid = db.execute("INSERT INTO searches (text, source, lang, sale, ptype, city, area, target) VALUES (?,?,?,?,?,?,?,?)",
                                 (query, "search_console", *values)).lastrowid
            db.execute("INSERT OR IGNORE INTO live VALUES (?)", (sid,))
        db.execute("UPDATE searches SET active=0 WHERE source IN ('template', 'search_console') AND id NOT IN (SELECT id FROM live)")


def fetch_rows(session, site, period, dimensions, post_json):
    url = "https://www.googleapis.com/webmasters/v3/sites/" + quote(site, safe="") + "/searchAnalytics/query"
    rows, start = [], 0
    while start < MAX_ROWS:
        payload = {**period, "type": "web", "dataState": "final", "dimensions": dimensions, "rowLimit": PAGE_SIZE, "startRow": start}
        page = post_json(session, url, "Search Console report", payload).get("rows", [])
        rows += page
        if len(page) < PAGE_SIZE:
            return rows, False
        start += PAGE_SIZE
    return rows, True


def save_period(db, areas, period, queries, query_pages, site_impressions, truncated, now=None):
    now = now or datetime.now(timezone.utc)
    key = (period["startDate"], period["endDate"])
    with db:
        for table in ("sc_queries", "sc_query_pages"):
            db.execute(f"DELETE FROM {table} WHERE start=? AND end=?", key)
        db.executemany("INSERT OR REPLACE INTO sc_queries VALUES (?,?,?,?,?,?)",
                       [(*key, r["keys"][0], round(r["impressions"]), round(r["clicks"]), r["position"]) for r in queries])
        db.executemany("INSERT OR REPLACE INTO sc_query_pages VALUES (?,?,?,?,?,?,?)",
                       [(*key, r["keys"][0], r["keys"][1], round(r["impressions"]), round(r.get("clicks", 0)), r.get("position", 0)) for r in query_pages])
        db.execute("INSERT OR REPLACE INTO sc_periods VALUES (?,?,?,?,?,?)", (*key, now.isoformat(), site_impressions, len(queries), int(truncated)))
    refresh_searches(db, areas)


def current_period(config, now=None):
    from google_reports import comparison_periods
    now = now or datetime.now(timezone.utc)
    today = min(now.astimezone(ZoneInfo("America/Los_Angeles")).date(), now.astimezone(ZoneInfo(config["google_reporting"]["analytics_timezone"])).date())
    return comparison_periods(today)["current"]


def sync(root, config, areas):
    from google_reports import authenticated_session, post_json, search_report
    period = current_period(config)
    site = config["google_reporting"]["search_console_site"]
    with authenticated_session(Path(root)) as session:
        totals = search_report(session, site, period)["rows"]
        queries, cut_q = fetch_rows(session, site, period, ["query"], post_json)
        query_pages, cut_p = fetch_rows(session, site, period, ["query", "page"], post_json)
    db = connect(root)
    save_period(db, areas, period, queries, query_pages, round(totals[0]["impressions"]) if totals else None, cut_q or cut_p)
    return period, len(queries)


def level_of(position):
    return next((name for name, limit in LEVELS if position < limit), "lost")


def latest_period(db, before_end=None):
    """The newest synced period, or the newest that ended at least a week before before_end."""
    if before_end:
        limit = (date.fromisoformat(before_end) - timedelta(days=7)).isoformat()
        return db.execute("SELECT start, end FROM sc_periods WHERE end<=? ORDER BY end DESC LIMIT 1", (limit,)).fetchone()
    return db.execute("SELECT start, end FROM sc_periods ORDER BY end DESC LIMIT 1").fetchone()


def period_searches(db, start, end, city=None):
    """Active Search Console searches with their figures for one period, the page Google showed most,
    and the position of the best target page."""
    where = " AND s.city=?" if city else ""
    rows = db.execute("SELECT s.id, s.text, s.lang, s.sale, s.ptype, s.city, s.area, s.target, q.impressions, q.clicks, q.position "
                      "FROM sc_queries q JOIN searches s ON s.text=q.query AND s.source='search_console' AND s.active=1 "
                      "WHERE q.start=? AND q.end=?" + where + " ORDER BY q.impressions DESC, s.text", (start, end, *([city] if city else []))).fetchall()
    pages = defaultdict(list)
    for query, page, imp, pos in db.execute("SELECT query, page, impressions, position FROM sc_query_pages WHERE start=? AND end=?", (start, end)):
        pages[query].append((page_path(page), imp, pos))
    cols = ("id", "text", "lang", "sale", "ptype", "city", "area", "target", "impressions", "clicks", "position")
    out = []
    for r in rows:
        s = dict(zip(cols, r))
        targets = target_paths(s)
        shown = sorted(pages.get(s["text"], []), key=lambda p: -p[1])
        s["top_page"] = shown[0][0] if shown else None
        on_target = [p[2] for p in shown if p[0] in targets]
        s["target_position"] = min(on_target) if on_target else None
        s["level"] = level_of(s["position"])
        s["wrong_page"] = bool(s["top_page"]) and s["top_page"] not in targets
        out.append(s)
    return out


def share(items):
    total = sum(s["impressions"] for s in items)
    out = {"searches": len(items), "impressions": total}
    for name, limit in LEVELS:
        won = [s for s in items if s["position"] < limit]
        out[name] = {"impressions": sum(s["impressions"] for s in won), "share": round(sum(s["impressions"] for s in won) / total, 4) if total else None,
                     "searches": len(won)}
    return out


def build_report(db, period=None, city=None):
    row = db.execute("SELECT start, end, site_impressions, query_rows, truncated, fetched_at FROM sc_periods "
                     + ("WHERE start=? AND end=? " if period else "ORDER BY end DESC ") + "LIMIT 1", period or ()).fetchone()
    if not row:
        raise SystemExit("No Search Console period has been synced; run sync first.")
    start, end, site_impressions, query_rows, truncated, fetched_at = row
    searches = period_searches(db, start, end, city)
    breakdowns = {}
    for field in ("city", "ptype", "sale", "lang"):
        groups = defaultdict(list)
        for s in searches:
            groups[s[field]].append(s)
        breakdowns[field] = {key: share(items) for key, items in sorted(groups.items())}
    seen = {(s["lang"], s["sale"], s["ptype"], s["city"], s["area"]) for s in searches}
    templates = db.execute("SELECT text, lang, sale, ptype, city, area, target FROM searches WHERE source='template' AND active=1"
                           + (" AND city=?" if city else "") + " ORDER BY city, area, lang, sale, ptype", ([city] if city else [])).fetchall()
    not_ranking = [dict(zip(("text", "lang", "sale", "ptype", "city", "area", "target"), t)) for t in templates
                   if (t[1], t[2], t[3], t[4], t[5]) not in seen]
    report = {"period": {"start": start, "end": end, "fetched_at": fetched_at}, "city": city,
              "site_impressions": None if city else site_impressions, "query_rows": query_rows, "truncated": bool(truncated),
              "overall": share(searches), "breakdowns": breakdowns,
              "won": [s for s in searches if s["level"] == "first"], "lost": [s for s in searches if s["level"] != "first"],
              "not_ranking": not_ranking, "unmatched": []}
    if not city:
        # Queries outside the search list have no city, so they are reported for the whole site only.
        report["unmatched"] = unmatched(db, start, end)
    return report


def unmatched(db, start, end, examples=5):
    places_rows = db.execute("SELECT q.query, q.impressions FROM sc_queries q WHERE q.start=? AND q.end=? AND NOT EXISTS "
                             "(SELECT 1 FROM searches s WHERE s.source='search_console' AND s.active=1 AND s.text=q.query) "
                             "ORDER BY q.impressions DESC", (start, end)).fetchall()
    places = Places(load_areas())
    groups = defaultdict(lambda: {"queries": 0, "impressions": 0, "examples": []})
    for query, imp in places_rows:
        reason = classify(query, places)[1] or "unknown_words"
        g = groups[reason]
        g["queries"] += 1
        g["impressions"] += imp
        if len(g["examples"]) < examples:
            g["examples"].append(query)
    return sorted(({"reason": r, **g} for r, g in groups.items()), key=lambda g: -g["impressions"])


def compute_alerts(db, now=None):
    """Compares the newest period with the one synced a week or more earlier and stores new alerts."""
    now = now or datetime.now(timezone.utc)
    latest = latest_period(db)
    if not latest:
        return []
    previous = latest_period(db, latest[1])
    if not previous:
        return []
    old = {s["id"]: s for s in period_searches(db, *previous)}
    new = {s["id"]: s for s in period_searches(db, *latest)}
    found = []
    for sid in old.keys() | new.keys():
        a, b = old.get(sid), new.get(sid)
        s = b or a
        if max(a["impressions"] if a else 0, b["impressions"] if b else 0) < ALERT_MIN_IMPRESSIONS:
            continue
        if a and a["position"] < 1.5 and (not b or b["position"] >= 1.5):
            found.append((sid, "lost_first", f"Average position {a['position']:.1f} → {b['position']:.1f}" if b else "No impressions this period"))
        if a and a["target_position"] is not None and a["target_position"] <= 20 and (not b or b["target_position"] is None or b["target_position"] > 20):
            now_pos = f"{b['target_position']:.1f}" if b and b["target_position"] is not None else "not shown"
            found.append((sid, "target_out_of_top20", f"{s['target']}: position {a['target_position']:.1f} → {now_pos}"))
        targets = target_paths(s)
        if a and b and a["top_page"] in targets and b["top_page"] and b["top_page"] not in targets:
            found.append((sid, "different_page", f"Google now shows {b['top_page']} instead of {a['top_page']}"))
    with db:
        for sid, kind, detail in found:
            db.execute("INSERT OR IGNORE INTO alerts (period_end, search_id, kind, detail, created_at) VALUES (?,?,?,?,?)",
                       (latest[1], sid, kind, detail, now.isoformat()))
    return found


def pct(value):
    return "n/a" if value is None else f"{value * 100:.1f}%"


def render(report, top=15):
    p, o = report["period"], report["overall"]
    lines = [f"Search Console {p['start']} to {p['end']}" + (f", city: {report['city']}" if report["city"] else ""),
             f"Tracked searches: {o['searches']}, impressions {o['impressions']}"
             + (f" (all site queries: {report['site_impressions']})" if report["site_impressions"] is not None else ""),
             "Share of demand won (impressions where the average position is within the level):"]
    for name, _ in LEVELS:
        lines.append(f"  {name:<6} {pct(o[name]['share'])}  ({o[name]['impressions']} impressions, {o[name]['searches']} searches)")
    for field, groups in report["breakdowns"].items():
        lines.append(f"By {field}:")
        for key, g in groups.items():
            lines.append(f"  {key:<11} {g['searches']:>4} searches {g['impressions']:>6} imp  first {pct(g['first']['share']):>6}  top3 {pct(g['top3']['share']):>6}  top10 {pct(g['top10']['share']):>6}")
    for title, key in (("Won (position 1)", "won"), ("Lost (appearing, not first)", "lost")):
        lines.append(f"{title}: {len(report[key])}; top {top} by impressions")
        for s in report[key][:top]:
            lines.append(f"  {s['impressions']:>5} imp  pos {s['position']:>5.1f}  {s['text']}" + ("  [wrong page]" if s["wrong_page"] else ""))
    lines.append(f"Not ranking (template searches with no Search Console impressions): {len(report['not_ranking'])}")
    if report["unmatched"]:
        lines.append("Queries outside the search list: " + ", ".join(f"{u['reason']} {u['queries']} ({u['impressions']} imp)" for u in report["unmatched"]))
    if report["truncated"]:
        lines.append("WARNING: the row cap was reached; figures are incomplete.")
    return "\n".join(lines)


SEARCH_KEYS = ("id", "text", "impressions", "clicks", "position", "target", "target_position", "top_page", "wrong_page",
               "city", "area", "ptype", "sale", "lang")


def write_outputs(root, db):
    """CSV files with every row: the tracked searches and the template searches that are not ranking."""
    report = build_report(db)
    reports = Path(root) / "reports"
    reports.mkdir(exist_ok=True)
    with open(reports / "seo-ranking-latest.csv", "w", newline="") as handle:
        out = csv.writer(handle)
        out.writerow(["query", "impressions", "clicks", "position", "level", "city", "area", "type", "sale", "lang", "target_page",
                      "target_position", "top_page", "wrong_page"])
        for s in report["won"] + report["lost"]:
            out.writerow([s["text"], s["impressions"], s["clicks"], round(s["position"], 2), s["level"], s["city"], s["area"], s["ptype"],
                          s["sale"], s["lang"], s["target"], s["target_position"] and round(s["target_position"], 2), s["top_page"], s["wrong_page"]])
    with open(reports / "seo-ranking-not-ranking.csv", "w", newline="") as handle:
        out = csv.writer(handle)
        out.writerow(["search", "city", "area", "type", "sale", "lang", "target_page"])
        for s in report["not_ranking"]:
            out.writerow([s["text"], s["city"], s["area"], s["ptype"], s["sale"], s["lang"], s["target"]])
    return report


def slim(report):
    out = dict(report)
    for key in ("won", "lost"):
        out[key + "_count"] = len(report[key])
        out[key] = [{k: s[k] for k in SEARCH_KEYS} for s in report[key][:DASHBOARD_ROWS]]
    out["not_ranking_count"] = len(report["not_ranking"])
    out["not_ranking"] = [{k: s[k] for k in ("text", "target", "city", "area", "ptype", "sale", "lang")} for s in report["not_ranking"][:DASHBOARD_NOT_RANKING]]
    return out


def dashboard_alerts(db):
    latest = latest_period(db)
    if not latest:
        return []
    rows = db.execute("SELECT a.kind, a.detail, a.created_at, s.text, s.city FROM alerts a JOIN searches s ON s.id=a.search_id "
                      "WHERE a.period_end=? ORDER BY a.kind, s.text", (latest[1],)).fetchall()
    return [dict(zip(("kind", "detail", "created_at", "text", "city"), r)) for r in rows]


def write_dashboard_data(root, db):
    """One file for the plugin dashboard: the whole-site report, one report per city, alerts, and the
    monthly check, diagnoses and actions from seo_check."""
    import seo_check
    cities = [c for (c,) in db.execute("SELECT DISTINCT city FROM searches WHERE active=1 ORDER BY city")]
    reports = {city or "all": slim(build_report(db, city=city)) for city in [None, *cities]}
    data = {"cities": cities, "reports": reports, "alerts": dashboard_alerts(db), **seo_check.dashboard(db)}
    out = Path(root) / "reports"
    out.mkdir(exist_ok=True)
    path = out / "seo-ranking-latest.json"
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(data, ensure_ascii=False) + "\n")
    temp.replace(path)


def export_areas(website_file, out=AREAS_FILE):
    """Refresh seo-areas.json from the website's autocomplete-data.ts (needs Node with type stripping)."""
    import subprocess
    script = ("const {SEARCH_AREAS}=await import((await import('node:path')).resolve(process.argv[1]));"
              "console.log(JSON.stringify(SEARCH_AREAS.map(({city,area,label,labelGR,type,parent})=>({city,area,label,labelGR,type:type??'area',...(parent?{parent}:{})})),null,1))")
    done = subprocess.run(["node", "--experimental-strip-types", "--no-warnings", "--input-type=module", "-e", script, "--", str(website_file)],
                          capture_output=True, text=True, timeout=60)
    if done.returncode:
        raise SystemExit("Area export failed: " + done.stderr.strip().splitlines()[-1])
    areas = json.loads(done.stdout)
    Path(out).write_text(done.stdout)
    return len(areas)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["sync", "weekly", "report", "areas"],
                        help="sync: fetch Search Console; weekly: sync, alerts and the month's check list; report: rebuild from stored data")
    parser.add_argument("--root", required=True, type=Path)
    parser.add_argument("--city")
    parser.add_argument("--website-file", type=Path, help="areas: path to the website's app/utils/providers/autocomplete-data.ts")
    parser.add_argument("--top", type=int, default=15)
    args = parser.parse_args()
    root = args.root.resolve()
    if args.command == "areas":
        if not args.website_file:
            raise SystemExit("areas needs --website-file")
        print(f"{export_areas(args.website_file.resolve())} areas written to {AREAS_FILE}")
        return
    areas = load_areas()
    if args.command in ("sync", "weekly"):
        from google_reports import GoogleReadError
        try:
            period, count = sync(root, json.loads((root / "config.json").read_text()), areas)
        except GoogleReadError as error:
            print(json.dumps({"error": str(error)}))
            raise SystemExit(1)
        print(f"Synced {count} queries for {period['startDate']} to {period['endDate']}")
    db = connect(root)
    refresh_searches(db, areas)
    if args.command == "weekly":
        import seo_check
        alerts = compute_alerts(db)
        print(f"Alerts: {len(alerts)}")
        month = seo_check.ensure_checklist(db)
        print(f"Check list {month[0]}: {month[1]} searches")
        print(f"Actions reviewed: {seo_check.review_due(db)}")
    write_dashboard_data(root, db)
    write_outputs(root, db)
    print(render(build_report(db, city=args.city), args.top))


if __name__ == "__main__":
    main()
