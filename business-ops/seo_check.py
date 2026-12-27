"""Ranking tracker phases 2-3: the monthly manual check, its captures, diagnosis and actions.

Captures come only from the owner's own Google searches (the bookmarklet in the plugin dashboard);
nothing here queries Google Search. URL Inspection uses the existing read-only Search Console login.
Page comparison fetches public pages; a blocked fetch falls back to the title captured from Google.
Agents may propose actions; only the owner decides them in the dashboard.
"""
import argparse
from datetime import date, datetime, timedelta, timezone
import html
import json
from pathlib import Path
import re
import sys
import urllib.error
import urllib.request
from urllib.parse import urlencode, urlparse

import seo_tracker as t

CHECK_SIZE = 40
CHECK_DROPS = 10
CHECK_CONTROLS = 5
REVIEW_DAYS = 28
# A competitor listing this many times our count is a supply gap.
SUPPLY_RATIO = 3
# spitogatos.gr was seen ranking for Nicosia searches in the first manual capture (19 December 2026).
COMPETITORS = {"bazaraki.com": "Bazaraki", "spitogatos.com.cy": "Spitogatos", "spitogatos.gr": "Spitogatos", "index.cy": "Index.cy",
               "buysellcyprus.com": "BuySell", "home.cy": "Home.cy"}
OUR_DOMAIN = "spitakimou.com.cy"
BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
# Our own site is fetched with the monitor's name so one Cloudflare skip rule can cover both.
OWN_UA = "SpitakimouOwnerMonitor/1.0"
CAUSES = ("wrong_page", "not_ranking", "supply_gap", "page_quality", "unclear")

SCHEMA = """
CREATE TABLE IF NOT EXISTS check_lists (month TEXT PRIMARY KEY, period_end TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS check_items (month TEXT NOT NULL, search_id INTEGER NOT NULL REFERENCES searches(id), reason TEXT NOT NULL,
  impressions INTEGER NOT NULL, position REAL NOT NULL, rank INTEGER NOT NULL, PRIMARY KEY (month, search_id));
CREATE TABLE IF NOT EXISTS captures (id INTEGER PRIMARY KEY, search_id INTEGER REFERENCES searches(id), query TEXT NOT NULL,
  lang TEXT NOT NULL, captured_at TEXT NOT NULL, saved_at TEXT NOT NULL, route TEXT NOT NULL, page_url TEXT NOT NULL,
  ads INTEGER NOT NULL, map_pack INTEGER NOT NULL, ai_overview INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS capture_results (capture_id INTEGER NOT NULL REFERENCES captures(id), position INTEGER NOT NULL,
  url TEXT NOT NULL, domain TEXT NOT NULL, title TEXT NOT NULL, site TEXT NOT NULL, approx INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (capture_id, position));
CREATE TABLE IF NOT EXISTS page_checks (capture_id INTEGER NOT NULL REFERENCES captures(id), role TEXT NOT NULL, url TEXT NOT NULL,
  fetched_at TEXT NOT NULL, status TEXT NOT NULL, title TEXT, h1 TEXT, listings INTEGER, words INTEGER, schema_types TEXT,
  hreflang INTEGER, PRIMARY KEY (capture_id, role));
CREATE TABLE IF NOT EXISTS inspections (url TEXT PRIMARY KEY, inspected_at TEXT NOT NULL, verdict TEXT, coverage TEXT,
  indexing TEXT, last_crawl TEXT, google_canonical TEXT, error TEXT);
CREATE TABLE IF NOT EXISTS diagnoses (capture_id INTEGER PRIMARY KEY REFERENCES captures(id), cause TEXT NOT NULL,
  detail TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS actions (id INTEGER PRIMARY KEY, created_at TEXT NOT NULL, title TEXT NOT NULL, detail TEXT NOT NULL,
  kind TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'proposed', review_date TEXT NOT NULL, decided_at TEXT, reviewed_at TEXT, review TEXT);
CREATE TABLE IF NOT EXISTS action_targets (action_id INTEGER NOT NULL REFERENCES actions(id), search_id INTEGER NOT NULL REFERENCES searches(id),
  baseline_position REAL, baseline_impressions INTEGER, PRIMARY KEY (action_id, search_id));
"""


