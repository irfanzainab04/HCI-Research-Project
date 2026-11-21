import pytest

from app import config, llm


@pytest.fixture(autouse=True)
def never_call_a_provider(monkeypatch):
    """Tests use the placeholder, and any real request fails instead of reaching a provider."""
    monkeypatch.setattr(config, "ASSISTANT_BACKEND", "stub")
    monkeypatch.setattr(config, "DRIVE_UPLOADS", "off")  # tests never upload to a real Drive

    def blocked():
        raise AssertionError("A test tried to create a real LLM client")

    monkeypatch.setattr(llm, "_new_client", blocked)
