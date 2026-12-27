import unittest
import market_report
from market_report import analyse, area_ranking, clean, summary

EXPORTED = "2026-12-21T10:00:00Z"


def listing(n, sale_type="sale", kind="flats", city="limassol", area="neapolis", price=300000, size=100, agency="a", plot=""):
    return {"listing_id": f"l{n}", "agency_key": agency, "sale_type": sale_type, "property_type": kind, "city": city,
            "area": area, "price_eur": str(price), "size_m2": str(size), "plot_size_m2": plot, "bedrooms": "2",
            "created_at": "2026-10-01T00:00:00Z", "exported_at": EXPORTED}


class CleanTest(unittest.TestCase):
    def test_removes_obvious_errors_and_counts_each_reason(self):
        rows = [listing(1), listing(2, price=0), listing(3, price=650), listing(4, sale_type="rent", price=1_000_000),
                listing(5, sale_type="rent", price=50), listing(6, city="athens"), listing(7, city="Not provided")]
        kept, excluded = clean(rows)
        self.assertEqual([row["listing_id"] for row in kept], ["l1"])
        self.assertEqual(excluded["no price or price of zero"], 1)
        self.assertEqual(excluded["sale price below €5,000"], 1)
        self.assertEqual(excluded["monthly rent below €100 or above €100,000"], 2)
        self.assertEqual(excluded["location outside Cyprus or not provided"], 2)

    def test_same_property_from_two_agencies_counts_once_but_identical_units_from_one_agency_stay(self):
        rows = [listing(1, agency="a"), listing(2, agency="a"), listing(3, agency="b")]
        kept, excluded = clean(rows)
        self.assertEqual([row["listing_id"] for row in kept], ["l1", "l2"])
        self.assertEqual(excluded["same property listed by another agency"], 1)

    def test_null_area_is_blank(self):
        kept, _ = clean([listing(1, area="NULL")])
        self.assertEqual(kept[0]["area"], "")


class SummaryTest(unittest.TestCase):
    def test_withholds_figures_below_ten_listings(self):
        rows, _ = clean([listing(n) for n in range(9)])
        stats = summary(rows)
        self.assertEqual(stats["listings"], 9)
        self.assertIsNone(stats["median_price"])
        self.assertIsNone(stats["median_price_per_m2"])

    def test_price_per_m2_is_the_median_of_each_listings_rate_and_skips_bad_sizes(self):
        rows, _ = clean([listing(n, price=100000 * (n + 1), size=100) for n in range(10)] + [listing(10, price=295000, size=101000)])
        stats = summary(rows)
        self.assertEqual(stats["listings"], 11)
        self.assertEqual(stats["listings_with_size"], 10)
        self.assertEqual(stats["median_price_per_m2"], 5500.0)

    def test_land_is_published_only_with_plot_sizes(self):
        without, _ = clean([listing(n, kind="land", size=0) for n in range(12)])
        self.assertIsNone(summary(without)["median_price"])
        with_plots, _ = clean([listing(n, kind="land", size=0, plot=1000) for n in range(12)])
        self.assertEqual(summary(with_plots)["median_price"], 300000)
        self.assertEqual(summary(with_plots)["median_price_per_m2"], 300.0)


class AreaRankingTest(unittest.TestCase):
    def areas(self, count, agencies=("a", "b")):
        rows = []
        for index in range(count):
            for n in range(10):
                rows.append(listing(index * 100 + n, sale_type="rent", area=f"area {index}", price=1000 + index * 10 + n, agency=agencies[n % len(agencies)]))
        return clean(rows)[0]

    def test_single_agency_areas_never_qualify_and_the_ranking_is_held(self):
        ranking = area_ranking(self.areas(12, agencies=("a",)))
        self.assertEqual(ranking["mode"], "held")
        self.assertEqual(ranking["areas_qualifying"], 0)
        self.assertEqual(ranking["areas_with_enough_listings"], 12)

    def test_fewer_than_twenty_areas_give_one_list_and_twenty_give_two(self):
        self.assertEqual(area_ranking(self.areas(12))["mode"], "single_ranking")
        ranking = area_ranking(self.areas(20))
        self.assertEqual(ranking["mode"], "top_and_bottom")
        self.assertEqual(ranking["most_expensive"][0]["area"], "area 19")
        self.assertEqual(ranking["least_expensive"][0]["area"], "area 0")


class AnalyseTest(unittest.TestCase):
    def test_reports_counts_and_agency_spread(self):
        result = analyse([listing(n, price=300000 + n, agency="a" if n < 8 else "b") for n in range(10)])
        self.assertEqual(result["rows_analysed"], 10)
        self.assertEqual(result["by_type"]["sale/flats"]["agencies"], 2)
        self.assertEqual(result["by_type"]["sale/flats"]["largest_agency_share"], 0.8)
        self.assertEqual(result["min_listings"], market_report.MIN_LISTINGS)


if __name__ == "__main__":
    unittest.main()