def now_utc():
    return datetime.now(timezone.utc)


def month_of(day=None):
    return (day or now_utc().date()).strftime("%Y-%m")


def google_url(text, lang):
    return "https://www.google.com.cy/search?" + urlencode({"q": text, "hl": lang, "gl": "cy", "pws": "0"})


# Monthly list --------------------------------------------------------------------------------------

def ensure_checklist(db, month=None, today=None):
    """Creates the month's list once: the highest-impression searches not first, the biggest drops since the
    previous list, and a few searches we win as a control. Returns (month, size)."""
    month = month or month_of(today)
    existing = db.execute("SELECT COUNT(*) FROM check_items WHERE month=?", (month,)).fetchone()[0]
    if existing:
        return month, existing
    latest = t.latest_period(db)
    if not latest:
        return month, 0
    current = t.period_searches(db, *latest)
    previous_list = db.execute("SELECT period_end FROM check_lists WHERE month<? ORDER BY month DESC LIMIT 1", (month,)).fetchone()
    before = None
    if previous_list:
        before = db.execute("SELECT start, end FROM sc_periods WHERE end=?", previous_list).fetchone()
    if not before:
        before = t.latest_period(db, latest[1])
    old = {s["id"]: s for s in t.period_searches(db, *before)} if before else {}
    chosen = {}

    def take(rows, reason, limit):
        for s in rows:
            if len([1 for r in chosen.values() if r[0] == reason]) >= limit or len(chosen) >= CHECK_SIZE:
                return
            if s["id"] not in chosen:
                chosen[s["id"]] = (reason, s)

    lost = [s for s in current if s["level"] != "first" and s["impressions"] >= 5]
    drops = sorted((s for s in current if s["id"] in old and s["impressions"] >= 10 and s["position"] - old[s["id"]]["position"] >= 1),
                   key=lambda s: old[s["id"]]["position"] - s["position"])
    won = [s for s in current if s["level"] == "first"]
    take(drops, "dropped", CHECK_DROPS)
    take(won, "control", CHECK_CONTROLS)
    take(lost, "not_first", CHECK_SIZE)
    with db:
        db.execute("INSERT OR REPLACE INTO check_lists VALUES (?,?,?)", (month, latest[1], now_utc().isoformat()))
        for rank, (sid, (reason, s)) in enumerate(sorted(chosen.items(), key=lambda x: -x[1][1]["impressions"]), 1):
            db.execute("INSERT INTO check_items VALUES (?,?,?,?,?,?)", (month, sid, reason, s["impressions"], s["position"], rank))
    return month, len(chosen)


# Captures ------------------------------------------------------------------------------------------

def domain_of(url):
    host = (urlparse(url).hostname or "").lower()
    return host[4:] if host.startswith("www.") else host


def site_of(domain):
    if domain == OUR_DOMAIN or domain.endswith("." + OUR_DOMAIN):
        return "spitakimou"
    for suffix, name in COMPETITORS.items():
        if domain == suffix or domain.endswith("." + suffix):
            return name
    return "other"


class CaptureError(ValueError):
    pass


