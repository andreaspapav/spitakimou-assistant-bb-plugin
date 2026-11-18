"""Small BB monitors. No credentials, publishing, or business mutations.

Runs on the BB server. --root must point to this business-ops directory.
Social observations are populated by a trusted connected-account sync, not
inferred from missing data. This program never scrapes logged-in accounts.
"""
import argparse
import datetime as dt
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import time
import urllib.request
from html.parser import HTMLParser
from zoneinfo import ZoneInfo

UTC = dt.timezone.utc


def timestamp(value):
    if not isinstance(value, str):
        raise ValueError("Timestamp must be a string")
    parsed = dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        raise ValueError("Timestamp requires a timezone")
    return parsed.astimezone(UTC)


class Metadata(HTMLParser):
    def __init__(self):
        super().__init__()
        self.in_title = False
        self.title = ""
        self.description = ""
        self.canonical = []
        self.robots = ""
        self.h1_count = 0
        self.lang = None
        self.hreflang = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "title":
            self.in_title = True
        if tag == "html":
            self.lang = attrs.get("lang")
        if tag == "h1":
            self.h1_count += 1
        if tag == "meta":
            name = attrs.get("name", "").lower()
            if name == "description":
                self.description = attrs.get("content", "")
            if name in ("robots", "googlebot"):
                self.robots += " " + attrs.get("content", "").lower()
        if tag == "link":
            if "canonical" in attrs.get("rel", "").split():
                self.canonical.append(attrs.get("href", ""))
            if attrs.get("hreflang"):
                self.hreflang.append(attrs["hreflang"])

    def handle_endtag(self, tag):
        if tag == "title":
            self.in_title = False

    def handle_data(self, data):
        if self.in_title:
            self.title += data


def fetch(url):
    started = time.monotonic()
    try:
        request = urllib.request.Request(url, headers={"User-Agent": "SpitakimouOwnerMonitor/1.0"})
        with urllib.request.urlopen(request, timeout=12) as response:
            body = response.read(2_000_000).decode("utf-8", errors="replace")
            if "text/html" not in response.headers.get("Content-Type", "").lower():
                raise ValueError("Expected an HTML page")
            metadata = Metadata()
            metadata.feed(body)
            if not metadata.title.strip() or "spitakimou" not in body.lower():
                raise ValueError("Expected website content missing; page needs investigation")
            result = {"url": url, "final_url": response.url, "status": response.status,
                      "seconds": round(time.monotonic() - started, 2), **vars(metadata)}
            result.pop("rawdata", None)
            # HTMLParser internals are not monitoring observations.
            result = {k: v for k, v in result.items() if k in (
                "url", "final_url", "status", "seconds", "title", "description",
                "canonical", "robots", "h1_count", "lang", "hreflang")}
            result["robots"] += " " + response.headers.get("X-Robots-Tag", "").lower()
            return result
    except Exception as error:
        return {"url": url, "error": str(error)}


def website_checks(config, mode, getter=fetch):
    results = []
    paths = config["health_paths" if mode == "health" else "audit_paths"]
    for path in paths:
        url = config["site"].rstrip("/") + path
        result = getter(url)
        if result.get("error"):
            # Confirm a failure in a second request before reporting it.
            result = getter(url)
        result["issues"] = []
        if result.get("error"):
            result["issues"].append("Page failed two consecutive requests: " + result["error"])
        elif mode == "audit":
            checks = {
                "Missing title": bool(result["title"].strip()),
                "Missing description": bool(result["description"].strip()),
                "Expected one absolute canonical": len(result["canonical"]) == 1 and result["canonical"][0].startswith(config["site"] + "/"),
                "No H1 heading": result["h1_count"] > 0,
                "Missing HTML language": bool(result["lang"]),
                "Page explicitly blocks indexing": "noindex" not in result["robots"],
            }
            result["issues"] = [message for message, passed in checks.items() if not passed]
        results.append(result)
    return results


def social_checks(config, now):
    results = []
    for platform, item in config["social"].items():
        result = {"platform": platform, "url": item["url"], "status": "pending_connection"}
        try:
            if item.get("source") and item.get("observed_at") and item.get("last_published_at"):
                observed = timestamp(item["observed_at"])
                published = timestamp(item["last_published_at"])
                age = (now - observed).total_seconds() / 3600
                gap = (now - published).total_seconds() / 3600
                if age < 0 or published > observed:
                    result["status"] = "invalid_observation"
                elif age > config["social_observation_max_age_hours"]:
                    result["status"] = "stale_observation"
                else:
                    result.update(status="overdue" if gap >= config["social_gap_hours"] else "current",
                                  gap_hours=round(gap, 1), last_published_at=item["last_published_at"],
                                  source=item["source"])
        except (TypeError, ValueError):
            result["status"] = "invalid_observation"
        results.append(result)
    return results


def notification_key(mode, issues, now, timezone):
    day = now.astimezone(ZoneInfo(timezone)).date().isoformat()
    return mode + ":" + day + ":" + hashlib.sha256("\n".join(issues).encode()).hexdigest()[:16]


