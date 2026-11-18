import copy
import datetime as dt
import unittest
from monitor import Metadata, notification_key, reset_social_reminders, social_checks, social_reminders, website_checks

NOW = dt.datetime(2026, 11, 17, 12, tzinfo=dt.timezone.utc)
CONFIG = {
    "site": "https://www.spitakimou.com.cy", "health_paths": ["/en"], "audit_paths": ["/en"],
    "social_gap_hours": 72, "social_observation_max_age_hours": 36,
    "social": {"instagram": {"url": "https://www.instagram.com/spitakimou.cy",
                              "source": "test", "observed_at": "2026-11-17T12:00:00Z",
                              "last_published_at": "2026-11-14T12:00:00Z"}},
}


class MonitorTests(unittest.TestCase):
    def test_exactly_three_days_is_overdue(self):
        self.assertEqual(social_checks(CONFIG, NOW)[0]["status"], "overdue")

    def test_unknown_post_date_does_not_become_overdue(self):
        config = copy.deepcopy(CONFIG)
        config["social"]["instagram"]["last_published_at"] = None
        self.assertEqual(social_checks(config, NOW)[0]["status"], "pending_connection")

    def test_old_observation_cannot_trigger_overdue(self):
        config = copy.deepcopy(CONFIG)
        config["social"]["instagram"]["observed_at"] = "2026-11-15T00:00:00Z"
        self.assertEqual(social_checks(config, NOW)[0]["status"], "stale_observation")

    def test_new_post_clears_overdue(self):
        config = copy.deepcopy(CONFIG)
        config["social"]["instagram"]["last_published_at"] = "2026-11-17T10:00:00Z"
        self.assertEqual(social_checks(config, NOW)[0]["status"], "current")

    def test_reminder_is_per_platform_and_deduplicated_by_published_instant(self):
        observations = social_checks(CONFIG, NOW)
        observations.append({"platform": "facebook", "status": "overdue", "last_published_at": "2026-11-14T14:00:00+02:00"})
        first = social_reminders(observations, {})
        self.assertEqual(len(first), 2)
        state = {"delivered_posts": dict(first)}
        self.assertEqual(social_reminders(observations, state), [])
        observations[1]["last_published_at"] = "2026-11-15T12:00:00Z"
        self.assertEqual([x[0] for x in social_reminders(observations, state)], ["facebook"])
        observations[1]["status"] = "stale_observation"
        self.assertEqual(social_reminders(observations, state), [])

    def test_unknown_and_failed_observations_do_not_trigger_reminders(self):
        observations = [{"platform": "instagram", "status": "failed_sync"},
                        {"platform": "facebook", "status": "overdue", "last_published_at": None}]
        self.assertEqual(social_reminders(observations, {}), [])

    def test_verified_new_post_resets_only_its_platform(self):
        state = {"delivered_posts": {"instagram": "2026-11-14T12:00:00+00:00", "facebook": "2026-11-14T12:00:00+00:00"}}
        observations = [{"platform": "instagram", "status": "current", "last_published_at": "2026-11-17T11:00:00Z"},
                        {"platform": "facebook", "status": "failed_sync", "last_published_at": "2026-11-17T11:00:00Z"}]
        self.assertTrue(reset_social_reminders(observations, state))
        self.assertEqual(list(state["delivered_posts"]), ["facebook"])

    def test_future_and_naive_dates_are_invalid(self):
        for value in ("2026-11-18T12:00:00Z", "2026-11-14T12:00:00"):
            config = copy.deepcopy(CONFIG)
            config["social"]["instagram"]["last_published_at"] = value
            self.assertEqual(social_checks(config, NOW)[0]["status"], "invalid_observation")

    def test_transient_failure_does_not_alert(self):
        replies = iter([{"url": "x", "error": "timeout"}, {"url": "x", "status": 200}])
        self.assertEqual(website_checks(CONFIG, "health", lambda url: next(replies))[0]["issues"], [])

    def test_persistent_failure_reports_two_requests(self):
        result = website_checks(CONFIG, "health", lambda url: {"url": url, "error": "HTTP 503"})
        self.assertIn("two consecutive requests", result[0]["issues"][0])

    def test_metadata_checks_expose_noindex(self):
        page = {"url": "x", "title": "Spitakimou", "description": "Find a home",
                "canonical": [CONFIG["site"] + "/en"], "h1_count": 1, "lang": "en", "robots": "noindex"}
        result = website_checks(CONFIG, "audit", lambda url: copy.deepcopy(page))
        self.assertEqual(result[0]["issues"], ["Page explicitly blocks indexing"])

    def test_notification_dedup_uses_cyprus_calendar_day(self):
        before = dt.datetime(2026, 11, 17, 21, 59, tzinfo=dt.timezone.utc)
        after = before + dt.timedelta(minutes=2)
        self.assertNotEqual(notification_key("health", ["down"], before, "Europe/Nicosia"),
                            notification_key("health", ["down"], after, "Europe/Nicosia"))
        self.assertEqual(notification_key("health", ["down"], before, "Europe/Nicosia"),
                         notification_key("health", ["down"], before, "Europe/Nicosia"))

    def test_metadata_reads_real_tags(self):
        metadata = Metadata()
        metadata.feed('<html lang="el"><title>Spitakimou</title><meta name="robots" content="noindex"><h1>Homes</h1></html>')
        self.assertEqual((metadata.title, metadata.lang, metadata.h1_count), ("Spitakimou", "el", 1))


if __name__ == "__main__":
    unittest.main()