def parse_capture(payload):
    """Validates a bookmarklet payload. A capture is saved whole or not at all."""
    if not isinstance(payload, dict) or payload.get("v") != 1:
        raise CaptureError("This is not a capture from the current bookmarklet.")
    query = str(payload.get("query") or "").strip()
    if not 1 <= len(query) <= 200:
        raise CaptureError("The capture has no search text.")
    lang = payload.get("hl") if payload.get("hl") in ("el", "en") else ("el" if re.search("[α-ωΑ-Ω]", query) else "en")
    page = str(payload.get("url") or "")
    if not re.match(r"^https://(www\.)?google\.[a-z.]+/search\?", page):
        raise CaptureError("The capture did not come from a Google results page.")
    try:
        captured = datetime.fromisoformat(str(payload.get("capturedAt")).replace("Z", "+00:00"))
    except ValueError:
        raise CaptureError("The capture has no valid time.") from None
    if abs((now_utc() - captured).days) > 31:
        raise CaptureError("The capture is more than a month old.")
    rows = payload.get("results")
    if not isinstance(rows, list) or not 3 <= len(rows) <= 20:
        raise CaptureError("The capture needs between 3 and 20 organic results; Google's page may have changed.")
    results, seen = [], set()
    for i, r in enumerate(rows, 1):
        url = str((r or {}).get("url") or "")
        # Signed-out Google pages hide the address behind a redirect; the bookmarklet then rebuilds it from the
        # shortened address line, so two different results can share an approximate address.
        approx = bool(r.get("approx"))
        if not re.match(r"^https?://", url) or len(url) > 2000 or (not approx and url in seen):
            raise CaptureError(f"Result {i} has an invalid or repeated address.")
        seen.add(url)
        title = re.sub(r"\s+", " ", str(r.get("title") or "")).strip()[:300]
        domain = domain_of(url)
        results.append({"position": i, "url": url, "domain": domain, "title": title, "site": site_of(domain), "approx": int(approx)})
    flags = {k: int(bool(payload.get(k))) for k in ("ads", "mapPack", "aiOverview")}
    return {"query": query, "lang": lang, "captured_at": captured.astimezone(timezone.utc).isoformat(), "page_url": page[:2000],
            "route": payload.get("route") if payload.get("route") in ("fragment", "paste") else "paste", "results": results, **flags}


def find_search(db, query, lang, areas=None):
    """Matches a captured search to the month's list, then any tracked search, then classifies it as a manual search."""
    key = " ".join(t.normalize(query))
    rows = db.execute("SELECT s.id, s.text, s.lang FROM searches s LEFT JOIN check_items c ON c.search_id=s.id "
                      "WHERE s.active=1 ORDER BY c.month IS NULL, c.month DESC, s.source='template'").fetchall()
    for sid, text, slang in rows:
        if " ".join(t.normalize(text)) == key and slang == lang:
            return sid
    found, _ = t.classify(query, t.Places(areas or t.load_areas()))
    if not found:
        return None
    db.execute("INSERT OR IGNORE INTO searches (text, source, lang, sale, ptype, city, area, target) VALUES (?,?,?,?,?,?,?,?)",
               (query, "manual", lang, found["sale"], found["ptype"], found["city"], found["area"], t.target_path(found)))
    return db.execute("SELECT id FROM searches WHERE source='manual' AND text=? AND city=? AND area=?",
                      (query, found["city"], found["area"])).fetchone()[0]


def save_capture(db, payload, areas=None):
    c = parse_capture(payload)
    with db:
        sid = find_search(db, c["query"], c["lang"], areas)
        cid = db.execute("INSERT INTO captures (search_id, query, lang, captured_at, saved_at, route, page_url, ads, map_pack, ai_overview) "
                         "VALUES (?,?,?,?,?,?,?,?,?,?)", (sid, c["query"], c["lang"], c["captured_at"], now_utc().isoformat(), c["route"],
                                                          c["page_url"], c["ads"], c["mapPack"], c["aiOverview"])).lastrowid
        db.executemany("INSERT INTO capture_results (capture_id, position, url, domain, title, site, approx) VALUES (?,?,?,?,?,?,?)",
                       [(cid, r["position"], r["url"], r["domain"], r["title"], r["site"], r["approx"]) for r in c["results"]])
    ours = next((r for r in c["results"] if r["site"] == "spitakimou"), None)
    return {"id": cid, "searchId": sid, "query": c["query"], "results": len(c["results"]),
            "winner": c["results"][0]["domain"], "ourPosition": ours["position"] if ours else None}


# Page comparison -------------------------------------------------------------------------------------

LISTING_WORDS = r"(?:results|properties|listings|ads|homes|αποτελέσματα|ακίνητα|αγγελίες|καταχωρήσεις)"


