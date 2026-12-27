from datetime import date, datetime, timedelta, timezone
import sqlite3
import tempfile
import unittest
import seo_check
import seo_tracker
from seo_tracker import Places, build_report, classify, connect, normalize, refresh_searches, save_period, slugify, target_path, target_paths

AREAS = [
    {"city": "limassol", "area": "all", "label": "Limassol", "labelGR": "Λεμεσός", "type": "city"},
    {"city": "nicosia", "area": "all", "label": "Nicosia", "labelGR": "Λευκωσία", "type": "city"},
    {"city": "paphos", "area": "all", "label": "Paphos", "labelGR": "Πάφος", "type": "city"},
    {"city": "limassol", "area": "agios athanasios", "label": "Agios Athanasios, Limassol", "labelGR": "Άγιος Αθανάσιος, Λεμεσός", "type": "area"},
    {"city": "limassol", "area": "agia fyla", "label": "Agia Fyla, Limassol", "labelGR": "Αγία Φύλα, Λεμεσός", "type": "area"},
    {"city": "nicosia", "area": "agia fyla", "label": "Agia Fyla, Nicosia", "labelGR": "Αγία Φύλα, Λευκωσία", "type": "area"},
    {"city": "nicosia", "area": "ag. antonios", "label": "Agios Antonios, Nicosia", "labelGR": "Άγιος Αντώνιος, Λευκωσία", "type": "area"},
    {"city": "nicosia", "area": "egkomi", "label": "Egkomi, Nicosia", "labelGR": "Έγκωμη, Λευκωσία", "type": "area"},
    {"city": "nicosia", "area": "strovolos", "label": "Strovolos, Nicosia", "labelGR": "Στρόβολος, Λευκωσία", "type": "area"},
    {"city": "nicosia", "area": "acropolis", "label": "Acropolis, Strovolos, Nicosia", "labelGR": "Ακρόπολις, Στρόβολος, Λευκωσία", "type": "area", "parent": "strovolos"},
    {"city": "nicosia", "area": "latsia", "label": "Latsia, Nicosia", "labelGR": "Λατσιά, Λευκωσία", "type": "area"},
    {"city": "paphos", "area": "latsi", "label": "Latsi, Paphos", "labelGR": "Λατσί, Πάφος", "type": "area"},
]
PLACES = Places(AREAS)
SITE = "https://www.spitakimou.com.cy"


def where(found):
    return (found["city"], found["area"]) if found else None


