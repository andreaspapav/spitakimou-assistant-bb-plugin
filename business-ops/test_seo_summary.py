import unittest
from seo_summary import change, ga_value


class SummaryTests(unittest.TestCase):
    def test_missing_and_zero_baseline_are_not_claimed_as_growth(self):
        self.assertEqual(change(None, 10), 'not comparable')
        self.assertEqual(change(10, None), 'not comparable')
        self.assertEqual(change(10, 0), 'not comparable')
        self.assertEqual(change(0, 10), '-100.0%')

    def test_empty_and_explicit_zero_reports_stay_distinct(self):
        self.assertIsNone(ga_value({}, 'sessions'))
        self.assertEqual(ga_value({'metricHeaders': [{'name': 'sessions'}],
                                  'rows': [{'metricValues': [{'value': '0'}]}]}, 'sessions'), 0)


if __name__ == '__main__':
    unittest.main()