def page_facts(markup):
    """Title, H1, listing count, amount of text, structured data types and hreflang links from a page."""
    def text_of(fragment):
        return html.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", fragment))).strip()

    title = re.search(r"<title[^>]*>(.*?)</title>", markup, re.S | re.I)
    h1 = re.search(r"<h1[^>]*>(.*?)</h1>", markup, re.S | re.I)
    body = re.sub(r"<(script|style|noscript)[^>]*>.*?</\1>", " ", markup, flags=re.S | re.I)
    words = len(text_of(body).split())
    types = sorted(set(re.findall(r'"@type"\s*:\s*"([A-Za-z]+)"', markup)))
    listings = None
    items = re.findall(r'"numberOfItems"\s*:\s*"?(\d+)', markup)
    if items:
        listings = int(items[0])
    else:
        found = re.search(r"(\d[\d.,]{0,8})\s+" + LISTING_WORDS, text_of(body), re.I)
        if found:
            listings = int(re.sub(r"[.,]", "", found.group(1)))
    return {"title": text_of(title.group(1))[:300] if title else None, "h1": text_of(h1.group(1))[:300] if h1 else None,
            "listings": listings, "words": words, "schema_types": ",".join(types), "hreflang": len(re.findall(r'hreflang=["\']', markup))}


def fetch_page(url, own=False, opener=None):
    request = urllib.request.Request(url, headers={"User-Agent": OWN_UA if own else BROWSER_UA, "Accept-Language": "el,en;q=0.8"})
    try:
        with (opener or urllib.request.urlopen)(request, timeout=15) as response:
            markup = response.read(3_000_000).decode(response.headers.get_content_charset() or "utf-8", "replace")
    except urllib.error.HTTPError as error:
        return {"status": f"blocked ({error.code})" if error.code in (401, 403, 429, 503) else f"http {error.code}"}
    except Exception:
        return {"status": "unreachable"}
    if re.search(r"<title>\s*(Just a moment|Attention Required)", markup, re.I):
        return {"status": "blocked (challenge)"}
    return {"status": "ok", **page_facts(markup)}


def inspect_urls(root, config, urls):
    """URL Inspection for target pages; results are stored even when Google returns an error for one URL."""
    from google_reports import GoogleReadError, authenticated_session, post_json
    site = config["google_reporting"]["search_console_site"]
    out = {}
    try:
        session_context = authenticated_session(Path(root))
        session = session_context.__enter__()
    except GoogleReadError as error:
        return {url: {"verdict": None, "coverage": None, "indexing": None, "last_crawl": None, "google_canonical": None, "error": str(error)} for url in urls}
    try:
        for url in urls:
            try:
                result = post_json(session, "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect", "URL Inspection",
                                   {"inspectionUrl": url, "siteUrl": site, "languageCode": "en"})
                s = result.get("inspectionResult", {}).get("indexStatusResult", {})
                out[url] = {"verdict": s.get("verdict"), "coverage": s.get("coverageState"), "indexing": s.get("indexingState"),
                            "last_crawl": s.get("lastCrawlTime"), "google_canonical": s.get("googleCanonical"), "error": None}
            except GoogleReadError as error:
                out[url] = {"verdict": None, "coverage": None, "indexing": None, "last_crawl": None, "google_canonical": None, "error": str(error)}
    finally:
        session_context.__exit__(None, None, None)
    return out


def latest_captures(db, month=None):
    """The newest capture per search for the month (or the newest month with captures)."""
    month = month or (db.execute("SELECT substr(MAX(captured_at), 1, 7) FROM captures").fetchone()[0])
    if not month:
        return month, []
    rows = db.execute("SELECT c.id, c.search_id, c.query, c.lang, c.captured_at FROM captures c WHERE substr(c.captured_at, 1, 7)=? "
                      "AND c.id = (SELECT MAX(id) FROM captures d WHERE d.query=c.query AND d.lang=c.lang AND substr(d.captured_at, 1, 7)=?) "
                      "ORDER BY c.captured_at", (month, month)).fetchall()
    return month, [dict(zip(("id", "search_id", "query", "lang", "captured_at"), r)) for r in rows]


def capture_results(db, cid):
    return [dict(zip(("position", "url", "domain", "title", "site", "approx"), r))
            for r in db.execute("SELECT position, url, domain, title, site, approx FROM capture_results WHERE capture_id=? ORDER BY position", (cid,))]


def shows_target(result, targets):
    """Whether a captured result is one of the target pages. An approximate address (rebuilt from Google's
    shortened address line) counts when its parts appear in order in a target: Google may cut off the tail
    or leave out middle parts, as in "spitakimou.com.cy › limassol › ypsonas"."""
    path = t.page_path(result["url"])
    if not result.get("approx"):
        return path in targets

    def in_order(parts, target):
        rest = iter(target)
        return all(p in rest for p in parts)

    parts = [p for p in path.split("/") if p]
    return any(in_order(parts, [p for p in target.split("/") if p]) for target in targets)


