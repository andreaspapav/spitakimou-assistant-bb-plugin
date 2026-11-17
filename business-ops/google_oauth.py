"""Owner-only Google authorization helper behind BB Connect.

Credentials are entered using bb secret request into .env.google. Tokens are
kept in private/google-token.json, never in logs, HTML, or status responses.
"""
import argparse
import hmac
import json
import logging
import os
from pathlib import Path
import secrets
import tempfile
import threading
import time
from urllib.parse import urlparse

from dotenv import dotenv_values
from flask import Flask, abort, g, jsonify, redirect, render_template_string, request, session
from google_auth_oauthlib.flow import Flow

SCOPES = ["https://www.googleapis.com/auth/webmasters.readonly",
          "https://www.googleapis.com/auth/analytics.readonly"]
CALLBACK = "/oauth/google/callback"


def expected_browser_origin(headers, public_origin, remote_addr):
    incoming = headers.get("Origin", "")
    if incoming == public_origin:
        return True
    # BB Connect rewrites a same-origin Origin to its HTTP loopback target.
    # Trust that transport form only for a loopback peer and browser-generated
    # same-origin Fetch Metadata. The signed session and CSRF token remain
    # mandatory independently of these header checks.
    try:
        parsed = urlparse(incoming)
        referrer = urlparse(headers.get("Referer", ""))
    except ValueError:
        return False
    fetch_site = headers.get("Sec-Fetch-Site", "")
    same_browser_origin = fetch_site == "same-origin" or (
        not fetch_site and f"{referrer.scheme}://{referrer.netloc}" == public_origin)
    return (remote_addr in ("127.0.0.1", "::1")
            and same_browser_origin
            and parsed.scheme == "http"
            and parsed.hostname in ("127.0.0.1", "localhost", "::1")
            and not parsed.username and not parsed.password
            and not parsed.path and not parsed.query and not parsed.fragment)

PAGE = """<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Spitakimou · Google connection</title><style>body{font:18px system-ui;max-width:620px;margin:10vh auto;padding:24px;line-height:1.6;color:#163333}button{font:inherit;padding:12px 18px;border:0;border-radius:8px;background:#126d60;color:white}small{color:#566}</style>
<h1>Connect your Google reports</h1><p>{{ message }}</p>
{% if ready %}<p>Read Google Search Console and Analytics reports for Spitakimou.</p>
<form id="google-connect" method="post" action="/authorize"><input type="hidden" name="csrf" value="{{ csrf }}"><button>Continue with Google</button></form>
<p id="connection-status" role="status" aria-live="polite"></p>
<p><small>Sign in with the Google account that has access to your website’s reports.</small></p>
<script nonce="{{ script_nonce }}">document.getElementById('google-connect').addEventListener('submit', function () {
  document.getElementById('connection-status').textContent = 'Opening Google sign-in…';
});</script>{% endif %}
</html>"""


