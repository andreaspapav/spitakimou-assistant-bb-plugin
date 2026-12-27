"""Read-only Google property discovery after the owner completes OAuth.

No token, client secret, raw authorization response, or refresh exception is
printed. A service error remains an error, never an empty performance report.
"""
import argparse
from contextlib import contextmanager
import fcntl
import json
import os
from pathlib import Path
import re
from datetime import datetime, timedelta, timezone
from urllib.parse import quote
from zoneinfo import ZoneInfo

from google.auth.transport.requests import AuthorizedSession
from google.oauth2.credentials import Credentials
from google_oauth import SCOPES, private_write


class GoogleReadError(Exception):
    pass


def request_json(session, method, url, label, **kwargs):
    try:
        response = getattr(session, method)(url, timeout=30, **kwargs)
    except Exception:
        raise GoogleReadError(label + ": request or token refresh failed; authorization may need renewal") from None
    if not response.ok:
        try:
            reason = response.json().get("error", {}).get("status", "REQUEST_FAILED")
            if not re.fullmatch("[A-Z_]+", reason):
                reason = "REQUEST_FAILED"
        except (ValueError, AttributeError, TypeError):
            reason = "REQUEST_FAILED"
        raise GoogleReadError(f"{label}: HTTP {response.status_code} {reason}")
    try:
        payload = response.json()
        if not isinstance(payload, dict):
            raise ValueError()
        return payload
    except ValueError:
        raise GoogleReadError(label + ": invalid JSON response") from None


def get_json(session, url, label, params=None):
    return request_json(session, "get", url, label, params=params)


def post_json(session, url, label, payload):
    # POST is used only for read-only endpoints: the report queries and URL Inspection.
    return request_json(session, "post", url, label, json=payload)


def discover(session):
    # Endpoint inventory is fixed; no user-supplied URL receives credentials.
    sites = get_json(session, "https://www.googleapis.com/webmasters/v3/sites", "Search Console")
    properties = []
    page_token = None
    seen = set()
    while True:
        parameters = {"pageSize": 200}
        if page_token:
            parameters["pageToken"] = page_token
        data = get_json(session, "https://analyticsadmin.googleapis.com/v1beta/accountSummaries",
                        "Analytics Admin", parameters)
        for account in data.get("accountSummaries", []):
            for prop in account.get("propertySummaries", []):
                properties.append({"property": prop.get("property"), "display_name": prop.get("displayName"),
                                   "account": account.get("account"), "account_name": account.get("displayName")})
        page_token = data.get("nextPageToken")
        if not page_token:
            break
        if page_token in seen or len(seen) >= 100:
            raise GoogleReadError("Analytics Admin: pagination did not finish")
        seen.add(page_token)
    return {"search_console": [{"site_url": item.get("siteUrl"), "permission": item.get("permissionLevel")}
                               for item in sites.get("siteEntry", [])], "analytics": properties}


def comparison_periods(today):
    """Two non-overlapping 28-day periods, with a three-day reporting buffer."""
    end = today - timedelta(days=3)
    start = end - timedelta(days=27)
    return {"current": {"startDate": start.isoformat(), "endDate": end.isoformat()},
            "previous": {"startDate": (start-timedelta(days=28)).isoformat(),
                         "endDate": (start-timedelta(days=1)).isoformat()}}


def search_report(session, site, period, dimensions=(), limit=1000):
    url = "https://www.googleapis.com/webmasters/v3/sites/" + quote(site, safe="") + "/searchAnalytics/query"
    return post_json(session, url, "Search Console report",
                     {**period, "type": "web", "dataState": "final",
                      "dimensions": list(dimensions), "rowLimit": limit})


def analytics_report(session, property_id, period, dimensions=(), metrics=("sessions",), hosts=None, limit=250):
    if not re.fullmatch(r"properties/[0-9]+", property_id):
        raise GoogleReadError("Invalid Analytics property identifier")
    payload = {"dateRanges": [period], "dimensions": [{"name": d} for d in dimensions],
               "metrics": [{"name": m} for m in metrics], "limit": limit}
    if hosts:
        payload["dimensionFilter"] = {"filter": {"fieldName": "hostName",
                                               "inListFilter": {"values": hosts}}}
    if dimensions:
        payload["orderBys"] = [{"metric": {"metricName": metrics[0]}, "desc": True}]
    return post_json(session, "https://analyticsdata.googleapis.com/v1beta/" + property_id + ":runReport",
                     "Analytics report", payload)