def social_reminders(observations, state):
    """Alert once for each verified last-published timestamp, per account.

    Unknown and stale observations never clear a delivered reminder. Equivalent
    timestamps in different offsets represent the same published post.
    """
    delivered = state.get("delivered_posts", {})
    if not isinstance(delivered, dict):
        delivered = {}
    candidates = []
    for item in observations:
        if item.get("status") != "overdue":
            continue
        try:
            published = timestamp(item["last_published_at"]).isoformat()
            if delivered.get(item["platform"]) != published:
                candidates.append((item["platform"], published))
        except (KeyError, TypeError, ValueError):
            continue
    return candidates


def reset_social_reminders(observations, state):
    delivered = state.get("delivered_posts")
    if not isinstance(delivered, dict):
        return False
    changed = False
    for item in observations:
        if item.get("status") not in ("current", "overdue"):
            continue
        try:
            platform = item["platform"]
            if platform in delivered and timestamp(item["last_published_at"]) > timestamp(delivered[platform]):
                del delivered[platform]
                changed = True
        except (KeyError, TypeError, ValueError):
            continue
    return changed


def notify(config, mode, issues):
    executable = os.environ.get("BB_CLI") or shutil.which("bb")
    if not executable:
        return {"mobile_delivered": False, "error": "BB CLI unavailable"}
    title = {"health": "Spitakimou: website check failed", "audit": "Spitakimou: SEO checks need attention",
             "social": "Spitakimou: time for a social post"}[mode]
    command = [executable, "push-notifications", "send", "--title", title,
               "--body", "; ".join(issues)[:130] + (" · Open Spitakimou dashboard" if config.get("notification_destination") == "dashboard" else ""), "--json"]
    if config.get("notification_destination") != "dashboard":
        command.extend(["--thread", config["thread"]])
    try:
        completed = subprocess.run(command, capture_output=True, text=True, timeout=25)
        response = json.loads(completed.stdout)
        channels = response.get("channels", response.get("result", {}).get("channels", []))
        return {"mobile_delivered": completed.returncode == 0 and "mobile" in channels,
                "channels": channels, "error": response.get("error")}
    except (OSError, ValueError, subprocess.TimeoutExpired) as error:
        return {"mobile_delivered": False, "error": str(error)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("health", "audit", "social"), nargs="?",
                        default=os.environ.get("SPITAKIMOU_MODE"))
    parser.add_argument("--root", type=Path, default=os.environ.get("SPITAKIMOU_ROOT"))
    parser.add_argument("--notify", action="store_true", default=os.environ.get("SPITAKIMOU_NOTIFY") == "1")
    args = parser.parse_args()
    if not args.mode or not args.root:
        parser.error("mode and --root (or SPITAKIMOU_MODE and SPITAKIMOU_ROOT) are required")
    root = args.root.resolve()
    config = json.loads((root / "config.json").read_text())
    now = dt.datetime.now(UTC)
    observations = social_checks(config, now) if args.mode == "social" else website_checks(config, args.mode)
    if args.mode == "social":
        issues = [item["platform"] + ": no post for at least 3 days" for item in observations if item["status"] == "overdue"]
    else:
        issues = [item["url"] + ": " + message for item in observations for message in item["issues"]]
    report = {"checked_at": now.isoformat(), "mode": args.mode,
              "scope": "Connected-account observations" if args.mode == "social" else "Sample HTTP/HTML checks; not a rendered journey or full-site SEO audit",
              "observations": observations, "issues": issues}
    reports = root / "reports"
    reports.mkdir(exist_ok=True)
    if args.mode == "social" and args.notify:
        state_path = reports / "social-notifications.json"
        state = json.loads(state_path.read_text()) if state_path.exists() else {}
        if reset_social_reminders(observations, state):
            state_path.write_text(json.dumps(state, indent=2))
    if issues and args.notify:
        state_path = reports / (args.mode + "-notifications.json")
        state = json.loads(state_path.read_text()) if state_path.exists() else {}
        if args.mode == "social":
            candidates = social_reminders(observations, state)
            if candidates:
                pending_issues = [platform + ": no post for at least 3 days" for platform, _ in candidates]
                report["notification"] = notify(config, args.mode, pending_issues)
                if report["notification"]["mobile_delivered"]:
                    delivered = state.get("delivered_posts")
                    if not isinstance(delivered, dict):
                        delivered = {}
                    delivered.update(dict(candidates))
                    state_path.write_text(json.dumps({"delivered_posts": delivered, "delivered_at": now.isoformat()}, indent=2))
        else:
            key = notification_key(args.mode, issues, now, config["timezone"])
            if state.get("last_mobile_key") != key:
                report["notification"] = notify(config, args.mode, issues)
                if report["notification"]["mobile_delivered"]:
                    state_path.write_text(json.dumps({"last_mobile_key": key, "delivered_at": now.isoformat()}, indent=2))
    output = json.dumps(report, indent=2, ensure_ascii=False)
    (reports / (args.mode + "-latest.json")).write_text(output + "\n")
    archive = reports / (now.strftime("%Y-%m-%dT%H%M%S") + "-" + args.mode + ".json")
    archive.write_text(output + "\n")
    # Keep 90 snapshots per monitor; retain the current report and notification state.
    for old in sorted(reports.glob("????-??-??T??????-" + args.mode + ".json"))[:-90]:
        old.unlink()
    if issues or not args.notify:
        print(output)


if __name__ == "__main__":
    main()