class MatchingTests(unittest.TestCase):
    def test_greek_accents_and_final_sigma_match(self):
        self.assertEqual(normalize("Λεμεσός"), normalize("λεμεσοσ"))
        found, _ = classify("διαμερισματα για ενοικιαση αγιοσ αθανασιοσ λεμεσοσ", PLACES)
        self.assertEqual(found, {"lang": "el", "sale": "rent", "ptype": "flats", "city": "limassol", "area": "agios athanasios"})

    def test_greek_case_forms_match(self):
        self.assertEqual(where(classify("σπιτια για ενοικιαση στην παφο", PLACES)[0]), ("paphos", "all"))
        self.assertEqual(where(classify("ενοικιάσεις σπιτιών λεμεσός", PLACES)[0]), ("limassol", "all"))
        self.assertEqual(classify("σπίτια για ενοικίαση Αγίου Αθανασίου", PLACES)[0]["area"], "agios athanasios")

    def test_exact_spelling_keeps_similar_places_apart(self):
        self.assertEqual(where(classify("διαμερισματα για ενοικιαση λατσια", PLACES)[0]), ("nicosia", "latsia"))
        self.assertEqual(where(classify("διαμερισματα για ενοικιαση λατσι", PLACES)[0]), ("paphos", "latsi"))

    def test_transliteration_variants_and_parent_district(self):
        self.assertEqual(where(classify("houses for rent in engomi nicosia", PLACES)[0]), ("nicosia", "egkomi"))
        self.assertEqual(where(classify("acropolis strovolos flats for rent", PLACES)[0]), ("nicosia", "acropolis"))

    def test_place_and_type_without_sale_or_rent(self):
        found, _ = classify("σπίτια λεμεσός", PLACES)
        self.assertEqual((found["sale"], found["ptype"]), ("any", "houses"))
        self.assertEqual(target_paths(found), ["/el/for-sale/houses/limassol/all", "/el/to-rent/houses/limassol/all"])

    def test_qualifiers_are_ignored(self):
        self.assertEqual(where(classify("φθηνα επιπλωμενα διαμερισματα για ενοικιαση λεμεσο", PLACES)[0]), ("limassol", "all"))

    def test_english_city_search_targets_the_city_page(self):
        found, _ = classify("houses for sale in Limassol", PLACES)
        self.assertEqual(target_path(found), "/en/for-sale/houses/limassol/all")

    def test_area_shared_by_two_cities_needs_a_city(self):
        self.assertEqual(classify("flats for rent agia fyla", PLACES), (None, "ambiguous_place"))
        self.assertEqual(where(classify("flats for rent agia fyla nicosia", PLACES)[0]), ("nicosia", "agia fyla"))

    def test_unmatched_reasons_are_kept(self):
        self.assertEqual(classify("limassol", PLACES)[1], "no_sale_rent_or_type")
        self.assertEqual(classify("flats for rent mars", PLACES)[1], "unknown_words")
        self.assertEqual(classify("flats for rent and sale limassol", PLACES)[1], "both_sale_and_rent")
        self.assertEqual(classify("σπιτια για ενοικιαση", PLACES)[1], "no_place")

    def test_target_slug_drops_dots(self):
        self.assertEqual(slugify("ag. antonios"), "ag-antonios")


def seed(db, period, rows):
    """rows: (query, impressions, position, page path or None)."""
    queries = [{"keys": [q], "impressions": i, "clicks": 0, "position": p} for q, i, p, _ in rows]
    pages = [{"keys": [q, SITE + page], "impressions": i, "clicks": 0, "position": p} for q, i, p, page in rows if page]
    save_period(db, AREAS, period, queries, pages, sum(r[1] for r in rows), False)


P1 = {"startDate": "2026-10-23", "endDate": "2026-11-19"}
P2 = {"startDate": "2026-11-20", "endDate": "2026-12-17"}


