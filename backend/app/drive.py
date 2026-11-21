"""Uploads finished screen recordings to one Google Drive folder.

Sign in once, on a computer with a browser:

    python scripts/google_signin.py

That writes backend/google-token.json. Only the drive.file permission is
requested, so the app can see and change only the files it creates: its own
folder and the recordings in it. Nothing else in the Drive is visible to it.
"""
from __future__ import annotations

import json
from pathlib import Path

import httpx

from app import config

TOKEN_URL = "https://oauth2.googleapis.com/token"
FILES_URL = "https://www.googleapis.com/drive/v3/files"
UPLOAD_URL = "https://www.googleapis.com/upload/drive/v3/files"
FOLDER_MIME = "application/vnd.google-apps.folder"


class SignInNeeded(Exception):
    """No sign-in yet, or Google ended it (every 7 days while the app is in Testing mode)."""


class DriveError(Exception):
    """Drive refused or failed a request; the recording stays on the server and is retried."""


def _new_client() -> httpx.Client:
    return httpx.Client(timeout=httpx.Timeout(30.0, read=600.0, write=600.0))


def signed_in() -> bool:
    return Path(config.GOOGLE_TOKEN_FILE).exists()


def _access_token(client: httpx.Client) -> str:
    path = Path(config.GOOGLE_TOKEN_FILE)
    if not path.exists():
        raise SignInNeeded("not signed in: run scripts/google_signin.py")
    token = json.loads(path.read_text(encoding="utf-8"))
    response = client.post(TOKEN_URL, data={
        "client_id": token["client_id"],
        "client_secret": token["client_secret"],
        "refresh_token": token["refresh_token"],
        "grant_type": "refresh_token",
    })
    if response.status_code in (400, 401):
        raise SignInNeeded(f"Google ended the sign-in ({response.json().get('error', response.status_code)}): run scripts/google_signin.py")
    if response.status_code != 200:
        raise DriveError(f"token refresh failed: HTTP {response.status_code}")
    return response.json()["access_token"]


def _folder_id(client: httpx.Client, headers: dict) -> str:
    """The app's own folder, created on first use."""
    name = config.DRIVE_FOLDER_NAME.replace("\\", "\\\\").replace("'", "\\'")
    query = f"name = '{name}' and mimeType = '{FOLDER_MIME}' and trashed = false"
    response = client.get(FILES_URL, params={"q": query, "fields": "files(id)", "spaces": "drive"}, headers=headers)
    if response.status_code != 200:
        raise DriveError(f"folder lookup failed: HTTP {response.status_code}")
    files = response.json()["files"]
    if files:
        return files[0]["id"]
    response = client.post(FILES_URL, params={"fields": "id"}, json={"name": config.DRIVE_FOLDER_NAME, "mimeType": FOLDER_MIME}, headers=headers)
    if response.status_code != 200:
        raise DriveError(f"folder creation failed: HTTP {response.status_code}")
    return response.json()["id"]


def upload(path: Path) -> str:
    """Uploads one file into the app's folder and returns its Drive file id."""
    with _new_client() as client:
        headers = {"Authorization": f"Bearer {_access_token(client)}"}
        folder = _folder_id(client, headers)
        size = path.stat().st_size
        start = client.post(
            UPLOAD_URL,
            params={"uploadType": "resumable", "fields": "id"},
            headers={**headers, "X-Upload-Content-Type": "video/webm", "X-Upload-Content-Length": str(size)},
            json={"name": path.name, "parents": [folder]},
        )
        if start.status_code != 200 or "location" not in start.headers:
            raise DriveError(f"upload could not start: HTTP {start.status_code}")
        with open(path, "rb") as f:
            done = client.put(start.headers["location"], content=f, headers={"Content-Type": "video/webm", "Content-Length": str(size)})
        if done.status_code not in (200, 201):
            raise DriveError(f"upload failed: HTTP {done.status_code}")
        return done.json()["id"]
