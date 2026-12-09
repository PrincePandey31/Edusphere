import json
import httpx
import pytest
from fastapi.testclient import TestClient
from app.main import app
from app import phase9

SOURCE = {"id":"phase16-source", "lessonId":"lesson1", "title":"Python", "text":"Python lists are mutable collections."}
BODY = {"question":"Python lists", "sources":[SOURCE], "provider":"openai-compatible"}
HEADERS = {"X-Internal-Token":"phase16-test-token"}

@pytest.fixture
def provider(monkeypatch):
    monkeypatch.setenv("AI_ENABLED", "true")
    monkeypatch.setenv("ANALYTICS_INTERNAL_TOKEN", "phase16-test-token")
    monkeypatch.setenv("AI_BASE_URL", "http://provider.test")
    monkeypatch.setenv("AI_MODEL", "fixture-model")
    monkeypatch.delenv("AI_API_KEY", raising=False)
    state = {"mode":"outage", "calls":0}
    original = httpx.AsyncClient

    def reply(request):
        assert str(request.url) == "http://provider.test/chat/completions"
        state["calls"] += 1
        if state["mode"] == "outage":
            return httpx.Response(503, json={"error":"simulated outage"})
        selection = {"sourceId":SOURCE["id"], "quote":SOURCE["text"]}
        if state["mode"] == "corrupt":
            selection["quote"] = "Unverified statement"
        return httpx.Response(200, json={"choices":[{"message":{"content":json.dumps(selection)}}]})

    def client_factory(*args, **kwargs):
        return original(*args, transport=httpx.MockTransport(reply), **kwargs)

    monkeypatch.setattr(phase9.httpx, "AsyncClient", client_factory)
    return state


def test_provider_outage_retry_fallback_then_recovery(provider):
    with TestClient(app) as client:
        failed = client.post("/v1/ai/answer", headers=HEADERS, json=BODY)
        assert failed.status_code == 200
        assert provider["calls"] == 2
        assert failed.json()["fallback"] is True
        assert failed.json()["provider"] == "mock"
        assert failed.json()["answer"] == SOURCE["text"]
        provider["mode"] = "healthy"
        restored = client.post("/v1/ai/answer", headers=HEADERS, json=BODY)
        assert restored.status_code == 200
        assert provider["calls"] == 3
        assert restored.json()["provider"] == "openai-compatible"
        assert restored.json()["fallback"] is False
        assert restored.json()["sourceIds"] == [SOURCE["id"]]


def test_unverified_provider_quote_is_discarded(provider):
    provider["mode"] = "corrupt"
    with TestClient(app) as client:
        result = client.post("/v1/ai/answer", headers=HEADERS, json=BODY)
        assert result.status_code == 200
        assert provider["calls"] == 1
        assert result.json()["fallback"] is True
        assert result.json()["answer"] == SOURCE["text"]
        assert result.json()["sourceIds"] == [SOURCE["id"]]