def search_row(db, sid):
    row = db.execute("SELECT id, text, lang, sale, ptype, city, area, target FROM searches WHERE id=?", (sid,)).fetchone()
    return dict(zip(("id", "text", "lang", "sale", "ptype", "city", "area", "target"), row)) if row else None


def decide(search, results, sc, ours_page, winner_page, inspection):
    """Sorts a capture into one of the plan's causes. Returns (cause, detail) or None when we rank first."""
    if results[0]["site"] == "spitakimou":
        return None
    targets = t.target_paths(search)
    ours = next((r for r in results if r["site"] == "spitakimou"), None)
    winner = f"{results[0]['domain']} ranks first"
    if ours and not shows_target(ours, targets):
        return "wrong_page", f"{winner}; Google shows our {t.page_path(ours['url'])} at {ours['position']}, not {targets[0]}."
    if sc and sc.get("wrong_page"):
        return "wrong_page", f"{winner}; Search Console shows our {sc['top_page']} most often, not {targets[0]}."
    if not ours:
        state = "URL Inspection not run."
        if inspection:
            state = (f"URL Inspection: {inspection['coverage'] or inspection['verdict'] or 'no state'}" if not inspection.get("error")
                     else f"URL Inspection failed: {inspection['error']}")
            state += "."
        return "not_ranking", f"{winner}; our target page is not in the top {len(results)}. {state}"
    a, b = (ours_page or {}).get("listings"), (winner_page or {}).get("listings")
    if a is not None and b is not None and b >= SUPPLY_RATIO * max(a, 1):
        return "supply_gap", f"{winner} with {b} listings against our {a}; recruiting agencies here is the lever."
    supply = (f"supply is comparable ({b} against our {a} listings)" if a is not None and b is not None
              else "supply could not be compared because a page could not be read")
    if ours["position"] <= 5:
        return "page_quality", f"{winner}; we are at {ours['position']} and {supply}, so title, snippet or content is the likely lever."
    return "unclear", f"{winner}; we are at {ours['position']}, outside the plan's 2–5 page-quality band, and {supply}."


def diagnose(db, root=None, config=None, month=None, fetch=fetch_page, inspect=None):
    """Diagnoses the month's captures. Fetches each lost search's winning page and our target page,
    and runs URL Inspection for target pages that are absent from the results."""
    month, captures = latest_captures(db, month)
    latest = t.latest_period(db)
    sc = {s["id"]: s for s in t.period_searches(db, *latest)} if latest else {}
    pending, out = [], []
    for c in captures:
        search = search_row(db, c["search_id"]) if c["search_id"] else None
        results = capture_results(db, c["id"])
        if not search or not results or results[0]["site"] == "spitakimou":
            db.execute("DELETE FROM diagnoses WHERE capture_id=?", (c["id"],))
            continue
        pages = {}
        for role, url, own in (("winner", results[0]["url"], False), ("ours", t.SITE_ORIGIN + search["target"], True)):
            # An approximate winner address could point at a homepage; reading it would compare the wrong page.
            facts = {"status": "address not shown by Google"} if role == "winner" and results[0].get("approx") else fetch(url, own=own)
            if facts["status"] != "ok" and role == "winner":
                facts["title"] = results[0]["title"]  # The plan's fallback: the title captured from Google.
            pages[role] = facts
            db.execute("INSERT OR REPLACE INTO page_checks VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                       (c["id"], role, url, now_utc().isoformat(), facts["status"], facts.get("title"), facts.get("h1"), facts.get("listings"),
                        facts.get("words"), facts.get("schema_types"), facts.get("hreflang")))
        if not any(r["site"] == "spitakimou" for r in results):
            pending.append(t.SITE_ORIGIN + search["target"])
        out.append((c, search, results, pages))
    inspections = {}
    if pending and (inspect or (root and config)):
        inspections = (inspect or (lambda urls: inspect_urls(root, config, urls)))(sorted(set(pending)))
        for url, s in inspections.items():
            db.execute("INSERT OR REPLACE INTO inspections VALUES (?,?,?,?,?,?,?,?)",
                       (url, now_utc().isoformat(), s["verdict"], s["coverage"], s["indexing"], s["last_crawl"], s["google_canonical"], s["error"]))
    counts = dict.fromkeys(CAUSES, 0)
    for c, search, results, pages in out:
        inspection = inspections.get(t.SITE_ORIGIN + search["target"]) or stored_inspection(db, t.SITE_ORIGIN + search["target"])
        cause, detail = decide(search, results, sc.get(search["id"]), pages.get("ours"), pages.get("winner"), inspection)
        counts[cause] += 1
        db.execute("INSERT OR REPLACE INTO diagnoses VALUES (?,?,?,?)", (c["id"], cause, detail, now_utc().isoformat()))
    db.commit()
    return {"month": month, "captures": len(captures), "diagnosed": len(out), "causes": counts}