def baseline(session, config, now=None):
    now = now or datetime.now(timezone.utc)
    selected = config["google_reporting"]
    # Use the earlier of both local dates so the buffer holds in both systems.
    today = min(now.astimezone(ZoneInfo("America/Los_Angeles")).date(),
                now.astimezone(ZoneInfo(selected["analytics_timezone"])).date())
    periods = comparison_periods(today)
    site = selected["search_console_site"]
    prop = selected["analytics_property"]
    hosts = selected["analytics_hostnames"]
    result = {"generated_at": now.isoformat(), "properties": selected, "periods": periods,
              "limitations": ["Search Console web search only; final data with a three-day buffer.",
                               "Date rows without observations are omitted by Google; missing rows are not assumed zero.",
                               "Query and page reports contain top rows and may omit anonymized/long-tail data.",
                               "Search Console dates use Pacific time; Analytics uses the property's timezone.",
                               "Key events reflect existing GA configuration, not verified enquiries or revenue."],
              "search_console": {}, "analytics": {}}
    for name, period in periods.items():
        result["search_console"][name] = {
            "totals": search_report(session, site, period),
            "daily": search_report(session, site, period, ["date"]),
            "queries": search_report(session, site, period, ["query"]),
            "pages": search_report(session, site, period, ["page"]),
            "countries": search_report(session, site, period, ["country"]),
            "devices": search_report(session, site, period, ["device"])}
        result["analytics"][name] = {
            "totals": analytics_report(session, prop, period, metrics=("sessions", "totalUsers", "engagedSessions", "keyEvents"), hosts=hosts),
            "channels": analytics_report(session, prop, period, ["sessionDefaultChannelGroup"], ("sessions", "engagedSessions", "keyEvents"), hosts),
            "sources": analytics_report(session, prop, period, ["sessionSourceMedium"], ("sessions", "engagedSessions"), hosts),
            "events": analytics_report(session, prop, period, ["eventName"], ("eventCount", "keyEvents"), hosts),
            "landing_pages": analytics_report(session, prop, period, ["landingPagePlusQueryString"], ("sessions", "engagedSessions", "keyEvents"), hosts)}
    result["analytics"]["configured_key_events"] = get_json(
        session, "https://analyticsadmin.googleapis.com/v1beta/" + prop + "/keyEvents", "Analytics key events")
    return result


@contextmanager
def authenticated_session(root):
    private = root / "private"
    token_path = private / "google-token.json"
    if not token_path.exists():
        raise GoogleReadError("Google sign-in has not been completed")
    descriptor = os.open(private / "google-token.lock", os.O_CREAT | os.O_RDWR, 0o600)
    with os.fdopen(descriptor, "w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        try:
            credentials = Credentials.from_authorized_user_info(json.loads(token_path.read_text()), scopes=SCOPES)
        except Exception:
            raise GoogleReadError("Saved Google authorization is unavailable or invalid") from None
        with AuthorizedSession(credentials) as session:
            try:
                yield session
            finally:
                # Retain a refreshed access token without putting it in logs.
                private_write(token_path, credentials.to_json())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["discover", "baseline", "weekly"])
    parser.add_argument("--root", required=True, type=Path)
    args = parser.parse_args()
    root = args.root.resolve()
    reports = root / "reports"
    reports.mkdir(exist_ok=True)
    config = json.loads((root / "config.json").read_text())
    try:
        with authenticated_session(root) as session:
            result = discover(session) if args.command == "discover" else baseline(session, config)
    except GoogleReadError as error:
        if args.command == "weekly":
            from seo_summary import send_once
            status = {"status": "failed", "checked_at": datetime.now(timezone.utc).isoformat(), "error": str(error)}
            status["notification"] = send_once(root, config, "error:" + datetime.now(ZoneInfo(config['timezone'])).date().isoformat(),
                                              "Spitakimou: Google reporting failed", "Google data could not be refreshed. The saved SEO report is older; open BB to investigate or renew access.")
            (reports / "google-status.json").write_text(json.dumps(status, indent=2)+'\n')
        print(json.dumps({"error": str(error)}))
        raise SystemExit(1)
    output = json.dumps(result, indent=2, ensure_ascii=False)
    filename = "google-properties.json" if args.command == "discover" else "google-baseline.json"
    (reports / filename).write_text(output + "\n")
    if args.command == "discover":
        print(output)
    else:
        from seo_summary import summary, send_once
        markdown, body = summary(result)
        (reports / "seo-weekly-latest.md").write_text(markdown)
        end = result['periods']['current']['endDate']
        (reports / (end + "-google.json")).write_text(output + '\n')
        (reports / (end + "-seo.md")).write_text(markdown)
        for pattern in ("????-??-??-google.json", "????-??-??-seo.md"):
            for old in sorted(reports.glob(pattern))[:-90]:
                old.unlink()
        status = {"status": "success", "generated_at": result['generated_at'], "periods": result['periods']}
        if args.command == "weekly":
            status['notification'] = send_once(root, config, 'report:' + end, "Spitakimou: weekly SEO report", body)
        (reports / "google-status.json").write_text(json.dumps(status, indent=2)+'\n')
        print(json.dumps({"saved": str(reports / filename), "periods": result["periods"]}))
        if args.command == 'weekly' and not status['notification']['mobile_accepted']:
            raise SystemExit(1)


if __name__ == "__main__":
    main()