def private_write(path, content):
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    path.parent.chmod(0o700)
    descriptor, temporary = tempfile.mkstemp(dir=path.parent, prefix=".writing-")
    try:
        with os.fdopen(descriptor, "w") as output:
            output.write(content)
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def create_app(root, origin, flow_class=Flow):
    root = Path(root).resolve()
    parsed = urlparse(origin)
    if parsed.scheme != "https" or not parsed.hostname or parsed.path or parsed.query or parsed.fragment or parsed.username:
        raise ValueError("An HTTPS origin without a path is required")
    app = Flask(__name__)
    app.secret_key = secrets.token_bytes(32)
    app.config.update(MAX_CONTENT_LENGTH=8192, SESSION_COOKIE_NAME="__Host-spitakimou_google",
                      SESSION_COOKIE_SECURE=True, SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Lax",
                      TRUSTED_HOSTS=[parsed.hostname, "127.0.0.1", "localhost"],
                      PERMANENT_SESSION_LIFETIME=1800)
    pending = {}
    diagnostics = {"last_error": None}
    lock = threading.Lock()
    token_path = root / "private" / "google-token.json"

    @app.before_request
    def script_nonce():
        g.script_nonce = secrets.token_urlsafe(24)

    def settings():
        # Never log, return, or expose the contents of this file.
        values = dotenv_values(root / ".env.google")
        client_id = values.get("GOOGLE_OAUTH_CLIENT_ID", "")
        client_secret = values.get("GOOGLE_OAUTH_CLIENT_SECRET", "")
        if not client_id or not client_secret:
            return None
        if not client_id.endswith(".apps.googleusercontent.com"):
            return None
        return {"web": {"client_id": client_id, "client_secret": client_secret,
                        "auth_uri": "https://accounts.google.com/o/oauth2/auth",
                        "token_uri": "https://oauth2.googleapis.com/token",
                        "redirect_uris": [origin + CALLBACK]}}

    @app.after_request
    def headers(response):
        # no-referrer turns a browser's form POST Origin into "null". Allow
        # same-origin metadata on the form page so the strict Origin check
        # works. Callback pages must still suppress authorization-code referrers.
        referrer_policy = "same-origin" if request.endpoint == "index" else "no-referrer"
        response.headers.update({"Cache-Control": "no-store", "Pragma": "no-cache",
                                 "Referrer-Policy": referrer_policy, "X-Content-Type-Options": "nosniff",
                                 # Chrome applies form-action to the redirect
                                 # chain, including the Google OAuth destination.
                                 "Content-Security-Policy": f"default-src 'none'; script-src 'nonce-{g.script_nonce}'; style-src 'unsafe-inline'; form-action 'self' https://accounts.google.com; base-uri 'none'; frame-ancestors 'none'"})
        return response

    @app.get("/")
    def index():
        session.setdefault("browser", secrets.token_urlsafe(32))
        session.setdefault("csrf", secrets.token_urlsafe(32))
        connected = token_path.exists()
        return render_template_string(PAGE, ready=bool(settings()), csrf=session["csrf"], script_nonce=g.script_nonce,
                                      message="Google authorization is saved. You can close this page and return to BB." if connected
                                      else "Authorize read-only access to your Google reports." if settings()
                                      else "Waiting for the OAuth client details in BB’s secure form. Return here after submitting them.")

    @app.get("/status")
    def status():
        return jsonify(client_configured=bool(settings()), authorization_saved=token_path.exists(),
                       redirect_uri=origin + CALLBACK, requested_scopes=SCOPES,
                       last_error=diagnostics["last_error"])

    @app.post("/authorize")
    def authorize():
        if not expected_browser_origin(request.headers, origin, request.remote_addr):
            diagnostics["last_error"] = "form_origin_mismatch"
            abort(403)
        if not session.get("browser") or not session.get("csrf"):
            diagnostics["last_error"] = "form_session_missing"
            abort(403)
        if not hmac.compare_digest(request.form.get("csrf", ""), session["csrf"]):
            diagnostics["last_error"] = "form_csrf_mismatch"
            abort(403)
        configuration = settings()
        if not configuration:
            abort(503)
        flow = flow_class.from_client_config(configuration, SCOPES, autogenerate_code_verifier=True)
        flow.redirect_uri = origin + CALLBACK
        authorization_url, state = flow.authorization_url(access_type="offline", prompt="consent select_account")
        with lock:
            for old in list(pending):
                if pending[old]["expires"] < time.monotonic():
                    del pending[old]
            if len(pending) >= 20:
                abort(429)
            pending[state] = {"flow": flow, "browser": session["browser"], "expires": time.monotonic() + 900}
        diagnostics["last_error"] = None
        return redirect(authorization_url, code=303)

    @app.get(CALLBACK)
    def callback():
        state = request.args.get("state", "")
        with lock:
            entry = pending.get(state)
            if not entry or entry["expires"] < time.monotonic() or not session.get("browser") or not hmac.compare_digest(
                    entry["browser"], session["browser"]):
                abort(400)
            # A callback is single-use, including on refusal or exchange failure.
            pending.pop(state)
        if request.args.get("error") or not request.args.get("code"):
            return render_template_string(PAGE, ready=False, message="Google access wasn’t granted. Return to the connection page to try again."), 400
        try:
            flow = entry["flow"]
            flow.fetch_token(authorization_response=origin + CALLBACK + "?" + request.query_string.decode("ascii"), timeout=30)
            granted = flow.oauth2session.token.get("scope", SCOPES)
            if isinstance(granted, str):
                granted = granted.split()
            if not set(SCOPES).issubset(set(granted)) or not flow.credentials.refresh_token:
                raise ValueError("Both read-only scopes and offline access are required")
            private_write(token_path, flow.credentials.to_json())
        except Exception:
            # OAuth exceptions can contain a token response; never log their text.
            return render_template_string(PAGE, ready=False, message="The authorization could not be saved. Return to BB so we can check the connection."), 400
        session.pop("csrf", None)
        return redirect("/connected", code=303)

    @app.get("/connected")
    def connected():
        return render_template_string(PAGE, ready=False, message="Google authorization saved. Return to BB; we’ll verify access to your Spitakimou properties next.")

    return app


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--origin", required=True)
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    # Access logs must never capture OAuth authorization codes in callback URLs.
    logging.getLogger("werkzeug").disabled = True
    logging.getLogger("waitress").setLevel(logging.CRITICAL)
    from waitress import serve
    app = create_app(args.root, args.origin)
    print("Google authorization helper ready; credentials and request URLs are not logged.", flush=True)
    serve(app, host="127.0.0.1", port=args.port, threads=4, clear_untrusted_proxy_headers=True)


if __name__ == "__main__":
    main()
