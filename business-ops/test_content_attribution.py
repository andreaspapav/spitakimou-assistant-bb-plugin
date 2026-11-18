"""Synthetic GA response fixtures; no live credentials or business results."""
import unittest
from unittest.mock import patch
from datetime import datetime, timezone
from content_attribution import content_report


class AttributionTests(unittest.TestCase):
    def setUp(self):
        self.config = {'google_reporting': {'analytics_property': 'properties/123',
                                           'analytics_hostnames': ['www.spitakimou.com.cy']}}

    @patch('content_attribution.post_json')
    def test_tags_and_missing_enquiry_validation(self, call):
        call.return_value = {'rows': [], 'rowCount': 0}
        result = content_report(None, self.config, datetime(2026, 11, 18, tzinfo=timezone.utc))
        self.assertEqual(result['rows'], [])
        self.assertIsNone(result['validatedEnquiries'])
        self.assertEqual(result['endDate'], '2026-11-15')
        query = call.call_args.args[3]
        self.assertEqual(query['dimensions'], [{'name': 'sessionManualAdContent'}])
        self.assertEqual(query['metrics'], [{'name': 'sessions'}])
        self.assertIn('organic_social', str(query['dimensionFilter']))

    @patch('content_attribution.post_json')
    def test_thresholded_values_remain_unavailable(self, call):
        call.return_value = {'metadata': {'subjectToThresholding': True}, 'rows': [
            {'dimensionValues': [{'value': '12345678-1234-1234-1234-123456789abc'}],
             'metricValues': [{'value': '0'}]}]}
        result = content_report(None, self.config)
        self.assertEqual(result['state'], 'partial')
        self.assertIsNone(result['rows'][0]['sessions'])

    @patch('content_attribution.post_json')
    def test_real_zero_is_preserved_only_when_returned(self, call):
        call.return_value = {'rows': [
            {'dimensionValues': [{'value': '12345678-1234-1234-1234-123456789abc'}],
             'metricValues': [{'value': '0'}]}]}
        self.assertEqual(content_report(None, self.config)['rows'][0]['sessions'], 0)


if __name__ == '__main__':
    unittest.main()
