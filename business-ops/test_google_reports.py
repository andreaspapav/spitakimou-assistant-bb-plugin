import unittest
from datetime import date
from types import SimpleNamespace

from google_reports import GoogleReadError, comparison_periods, discover, get_json, analytics_report, search_report


class GoogleReportsTests(unittest.TestCase):
    def test_comparison_windows_are_28_days_even_across_year_boundary(self):
        periods = comparison_periods(date(2026, 1, 5))
        for period in periods.values():
            self.assertEqual((date.fromisoformat(period['endDate'])-date.fromisoformat(period['startDate'])).days, 27)
        self.assertEqual(periods['current']['endDate'], '2026-01-02')
        self.assertEqual((date.fromisoformat(periods['current']['startDate'])-date.fromisoformat(periods['previous']['endDate'])).days, 1)

    def test_read_queries_keep_final_data_and_current_hostname_filter(self):
        calls = []
        def post(url, **kwargs):
            calls.append((url, kwargs['json']))
            return SimpleNamespace(ok=True, json=lambda: {})
        session = SimpleNamespace(post=post)
        period = {'startDate': '2026-01-01', 'endDate': '2026-01-28'}
        search_report(session, 'sc-domain:spitakimou.com.cy', period)
        analytics_report(session, 'properties/123', period, hosts=['www.spitakimou.com.cy'])
        self.assertEqual(calls[0][1]['dataState'], 'final')
        self.assertEqual(calls[0][1]['dimensions'], [])  # Totals are separate from query rows.
        self.assertEqual(calls[1][1]['dimensionFilter']['filter']['inListFilter']['values'], ['www.spitakimou.com.cy'])
        with self.assertRaises(GoogleReadError):
            analytics_report(session, 'https://other-host/123', period)

    def test_discovery_includes_all_property_pages(self):
        data = iter([
            {"siteEntry": [{"siteUrl": "sc-domain:spitakimou.com.cy", "permissionLevel": "siteOwner"}]},
            {"accountSummaries": [{"account": "accounts/1", "propertySummaries": [{"property": "properties/1"}]}], "nextPageToken": "second"},
            {"accountSummaries": [{"account": "accounts/2", "propertySummaries": [{"property": "properties/2"}]}]},
        ])
        session = SimpleNamespace(get=lambda *args, **kwargs: SimpleNamespace(ok=True, json=lambda: next(data)))
        report = discover(session)
        self.assertEqual(len(report["analytics"]), 2)
        self.assertEqual(report["search_console"][0]["site_url"], "sc-domain:spitakimou.com.cy")

    def test_permissions_error_does_not_become_empty_data_or_expose_message(self):
        response = SimpleNamespace(ok=False, status_code=403,
                                   json=lambda: {"error": {"status": "PERMISSION_DENIED", "message": "secret-response"}})
        with self.assertRaises(GoogleReadError) as raised:
            get_json(SimpleNamespace(get=lambda *args, **kwargs: response), "unused", "Analytics")
        self.assertIn("403 PERMISSION_DENIED", str(raised.exception))
        self.assertNotIn("secret-response", str(raised.exception))

    def test_token_refresh_exception_is_not_exposed(self):
        def fail(*args, **kwargs):
            raise RuntimeError("secret-refresh-response")
        with self.assertRaises(GoogleReadError) as raised:
            get_json(SimpleNamespace(get=fail), "unused", "Analytics")
        self.assertNotIn("secret-refresh-response", str(raised.exception))


if __name__ == "__main__":
    unittest.main()
