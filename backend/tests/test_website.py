"""The deployed app serves the built website next to the API."""
import pytest
from fastapi.testclient import TestClient

from app import config
from app.main import app

client = TestClient(app)


@pytest.fixture
def dist(tmp_path, monkeypatch):
    site = tmp_path / "dist"
    (site / "assets").mkdir(parents=True)
    (site / "index.html").write_text("<html>study</html>", encoding="utf-8")
    (site / "assets" / "app.js").write_text("console.log(1)", encoding="utf-8")
    (tmp_path / "secret.txt").write_text("key", encoding="utf-8")
    monkeypatch.setattr(config, "FRONTEND_DIST", site)
    return site


def test_pages_route_to_the_app(dist):
    for path in ("/", "/guide/low_a", "/dev"):
        res = client.get(path)
        assert res.status_code == 200 and "study" in res.text, path


def test_assets_are_served(dist):
    res = client.get("/assets/app.js")
    assert res.status_code == 200 and "console.log" in res.text


def test_api_routes_still_win(dist):
    assert client.get("/api/health").json()["status"] == "ok"
    assert client.get("/api/no-such-route").status_code == 404


def test_files_outside_the_site_are_never_served(dist):
    for path in ("/../secret.txt", "/%2e%2e/secret.txt", "/assets/../../secret.txt"):
        assert "key" not in client.get(path).text, path


def test_without_a_build_nothing_is_served(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "FRONTEND_DIST", tmp_path / "missing")
    assert client.get("/").status_code == 404