class ReportTests(unittest.TestCase):
    def setUp(self):
        self.db = connect(tempfile.mkdtemp())

    def test_share_is_impression_weighted_and_wrong_page_flagged(self):
        seed(self.db, P2, [("flats for rent limassol", 90, 1.2, "/en/to-rent/flats/limassol/all?page=2"),
                           ("houses for sale limassol", 10, 6.0, "/el/for-sale/houses/limassol/all"),
                           ("spitakimou", 500, 1.0, None)])
        report = build_report(self.db, city="limassol")
        self.assertEqual(report["overall"]["impressions"], 100)
        self.assertEqual(report["overall"]["first"]["share"], 0.9)
        self.assertEqual(report["overall"]["top10"]["share"], 1.0)
        self.assertEqual([s["wrong_page"] for s in report["lost"]], [True])
        self.assertEqual(report["unmatched"], [])  # city views exclude site-wide figures
        self.assertIsNone(report["site_impressions"])
        whole = build_report(self.db)
        self.assertEqual(whole["unmatched"][0]["reason"], "no_sale_rent_or_type")
        keys = {(t["sale"], t["ptype"], t["lang"], t["area"]) for t in report["not_ranking"]}
        self.assertNotIn(("rent", "flats", "en", "all"), keys)
        self.assertIn(("rent", "flats", "el", "all"), keys)

    def test_templates_for_same_named_areas_in_two_cities_are_both_kept(self):
        refresh_searches(self.db, AREAS)
        rows = self.db.execute("SELECT city FROM searches WHERE source='template' AND text='flats for sale Agia Fyla'").fetchall()
        self.assertEqual(sorted(rows), [("limassol",), ("nicosia",)])

    def test_matching_changes_apply_to_stored_queries(self):
        seed(self.db, P2, [("flats for rent latsia", 30, 4.0, "/en/to-rent/flats/nicosia/latsia")])
        smaller = [a for a in AREAS if a["area"] != "latsia"]
        refresh_searches(self.db, smaller)
        self.assertEqual(build_report(self.db)["overall"]["searches"], 0)
        refresh_searches(self.db, AREAS)
        self.assertEqual(build_report(self.db)["overall"]["searches"], 1)

    def test_phase_one_database_is_migrated(self):
        root = tempfile.mkdtemp()
        old = sqlite3.connect(root + "/seo_tracker.sqlite")
        old.executescript("""
CREATE TABLE searches (id INTEGER PRIMARY KEY, text TEXT NOT NULL, source TEXT NOT NULL, lang TEXT NOT NULL, sale TEXT NOT NULL,
  ptype TEXT NOT NULL, city TEXT NOT NULL, area TEXT NOT NULL, target TEXT NOT NULL, UNIQUE(source, text));
CREATE TABLE sc_metrics (search_id INTEGER NOT NULL, start TEXT NOT NULL, end TEXT NOT NULL, impressions INTEGER NOT NULL,
  clicks INTEGER NOT NULL, position REAL NOT NULL, top_page TEXT, top_page_impressions INTEGER, PRIMARY KEY (search_id, start, end));
CREATE TABLE sc_unmatched (start TEXT NOT NULL, end TEXT NOT NULL, query TEXT NOT NULL, impressions INTEGER NOT NULL,
  clicks INTEGER NOT NULL, position REAL NOT NULL, reason TEXT NOT NULL, PRIMARY KEY (start, end, query));
CREATE TABLE sc_periods (start TEXT NOT NULL, end TEXT NOT NULL, fetched_at TEXT NOT NULL, site_impressions INTEGER,
  query_rows INTEGER, truncated INTEGER NOT NULL, PRIMARY KEY (start, end));
INSERT INTO searches VALUES (1, 'flats for rent limassol', 'search_console', 'en', 'rent', 'flats', 'limassol', 'all', '/en/to-rent/flats/limassol/all');
INSERT INTO sc_metrics VALUES (1, '2026-11-20', '2026-12-17', 40, 2, 1.1, '/en/to-rent/flats/limassol/all', 40);
INSERT INTO sc_unmatched VALUES ('2026-11-20', '2026-12-17', 'σπιτια λεμεσος', 25, 1, 3.0, 'no_sale_or_rent');
INSERT INTO sc_periods VALUES ('2026-11-20', '2026-12-17', '2026-12-18T00:00:00+00:00', 100, 2, 0);""")
        old.commit()
        old.close()
        db = connect(root)
        refresh_searches(db, AREAS)
        report = build_report(db)
        self.assertEqual(report["overall"]["impressions"], 65)  # the formerly unmatched place + type search now counts
        self.assertFalse(report["won"][0]["wrong_page"])

    def test_alerts_for_lost_first_target_drop_and_changed_page(self):
        seed(self.db, P1, [("flats for rent limassol", 50, 1.1, "/en/to-rent/flats/limassol/all"),
                           ("houses for rent limassol", 40, 4.0, "/en/to-rent/houses/limassol/all")])
        seed(self.db, P2, [("flats for rent limassol", 60, 2.4, "/en/to-rent/flats/limassol/all"),
                           ("houses for rent limassol", 40, 25.0, "/en/to-rent/property/limassol/all")])
        kinds = sorted(k for _, k, _ in seo_tracker.compute_alerts(self.db))
        self.assertEqual(kinds, ["different_page", "lost_first", "target_out_of_top20"])
        seo_tracker.compute_alerts(self.db)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM alerts").fetchone()[0], 3)  # stored once


def capture(query="flats for rent limassol", domains=("bazaraki.com", "spitakimou.com.cy", "index.cy"), **extra):
    results = [{"url": SITE + "/en/to-rent/flats/limassol/all" if d == "spitakimou.com.cy" else f"https://www.{d}/p{i}", "title": f"Result {i}"}
               for i, d in enumerate(domains, 1)]
    return {"v": 1, "query": query, "hl": "en", "url": "https://www.google.com.cy/search?q=x", "route": "fragment",
            "capturedAt": datetime.now(timezone.utc).isoformat(), "results": results, "ads": True, "mapPack": False, "aiOverview": True, **extra}


