"""
pipeline/upload.py

Uploads a finished MP4 to YouTube using the YouTube Data API v3.
Adapted from video_generator/pipeline/upload/youtube.py
"""

from __future__ import annotations

import logging
from pathlib import Path

from config import settings
from pipeline.errors import PermanentError

log = logging.getLogger(__name__)

_SCOPES = [
    "https://www.googleapis.com/auth/youtube.upload",
    "https://www.googleapis.com/auth/youtube.force-ssl",
]


def _do_oauth(secrets_path: Path):
    import base64, hashlib, json, os, socket, webbrowser
    import urllib.parse
    from http.server import BaseHTTPRequestHandler, HTTPServer
    import requests as _requests
    from google.oauth2.credentials import Credentials

    secrets = json.loads(secrets_path.read_text(encoding="utf-8"))
    info = secrets.get("installed") or secrets.get("web")

    cv = base64.urlsafe_b64encode(os.urandom(32)).rstrip(b"=").decode()
    cc = base64.urlsafe_b64encode(hashlib.sha256(cv.encode()).digest()).rstrip(b"=").decode()

    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]

    redirect_uri = f"http://127.0.0.1:{port}"
    auth_url = "https://accounts.google.com/o/oauth2/v2/auth?" + urllib.parse.urlencode({
        "client_id": info["client_id"],
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "scope": " ".join(_SCOPES),
        "access_type": "offline",
        "prompt": "consent",
        "code_challenge": cc,
        "code_challenge_method": "S256",
    })

    result: dict = {}

    class _Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
            result["code"] = q.get("code", [None])[0]
            result["error"] = q.get("error", [None])[0]
            body = b"<html><body><h2>Authorization complete. You may close this tab.</h2></body></html>"
            self.send_response(200)
            self.send_header("Content-Type", "text/html")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        def log_message(self, *_): pass

    server = HTTPServer(("127.0.0.1", port), _Handler)
    print(f"\nOpen this URL to authorize YouTube upload:\n{auth_url}\n")
    try:
        webbrowser.open(auth_url)
    except Exception:
        pass
    server.handle_request()
    server.server_close()

    if result.get("error"):
        raise RuntimeError(f"OAuth error: {result['error']}")
    if not result.get("code"):
        raise RuntimeError("OAuth: no code received")

    resp = _requests.post(info["token_uri"], data={
        "code": result["code"],
        "client_id": info["client_id"],
        "client_secret": info["client_secret"],
        "redirect_uri": redirect_uri,
        "grant_type": "authorization_code",
        "code_verifier": cv,
    })
    resp.raise_for_status()
    tok = resp.json()
    return Credentials(
        token=tok["access_token"],
        refresh_token=tok.get("refresh_token"),
        token_uri=info["token_uri"],
        client_id=info["client_id"],
        client_secret=info["client_secret"],
        scopes=_SCOPES,
    )


def _get_credentials():
    from google.oauth2.credentials import Credentials
    from google.auth.transport.requests import Request

    secrets_path = Path(settings.YOUTUBE_CLIENT_SECRETS)
    token_path = Path(settings.YOUTUBE_TOKEN_FILE)

    if not secrets_path.exists():
        raise PermanentError(
            f"client_secrets.json not found at {secrets_path}. "
            "Download from console.cloud.google.com → APIs & Services → Credentials."
        )

    creds = None
    if token_path.exists():
        creds = Credentials.from_authorized_user_file(str(token_path), _SCOPES)

    if not creds or not creds.valid:
        if creds and creds.expired and creds.refresh_token:
            creds.refresh(Request())
        else:
            creds = _do_oauth(secrets_path)
        token_path.write_text(creds.to_json(), encoding="utf-8")
        log.info("YouTube token saved: %s", token_path)

    return creds


def upload_to_youtube(video_path: Path, content: dict) -> str:
    """Upload video_path to YouTube. Returns the YouTube Shorts URL."""
    from googleapiclient.discovery import build
    from googleapiclient.http import MediaFileUpload

    if not video_path.exists():
        raise FileNotFoundError(f"Video not found: {video_path}")

    log.info("Uploading %s to YouTube (%s)…", video_path.name, settings.YOUTUBE_PRIVACY)

    creds = _get_credentials()
    youtube = build("youtube", "v3", credentials=creds)

    body = {
        "snippet": {
            "title": content.get("title", "")[:100],
            "description": content.get("description", ""),
            "tags": content.get("tags", [])[:30],
            "categoryId": settings.YOUTUBE_CATEGORY_ID,
        },
        "status": {
            "privacyStatus": settings.YOUTUBE_PRIVACY,
            "selfDeclaredMadeForKids": False,
        },
    }

    media = MediaFileUpload(str(video_path), mimetype="video/mp4", resumable=True, chunksize=5 * 1024 * 1024)
    request = youtube.videos().insert(part="snippet,status", body=body, media_body=media)

    response = None
    while response is None:
        status, response = request.next_chunk()
        if status:
            log.info("Upload progress: %d%%", int(status.progress() * 100))

    video_id = response["id"]
    url = f"https://www.youtube.com/shorts/{video_id}"
    log.info("Upload complete: %s", url)
    return url