def stored_inspection(db, url):
    row = db.execute("SELECT verdict, coverage, indexing, last_crawl, google_canonical, error FROM inspections WHERE url=?", (url,)).fetchone()
    return dict(zip(("verdict", "coverage", "indexing", "last_crawl", "google_canonical", "error"), row)) if row else None


def sc_causes(db, limit=20):
    """Causes Search Console alone can show for searches not captured: wrong page and position drops.
    Not-ranking template searches are listed in the scoreboard."""
    latest = t.latest_period(db)
    if not latest:
        return {"wrong_page": [], "dropped": [], "wrong_page_count": 0, "dropped_count": 0}
    current = t.period_searches(db, *latest)
    previous = t.latest_period(db, latest[1])
    old = {s["id"]: s for s in t.period_searches(db, *previous)} if previous else {}
    wrong = [{"text": s["text"], "impressions": s["impressions"], "top_page": s["top_page"], "target": s["target"]} for s in current if s["wrong_page"]]
    dropped = sorted(({"text": s["text"], "impressions": s["impressions"], "before": round(old[s["id"]]["position"], 1), "now": round(s["position"], 1)}
                      for s in current if s["id"] in old and s["position"] - old[s["id"]]["position"] >= 1 and s["impressions"] >= 10),
                     key=lambda d: d["before"] - d["now"])
    return {"wrong_page": wrong[:limit], "dropped": dropped[:limit], "wrong_page_count": len(wrong), "dropped_count": len(dropped),
            "previous_end": previous[1] if previous else None}


# Actions ---------------------------------------------------------------------------------------------

def add_action(db, payload, today=None):
    """An agent's proposal: title, detail, kind (website or supply) and the searches it targets (ids or exact texts).
    Baselines are today's Search Console positions; the review date is four weeks later."""
    if not isinstance(payload, dict):
        raise ValueError("Supply a JSON object.")
    title, detail, kind = (str(payload.get(k) or "").strip() for k in ("title", "detail", "kind"))
    if not 5 <= len(title) <= 160 or not 10 <= len(detail) <= 2000 or kind not in ("website", "supply"):
        raise ValueError("An action needs a title (5-160 characters), a detail (10-2000) and kind website or supply.")
    wanted = payload.get("searches")
    if not isinstance(wanted, list) or not 1 <= len(wanted) <= 30:
        raise ValueError("Name 1-30 target searches by id or exact text.")
    ids = []
    for w in wanted:
        row = db.execute("SELECT id FROM searches WHERE active=1 AND (id=? OR text=?) ORDER BY source='template' LIMIT 1",
                         (w if isinstance(w, int) else -1, str(w))).fetchone()
        if not row:
            raise ValueError(f"Unknown search: {w}")
        ids.append(row[0])
    latest = t.latest_period(db)
    sc = {s["id"]: s for s in t.period_searches(db, *latest)} if latest else {}
    today = today or now_utc().date()
    with db:
        aid = db.execute("INSERT INTO actions (created_at, title, detail, kind, review_date) VALUES (?,?,?,?,?)",
                         (now_utc().isoformat(), title, detail, kind, (today + timedelta(days=REVIEW_DAYS)).isoformat())).lastrowid
        for sid in dict.fromkeys(ids):
            s = sc.get(sid)
            db.execute("INSERT INTO action_targets VALUES (?,?,?,?)", (aid, sid, s["position"] if s else None, s["impressions"] if s else 0))
    return {"id": aid, "review_date": (today + timedelta(days=REVIEW_DAYS)).isoformat(), "targets": len(set(ids))}


