"""Deterministic SEO summaries; missing observations never become zero."""
import json
import os
from pathlib import Path
import shutil
import subprocess


def ga_rows(report):
    dimensions = [h['name'] for h in report.get('dimensionHeaders', [])]
    metrics = [h['name'] for h in report.get('metricHeaders', [])]
    return [{**dict(zip(dimensions, [v['value'] for v in row.get('dimensionValues', [])])),
             **dict(zip(metrics, [float(v['value']) for v in row.get('metricValues', [])]))}
            for row in report.get('rows', [])]


def ga_value(report, metric, dimension=None, value=None):
    for row in ga_rows(report):
        if dimension is None or row.get(dimension) == value:
            return row.get(metric)
    return None


def change(current, previous):
    if current is None or previous is None or previous == 0:
        return 'not comparable'
    return f'{(current / previous - 1) * 100:+.1f}%'


def number(value):
    return 'not available' if value is None else f'{value:,.0f}'


def search_totals(report):
    rows = report.get('rows', [])
    return rows[0] if rows else {}


def summary(report):
    sc = report['search_console']; ga = report['analytics']
    current = search_totals(sc['current']['totals']); previous = search_totals(sc['previous']['totals'])
    complete = all(len(sc[n]['daily'].get('rows', [])) == 28 for n in ('current', 'previous'))
    click_change = change(current.get('clicks'), previous.get('clicks')) if complete else 'coverage incomplete'
    organic = [ga_value(ga[n]['channels'], 'sessions', 'sessionDefaultChannelGroup', 'Organic Search') for n in ('current', 'previous')]
    viewing = [ga_value(ga[n]['events'], 'eventCount', 'eventName', 'viewing_request') for n in ('current', 'previous')]
    periods = report['periods']
    lines = ['# Spitakimou Google performance', '', f"Updated: {report['generated_at']}", '',
             f"Current: {periods['current']['startDate']}–{periods['current']['endDate']}; previous: {periods['previous']['startDate']}–{periods['previous']['endDate']} (28 days each).", '',
             '| Metric | Previous | Current | Change |', '| --- | ---: | ---: | ---: |']
    for label, key in [('Google Search clicks', 'clicks'), ('Google Search impressions', 'impressions')]:
        a, b = current.get(key), previous.get(key)
        lines.append(f'| {label} | {number(b)} | {number(a)} | {change(a,b) if complete else "coverage incomplete"} |')
    for label, key in [('Search CTR', 'ctr'), ('Average search position', 'position')]:
        def fmt(data):
            value = data.get(key)
            return 'not available' if value is None else (f'{value*100:.2f}%' if key == 'ctr' else f'{value:.2f}')
        lines.append(f'| {label} | {fmt(previous)} | {fmt(current)} | See interpretation |')
    for label, a, b in [('All GA sessions', ga_value(ga['current']['totals'], 'sessions'), ga_value(ga['previous']['totals'], 'sessions')),
                        ('Organic Search sessions (all engines)', *organic), ('Recorded viewing_request events', *viewing)]:
        lines.append(f'| {label} | {number(b)} | {number(a)} | {change(a,b)} |')
    lines += ['', 'Search totals come from separate aggregate requests, never sums of the limited query/page tables. Lower average position is generally better, but changes in the mix of searches affect it.', '',
              f"Search Console returned observations for {len(sc['current']['daily'].get('rows', []))}/28 current days and {len(sc['previous']['daily'].get('rows', []))}/28 previous days. Missing days are not assumed zero.", '',
              '## What to investigate next', '']
    configured = {x.get('eventName') for x in ga['configured_key_events'].get('keyEvents', [])}
    if any(x is not None for x in viewing) and 'viewing_request' not in configured:
        lines += ['1. Validate what `viewing_request` fires on, then consider marking the verified completed-enquiry event as a GA key event. It currently records activity without contributing to key-event totals. Event counts are not verified enquiries, paying customers, or revenue.']
    else:
        lines += ['1. Review whether configured GA key events measure completed property enquiries and agency sign-ups, and validate their firing conditions.']
    lines += ['2. Compare Google Search trends with GA Google organic acquisition, tracking changes and the actual searches/pages. Clicks and sessions use different definitions and timezone boundaries; opposite trends require investigation before attributing a cause.',
              '3. Review the candidate pages below for search intent, relevant inventory, internal links and snippets. These are rule-based candidates, not diagnoses or promises of ranking gains.', '',
              '## Page candidates', '', '| Page | Clicks | Impressions | CTR | Avg. position |', '| --- | ---: | ---: | ---: | ---: |']
    candidates = sorted((x for x in sc['current']['pages'].get('rows', [])
                         if x['impressions'] >= 100 and 5 <= x['position'] <= 20 and x['ctr'] < .03),
                        key=lambda x: x['impressions'], reverse=True)[:5]
    for row in candidates:
        url = row['keys'][0]
        lines.append(f"| [{url.split('.com.cy')[-1]}]({url}) | {row['clicks']} | {row['impressions']} | {row['ctr']*100:.2f}% | {row['position']:.2f} |")
    if not candidates:
        lines.append('| No matching candidates in returned rows | — | — | — | — |')
    lines += ['', '## GA acquisition details', '', '| Source / medium | Current sessions |', '| --- | ---: |']
    for row in ga_rows(ga['current'].get('sources', {}))[:10]:
        lines.append(f"| {row['sessionSourceMedium']} | {number(row['sessions'])} |")
    lines += ['', 'Configured key events: ' + (', '.join(sorted(configured)) or 'none returned') + '.', '',
              '## Scope and limits', '', *['- ' + text for text in report['limitations']],
              '- Traffic is filtered to the confirmed website hostnames in GA. Search Console uses the whole domain property.',
              '- The raw JSON includes API thresholding/sampling metadata when returned. Candidate rows may be truncated; they are not a complete crawl.',
              '- No account settings or website code were changed. No Ahrefs backlink/competitor database or universal SEO score is supplied.', '']
    body = f"Google clicks {number(current.get('clicks'))} ({click_change}); organic sessions {number(organic[0])} ({change(*organic)}). Open Spitakimou dashboard in BB."
    return '\n'.join(lines), body


def send_once(root, config, key, title, body):
    """Retry on failed mobile acceptance; suppress successful repeats."""
    state_path = root / 'reports' / 'google-notifications.json'
    state = json.loads(state_path.read_text()) if state_path.exists() else {}
    if state.get('last_key') == key:
        return {'mobile_accepted': True, 'duplicate_suppressed': True}
    executable = os.environ.get('BB_CLI') or shutil.which('bb')
    if not executable:
        return {'mobile_accepted': False}
    try:
        command = [executable, 'push-notifications', 'send', '--title', title, '--body', body[:180], '--json']
        if config.get('notification_destination') != 'dashboard':
            command.extend(['--thread', config['thread']])
        result = subprocess.run(command, text=True, capture_output=True, timeout=30)
        response = json.loads(result.stdout)
        channels = response.get('channels', response.get('result', {}).get('channels', []))
        accepted = result.returncode == 0 and 'mobile' in channels
    except (OSError, ValueError, subprocess.TimeoutExpired):
        accepted = False; channels = []
    if accepted:
        state_path.write_text(json.dumps({'last_key': key})+'\n')
    return {'mobile_accepted': accepted, 'channels': channels}
