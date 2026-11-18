"""Read-only content UTM attribution using the existing Google transport.

No Google settings or website instrumentation writes. Key events are not
reported as validated enquiries. Unknown/thresholded data is not zero.
"""
import argparse
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
import re
from google_reports import authenticated_session, post_json, GoogleReadError


def content_report(session, config, now=None):
    now = now or datetime.now(timezone.utc)
    selected = config['google_reporting']
    prop = selected['analytics_property']
    if not re.fullmatch(r'properties/[0-9]+', prop):
        raise GoogleReadError('Invalid Analytics property')
    end = (now-timedelta(days=3)).date().isoformat()
    start = (now-timedelta(days=87)).date().isoformat()
    filters = [
        {'filter': {'fieldName': field, 'stringFilter': {'matchType': 'EXACT', 'value': value}}}
        for field, value in [('sessionManualCampaignName', 'spitakimou_weekly'),
                             ('sessionManualSource', 'social'), ('sessionManualMedium', 'organic_social')]
    ]
    filters.append({'filter': {'fieldName': 'hostName', 'inListFilter': {'values': selected['analytics_hostnames']}}})
    result = post_json(session, f'https://analyticsdata.googleapis.com/v1beta/{prop}:runReport',
                       'Content campaign sessions', {
        'dateRanges': [{'startDate': start, 'endDate': end}],
        'dimensions': [{'name': 'sessionManualAdContent'}],
        'metrics': [{'name': 'sessions'}],
        'dimensionFilter': {'andGroup': {'expressions': filters}}, 'limit': 1000})
    metadata = result.get('metadata', {})
    restricted = bool(metadata.get('subjectToThresholding') or metadata.get('dataLossFromOtherRow')
                      or metadata.get('samplingMetadatas') or result.get('rowCount', 0) > 1000)
    rows = []
    for row in result.get('rows', []):
        content_id = row.get('dimensionValues', [{}])[0].get('value', '')
        value = row.get('metricValues', [{}])[0].get('value')
        if re.fullmatch(r'[0-9a-f-]{36}', content_id):
            rows.append({'contentId': content_id,
                         'sessions': int(value) if value is not None and str(value).isdigit() and not restricted else None})
    return {'state': 'partial' if restricted else 'success', 'observedAt': now.isoformat(),
            'startDate': start, 'endDate': end, 'rows': rows,
            'validatedEnquiries': None,
            'limitations': ['Tagged-link sessions across both networks; no platform split.',
                            'Three-day reporting buffer. Missing rows are unavailable, not evidence of zero.',
                            'Shared profile links cannot establish per-post attribution.',
                            'No enquiry event has been validated against a completed enquiry; no conversions claimed.']
                            + (['Thresholding, sampling or row limits affect this response.'] if restricted else [])}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', required=True, type=Path)
    args = parser.parse_args()
    try:
        config = json.loads((args.root/'config.json').read_text())
        with authenticated_session(args.root) as session:
            result = content_report(session, config)
    except (GoogleReadError, OSError, KeyError, ValueError):
        result = {'state': 'failed', 'error': 'Google content attribution read failed; check the existing connection.'}
    print(json.dumps(result))
    return 1 if result['state'] == 'failed' else 0


if __name__ == '__main__':
    raise SystemExit(main())