class CheckTests(unittest.TestCase):
    def setUp(self):
        self.db = connect(tempfile.mkdtemp())
        seed(self.db, P1, [("flats for rent limassol", 50, 1.1, "/en/to-rent/flats/limassol/all"),
                           ("houses for sale limassol", 30, 3.0, "/en/for-sale/houses/limassol/all")])
        seed(self.db, P2, [("flats for rent limassol", 60, 2.4, "/en/to-rent/flats/limassol/all"),
                           ("houses for sale limassol", 30, 7.0, "/en/for-sale/houses/limassol/all"),
                           ("flats for sale limassol", 20, 1.0, "/en/for-sale/flats/limassol/all")])

    def test_monthly_list_has_drops_controls_and_losses_once(self):
        month, size = seo_check.ensure_checklist(self.db, today=date(2026, 12, 19))
        self.assertEqual((month, size), ("2026-12", 3))
        reasons = {i["text"]: i["reason"] for i in seo_check.checklist(self.db)["items"]}
        self.assertEqual(reasons, {"flats for rent limassol": "dropped", "houses for sale limassol": "dropped", "flats for sale limassol": "control"})
        self.assertEqual(seo_check.ensure_checklist(self.db, today=date(2026, 12, 25)), ("2026-12", 3))
        self.assertIn("hl=en", seo_check.checklist(self.db)["items"][0]["google"])

    def test_capture_is_validated_and_matched(self):
        saved = seo_check.save_capture(self.db, capture(), AREAS)
        self.assertEqual((saved["winner"], saved["ourPosition"]), ("bazaraki.com", 2))
        self.assertIsNotNone(saved["searchId"])
        sites = [r["site"] for r in seo_check.capture_results(self.db, saved["id"])]
        self.assertEqual(sites, ["Bazaraki", "spitakimou", "Index.cy"])
        for bad in (capture(results=[]), capture(url="https://evil.example/search?q=x"), capture(v=2),
                    capture(capturedAt="2025-01-01T00:00:00Z"), capture(domains=("spitakimou.com.cy", "spitakimou.com.cy", "b.com"))):
            with self.assertRaises(seo_check.CaptureError):
                seo_check.save_capture(self.db, bad, AREAS)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM captures").fetchone()[0], 1)  # nothing half-saved

    def test_approximate_addresses_from_signed_out_pages(self):
        payload = capture(domains=("bazaraki.com", "bazaraki.com", "spitogatos.gr", "spitakimou.com.cy"))
        for r in payload["results"]:
            r["approx"] = True
        payload["results"][0]["url"] = payload["results"][1]["url"] = "https://www.bazaraki.com/"
        payload["results"][3]["url"] = SITE + "/en/to-rent/flats"  # Google cut the address line short
        saved = seo_check.save_capture(self.db, payload, AREAS)
        results = seo_check.capture_results(self.db, saved["id"])
        self.assertEqual([r["site"] for r in results], ["Bazaraki", "Bazaraki", "Spitogatos", "spitakimou"])
        fetched = []
        seo_check.diagnose(self.db, fetch=lambda url, own=False: fetched.append(url) or {"status": "ok", "listings": 1}, inspect=lambda urls: {})
        cause, = self.db.execute("SELECT cause FROM diagnoses").fetchone()
        self.assertEqual(cause, "page_quality")  # our shortened address is consistent with the target, so not a wrong page
        self.assertEqual(fetched, [SITE + "/en/to-rent/flats/limassol/all"])  # the approximate winner is not fetched
        self.assertTrue(seo_check.shows_target({"url": SITE + "/en/to-rent", "approx": 1}, ["/en/to-rent/flats/limassol/all"]))
        self.assertFalse(seo_check.shows_target({"url": SITE + "/el/to-rent", "approx": 1}, ["/en/to-rent/flats/limassol/all"]))
        self.assertTrue(seo_check.shows_target({"url": SITE + "/limassol/ypsonas", "approx": 1}, ["/el/for-sale/houses/limassol/ypsonas"]))
        self.assertFalse(seo_check.shows_target({"url": SITE + "/limassol/ypsonas", "approx": 1}, ["/el/for-sale/houses/limassol/all"]))

    def test_page_facts_reads_listing_counts(self):
        facts = seo_check.page_facts('<title>Flats | X</title><h1>Flats in Limassol</h1><p>1.234 αποτελέσματα</p>'
                                     '<link hreflang="el"><script type="application/ld+json">{"@type":"ItemList"}</script>')
        self.assertEqual((facts["title"], facts["h1"], facts["listings"], facts["hreflang"], facts["schema_types"]),
                         ("Flats | X", "Flats in Limassol", 1234, 1, "ItemList"))

    def test_diagnosis_causes(self):
        def fetch(listings):
            return lambda url, own=False: {"status": "ok", "title": "t", "listings": listings[own], "words": 100}
        cases = [
            (capture(), fetch({False: 900, True: 100}), "supply_gap"),
            (capture(), fetch({False: 120, True: 100}), "page_quality"),
            (capture(domains=("bazaraki.com", "index.cy", "home.cy")), fetch({False: 1, True: 1}), "not_ranking"),
            (capture(domains=("bazaraki.com", "index.cy", "x.com", "y.com", "z.com", "spitakimou.com.cy")), fetch({False: 1, True: 1}), "unclear"),
        ]
        for payload, fetcher, cause in cases:
            self.db.execute("DELETE FROM capture_results")
            self.db.execute("DELETE FROM diagnoses")
            self.db.execute("DELETE FROM captures")
            seo_check.save_capture(self.db, payload, AREAS)
            result = seo_check.diagnose(self.db, fetch=fetcher, inspect=lambda urls: {u: {"verdict": "NEUTRAL", "coverage": "Crawled - currently not indexed",
                                                                                        "indexing": None, "last_crawl": None, "google_canonical": None, "error": None} for u in urls})
            self.assertEqual(result["causes"][cause], 1, cause)
        detail = self.db.execute("SELECT detail FROM diagnoses").fetchone()[0]
        self.assertIn("outside", detail)

    def test_wrong_page_and_blocked_fallback(self):
        payload = capture()
        payload["results"][1]["url"] = SITE + "/el/to-rent/flats/limassol/all"
        seo_check.save_capture(self.db, payload, AREAS)
        seo_check.diagnose(self.db, fetch=lambda url, own=False: {"status": "blocked (403)"}, inspect=lambda urls: {})
        cause, = self.db.execute("SELECT cause FROM diagnoses").fetchone()
        self.assertEqual(cause, "wrong_page")
        title, = self.db.execute("SELECT title FROM page_checks WHERE role='winner'").fetchone()
        self.assertEqual(title, "Result 1")  # the captured title stands in for a blocked page

    def test_actions_baseline_review_and_owner_only_states(self):
        action = seo_check.add_action(self.db, {"title": "Rewrite the Limassol rent title", "detail": "Lead with the Greek wording people use.",
                                                "kind": "website", "searches": ["flats for rent limassol"]}, today=date(2026, 12, 19))
        self.assertEqual(action["review_date"], "2027-01-16")
        with self.assertRaises(ValueError):
            seo_check.decide_action(self.db, action["id"], "done")  # must be approved first
        seo_check.decide_action(self.db, action["id"], "approved")
        self.assertEqual(seo_check.review_due(self.db, today=date(2027, 1, 15)), 0)
        self.assertEqual(seo_check.review_due(self.db, today=date(2027, 1, 16)), 1)
        target = seo_check.actions_list(self.db)[0]["targets"][0]
        self.assertEqual((target["baseline_position"], target["position"]), (2.4, 2.4))
        with self.assertRaises(ValueError):
            seo_check.add_action(self.db, {"title": "x", "detail": "y", "kind": "other", "searches": []})


if __name__ == "__main__":
    unittest.main()