def decide_action(db, aid, status):
    if status not in ("approved", "rejected", "done"):
        raise ValueError("Status must be approved, rejected or done.")
    row = db.execute("SELECT status FROM actions WHERE id=?", (aid,)).fetchone()
    if not row:
        raise ValueError("Unknown action.")
    allowed = {"proposed": ("approved", "rejected"), "approved": ("done", "rejected"), "done": (), "rejected": ()}[row[0]]
    if status not in allowed:
        raise ValueError(f"An action that is {row[0]} cannot become {status}.")
    with db:
        db.execute("UPDATE actions SET status=?, decided_at=? WHERE id=?", (status, now_utc().isoformat(), aid))
    return {"id": aid, "status": status}


def action_movement(db, aid):
    latest = t.latest_period(db)
    sc = {s["id"]: s for s in t.period_searches(db, *latest)} if latest else {}
    out = []
    for sid, text, base_pos, base_imp in db.execute("SELECT a.search_id, s.text, a.baseline_position, a.baseline_impressions FROM action_targets a "
                                                     "JOIN searches s ON s.id=a.search_id WHERE a.action_id=?", (aid,)):
        now = sc.get(sid)
        out.append({"text": text, "baseline_position": base_pos, "baseline_impressions": base_imp,
                    "position": now["position"] if now else None, "impressions": now["impressions"] if now else 0})
    return out


def review_due(db, today=None):
    """Stores the movement of each approved or done action once its review date has passed."""
    today = (today or now_utc().date()).isoformat()
    due = db.execute("SELECT id FROM actions WHERE status IN ('approved', 'done') AND reviewed_at IS NULL AND review_date<=?", (today,)).fetchall()
    with db:
        for (aid,) in due:
            db.execute("UPDATE actions SET reviewed_at=?, review=? WHERE id=?", (now_utc().isoformat(), json.dumps(action_movement(db, aid)), aid))
    return len(due)


def actions_list(db):
    rows = db.execute("SELECT id, created_at, title, detail, kind, status, review_date, decided_at, reviewed_at, review FROM actions "
                      "ORDER BY status='rejected', id DESC LIMIT 60").fetchall()
    out = []
    for r in rows:
        a = dict(zip(("id", "created_at", "title", "detail", "kind", "status", "review_date", "decided_at", "reviewed_at", "review"), r))
        a["targets"] = json.loads(a.pop("review")) if a["review"] else action_movement(db, a["id"])
        out.append(a)
    return out


# Dashboard and agent context -------------------------------------------------------------------------

def checklist(db, month=None):
    month = month or db.execute("SELECT MAX(month) FROM check_lists").fetchone()[0]
    if not month:
        return None
    period_end = db.execute("SELECT period_end FROM check_lists WHERE month=?", (month,)).fetchone()[0]
    items = []
    for sid, text, lang, city, reason, imp, pos in db.execute(
            "SELECT s.id, s.text, s.lang, s.city, c.reason, c.impressions, c.position FROM check_items c JOIN searches s ON s.id=c.search_id "
            "WHERE c.month=? ORDER BY c.rank", (month,)):
        cap = db.execute("SELECT id, captured_at, route FROM captures WHERE search_id=? AND substr(captured_at, 1, 7)>=? ORDER BY id DESC LIMIT 1",
                         (sid, month)).fetchone()
        item = {"searchId": sid, "text": text, "lang": lang, "city": city, "reason": reason, "impressions": imp, "position": pos,
                "google": google_url(text, lang), "capture": None}
        if cap:
            results = capture_results(db, cap[0])
            ours = next((r for r in results if r["site"] == "spitakimou"), None)
            item["capture"] = {"id": cap[0], "captured_at": cap[1], "route": cap[2], "winner": results[0]["domain"] if results else None,
                               "winner_site": results[0]["site"] if results else None, "our_position": ours["position"] if ours else None}
        items.append(item)
    return {"month": month, "period_end": period_end, "items": items}


