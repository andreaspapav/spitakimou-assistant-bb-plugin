import json
from pathlib import Path
import tempfile
import unittest
from types import SimpleNamespace
from urllib.parse import parse_qs, urlparse

from google_oauth import CALLBACK, SCOPES, create_app, expected_browser_origin

ORIGIN = "https://owner-test.example"


class FakeFlow:
    scopes = SCOPES
    refresh = "fake-refresh-for-test"
    fail_exchange = False

    @classmethod
    def from_client_config(cls, configuration, scopes, **kwargs):
        flow = cls()
        flow.oauth2session = SimpleNamespace(token={"scope": cls.scopes})
        flow.credentials = SimpleNamespace(refresh_token=cls.refresh,
                                          to_json=lambda: json.dumps({"refresh_token": cls.refresh}))
        return flow

    def authorization_url(self, **kwargs):
        return "https://accounts.google.com/auth?state=test-state", "test-state"

    def fetch_token(self, **kwargs):
        if self.fail_exchange:
            raise RuntimeError("DO-NOT-DISPLAY-TOKEN-RESPONSE")


class OAuthTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        (self.root / ".env.google").write_text("GOOGLE_OAUTH_CLIENT_ID=fake.apps.googleusercontent.com\nGOOGLE_OAUTH_CLIENT_SECRET=fake-only\n")
        FakeFlow.scopes, FakeFlow.refresh, FakeFlow.fail_exchange = SCOPES, "fake-refresh-for-test", False
        self.app = create_app(self.root, ORIGIN, FakeFlow)
        self.client = self.app.test_client()

    def tearDown(self):
        self.temp.cleanup()

    def begin(self, client=None):
        client = client or self.client
        client.get("/", base_url=ORIGIN)
        with client.session_transaction(base_url=ORIGIN) as session:
            csrf = session["csrf"]
        return client.post("/authorize", data={"csrf": csrf}, base_url=ORIGIN,
                           headers={"Origin": ORIGIN})

    def callback(self, client=None, suffix="&code=fake-code"):
        return (client or self.client).get(CALLBACK + "?state=test-state" + suffix, base_url=ORIGIN)

    def test_missing_csrf_and_external_origin_are_rejected(self):
        self.assertEqual(self.client.post("/authorize", base_url=ORIGIN).status_code, 403)
        self.client.get("/", base_url=ORIGIN)
        with self.client.session_transaction(base_url=ORIGIN) as session:
            csrf = session["csrf"]
        response = self.client.post("/authorize", data={"csrf": csrf}, base_url=ORIGIN,
                                    headers={"Origin": "https://other.example"})
        self.assertEqual(response.status_code, 403)

    def test_success_saves_private_token_and_replay_is_rejected(self):
        self.assertEqual(self.begin().status_code, 303)
        self.assertEqual(self.callback().status_code, 303)
        token = self.root / "private" / "google-token.json"
        self.assertTrue(token.exists())
        self.assertEqual(token.stat().st_mode & 0o777, 0o600)
        self.assertEqual(token.parent.stat().st_mode & 0o777, 0o700)
        self.assertEqual(self.callback().status_code, 400)

    def test_callback_requires_same_browser(self):
        self.begin()
        self.assertEqual(self.callback(self.app.test_client()).status_code, 400)
        self.assertEqual(self.callback().status_code, 303)

    def test_refusal_and_missing_scope_never_save_tokens(self):
        self.begin()
        self.assertEqual(self.callback(suffix="&error=access_denied").status_code, 400)
        self.assertFalse((self.root / "private" / "google-token.json").exists())
        FakeFlow.scopes = SCOPES[:1]
        self.begin()
        self.assertEqual(self.callback().status_code, 400)
        self.assertFalse((self.root / "private" / "google-token.json").exists())

    def test_missing_refresh_and_exchange_errors_are_private(self):
        FakeFlow.refresh = None
        self.begin()
        self.assertEqual(self.callback().status_code, 400)
        FakeFlow.fail_exchange = True
        self.begin()
        response = self.callback()
        self.assertEqual(response.status_code, 400)
        self.assertNotIn(b"DO-NOT-DISPLAY", response.data)

    def test_status_never_returns_client_secret_or_tokens(self):
        self.begin()
        self.callback()
        response = self.client.get("/status", base_url=ORIGIN)
        self.assertTrue(response.json["authorization_saved"])
        self.assertNotIn(b"fake-refresh", response.data)
        self.assertNotIn(b"fake-only", response.data)
        self.assertEqual(response.headers["Cache-Control"], "no-store")

    def test_real_library_requests_only_read_scopes_and_pkce(self):
        app = create_app(self.root, ORIGIN)
        response = self.begin(app.test_client())
        query = parse_qs(urlparse(response.location).query)
        self.assertEqual(set(query["scope"][0].split()), set(SCOPES))
        self.assertEqual(query["access_type"], ["offline"])
        self.assertEqual(query["code_challenge_method"], ["S256"])
        self.assertEqual(query["redirect_uri"], [ORIGIN + CALLBACK])

    def test_wrong_state_and_unknown_host_are_rejected(self):
        self.begin()
        self.assertEqual(self.client.get(CALLBACK + "?state=wrong&code=x", base_url=ORIGIN).status_code, 400)
        self.assertEqual(self.client.get("/", base_url="https://untrusted.example").status_code, 400)

    def test_form_policy_preserves_origin_and_callback_hides_codes(self):
        page = self.client.get("/", base_url=ORIGIN)
        self.assertEqual(page.headers["Referrer-Policy"], "same-origin")
        self.assertIn("form-action 'self' https://accounts.google.com;", page.headers["Content-Security-Policy"])
        with self.client.session_transaction(base_url=ORIGIN) as session:
            csrf = session["csrf"]
        # A browser under no-referrer would send this null Origin. It remains
        # rejected rather than weakening checks to work around the bad policy.
        rejected = self.client.post("/authorize", data={"csrf": csrf}, base_url=ORIGIN,
                                    headers={"Origin": "null"})
        self.assertEqual(rejected.status_code, 403)
        self.assertEqual(self.begin().status_code, 303)
        response = self.callback()
        self.assertEqual(response.status_code, 303)
        self.assertEqual(response.headers["Referrer-Policy"], "no-referrer")

    def test_bb_connect_rewritten_origin_with_session_and_csrf(self):
        self.client.get("/", base_url=ORIGIN)
        with self.client.session_transaction(base_url=ORIGIN) as session:
            csrf = session["csrf"]
        headers = {"Origin": "http://127.0.0.1:8765", "Sec-Fetch-Site": "same-origin"}
        rejected = self.client.post("/authorize", data={"csrf": "wrong"}, headers=headers,
                                    base_url=ORIGIN, environ_overrides={"REMOTE_ADDR": "127.0.0.1"})
        self.assertEqual(rejected.status_code, 403)
        accepted = self.client.post("/authorize", data={"csrf": csrf}, headers=headers,
                                    base_url=ORIGIN, environ_overrides={"REMOTE_ADDR": "127.0.0.1"})
        self.assertEqual(accepted.status_code, 303)

    def test_proxy_origin_rejects_other_sites_and_nonlocal_peers(self):
        for address in ("https://other.example", "null", "http://127.0.0.1:8765/path", "http://user@localhost:8765"):
            self.assertFalse(expected_browser_origin({"Origin": address, "Sec-Fetch-Site": "same-origin"}, ORIGIN, "127.0.0.1"))
        self.assertFalse(expected_browser_origin({"Origin": "http://localhost:8765", "Sec-Fetch-Site": "cross-site"}, ORIGIN, "127.0.0.1"))
        self.assertFalse(expected_browser_origin({"Origin": "http://localhost:8765", "Sec-Fetch-Site": "same-origin"}, ORIGIN, "192.0.2.1"))
        self.assertFalse(expected_browser_origin({"Origin": "http://localhost:8765"}, ORIGIN, "127.0.0.1"))
        self.assertTrue(expected_browser_origin({"Origin": "http://localhost:8765", "Referer": ORIGIN + "/"}, ORIGIN, "127.0.0.1"))
        self.assertFalse(expected_browser_origin({"Origin": "http://localhost:8765", "Referer": "https://other.example/"}, ORIGIN, "127.0.0.1"))
        self.assertFalse(expected_browser_origin({"Origin": "http://[invalid", "Sec-Fetch-Site": "same-origin"}, ORIGIN, "127.0.0.1"))


if __name__ == "__main__":
    unittest.main()
