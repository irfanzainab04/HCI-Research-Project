"""One-time Google sign-in so the server can upload screen recordings to Drive.

    python scripts/google_signin.py

Opens a browser. Sign in with the Google account that should hold the
recordings and allow access. Google may say the app is unverified: click
Advanced, then Go to (app name). This writes backend/google-token.json, which
must never be committed.

While the Google Cloud app is in Testing mode, Google ends this sign-in after
7 days. Run this script again then; recordings made in the meantime stay on
the server and upload automatically once you have signed in.

Needs backend/google-client.json (the OAuth client downloaded from Google Cloud).
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

from google_auth_oauthlib.flow import InstalledAppFlow  # noqa: E402

from app import config, recordings  # noqa: E402

SCOPES = ["https://www.googleapis.com/auth/drive.file"]  # only files this app creates


def main() -> int:
    client_file = Path(config.GOOGLE_CLIENT_FILE)
    if not client_file.exists():
        print(f"Missing {client_file}. Download the OAuth client (Desktop app) from Google Cloud and save it there.")
        return 1
    flow = InstalledAppFlow.from_client_secrets_file(str(client_file), SCOPES)
    credentials = flow.run_local_server(port=0, prompt="consent", access_type="offline", open_browser=True)
    if not credentials.refresh_token:
        print("Google did not return a refresh token. Run the script again.")
        return 1
    Path(config.GOOGLE_TOKEN_FILE).write_text(credentials.to_json(), encoding="utf-8")
    print(f"Signed in. Saved {config.GOOGLE_TOKEN_FILE}.")
    recordings.sync()
    print("Upload status:", recordings.status())
    return 0


if __name__ == "__main__":
    sys.exit(main())