def diagnoses_list(db):
    rows = db.execute("SELECT d.capture_id, d.cause, d.detail, d.created_at, c.query, c.captured_at, c.ads, c.map_pack, c.ai_overview "
                      "FROM diagnoses d JOIN captures c ON c.id=d.capture_id ORDER BY c.captured_at DESC LIMIT 80").fetchall()
    out = []
    for r in rows:
        d = dict(zip(("capture_id", "cause", "detail", "created_at", "query", "captured_at", "ads", "map_pack", "ai_overview"), r))
        d["pages"] = [dict(zip(("role", "url", "status", "title", "listings", "words"), p)) for p in db.execute(
            "SELECT role, url, status, title, listings, words FROM page_checks WHERE capture_id=? ORDER BY role", (d["capture_id"],))]
        out.append(d)
    return out


def captures_list(db, limit=40):
    rows = db.execute("SELECT c.id, c.query, c.captured_at, c.route, c.search_id FROM captures c ORDER BY c.id DESC LIMIT ?", (limit,)).fetchall()
    out = []
    for cid, query, at, route, sid in rows:
        results = capture_results(db, cid)
        out.append({"id": cid, "query": query, "captured_at": at, "route": route, "tracked": sid is not None,
                    "results": [{"position": r["position"], "domain": r["domain"], "site": r["site"], "title": r["title"]} for r in results]})
    return out


def dashboard(db):
    return {"check": checklist(db), "captures": captures_list(db), "diagnoses": diagnoses_list(db), "sc_causes": sc_causes(db),
            "actions": actions_list(db)}


def context(db):
    """Bounded input for the monthly agent run that proposes actions."""
    report = t.build_report(db)
    return {"period": report["period"], "overall": report["overall"], "breakdowns": {k: report["breakdowns"][k] for k in ("city", "lang", "sale")},
            "lost": [{k: s[k] for k in ("id", "text", "impressions", "position", "target", "top_page", "wrong_page")} for s in report["lost"][:40]],
            "diagnoses": [{k: d[k] for k in ("query", "cause", "detail")} for d in diagnoses_list(db)[:40]],
            "sc_causes": sc_causes(db, 15), "actions": [{k: a[k] for k in ("id", "title", "kind", "status", "review_date", "targets")} for a in actions_list(db)[:20]],
            "rules": "Propose at most five actions with: seo_check.py propose. Website changes need owner approval before they become website tasks; "
                     "supply gaps name areas and property types for agency recruiting. Never approve, reject or complete an action."}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["checklist", "capture", "diagnose", "propose", "decide", "review", "context", "status"])
    parser.add_argument("--root", required=True, type=Path)
    parser.add_argument("--input-json", help="propose: {title, detail, kind, searches}; decide: {id, status}")
    parser.add_argument("--no-inspect", action="store_true", help="diagnose without URL Inspection")
    args = parser.parse_args()
    root = args.root.resolve()
    db = t.connect(root)
    t.refresh_searches(db, t.load_areas())
    try:
        if args.command == "checklist":
            value = dict(zip(("month", "searches"), ensure_checklist(db)))
        elif args.command == "capture":
            raw = sys.stdin.read(200_000)
            value = save_capture(db, json.loads(raw))
        elif args.command == "diagnose":
            config = None if args.no_inspect else json.loads((root / "config.json").read_text())
            value = diagnose(db, root, config)
        elif args.command == "propose":
            value = add_action(db, json.loads(args.input_json or "null"))
        elif args.command == "decide":
            payload = json.loads(args.input_json or "{}")
            value = decide_action(db, int(payload.get("id", 0)), payload.get("status"))
        elif args.command == "review":
            value = {"reviewed": review_due(db)}
        elif args.command == "context":
            value = context(db)
        else:
            value = {"check": checklist(db), "actions": len(actions_list(db))}
    except (CaptureError, ValueError) as error:
        print(json.dumps({"error": str(error)}, ensure_ascii=False))
        raise SystemExit(2)
    review_due(db)
    t.write_dashboard_data(root, db)
    print(json.dumps(value, ensure_ascii=False))


if __name__ == "__main__":
    main()
