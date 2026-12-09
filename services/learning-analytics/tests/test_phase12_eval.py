import json
from pathlib import Path
from time import perf_counter

import pytest
from fastapi.testclient import TestClient
from app.main import app

DATA = json.loads((Path(__file__).parent / "fixtures" / "ai-golden-v1.json").read_text())
HEADERS = {"X-Internal-Token": "phase12-test-token"}

@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("AI_ENABLED", "true")
    monkeypatch.setenv("ANALYTICS_INTERNAL_TOKEN", "phase12-test-token")
    return TestClient(app)

@pytest.mark.parametrize("case", DATA["cases"], ids=lambda c: c["id"])
def test_golden_evidence(client, case):
    body = {"question": case["question"], "sources": case["sources"], "provider": "mock"}
    start = perf_counter()
    response = client.post("/v1/ai/answer", headers=HEADERS, json=body)
    elapsed = perf_counter() - start
    assert response.status_code == 200
    result = response.json()
    assert result["sourceIds"] == case["expected"]
    assert result["provider"] == "mock"
    assert result["promptVersion"] == "learning-assistant-v1"
    if case["expected"]:
        assert any(s["id"] in result["sourceIds"] and result["answer"] in s["text"] for s in case["sources"])
    else:
        assert "could not find relevant evidence" in result["answer"]
    print(f"{case['id']}: {elapsed * 1000:.2f} ms")


def test_provider_failure_falls_back(client, monkeypatch):
    monkeypatch.delenv("AI_BASE_URL", raising=False)
    result = client.post("/v1/ai/answer", headers=HEADERS, json={"question": "Python lists", "sources": DATA["cases"][0]["sources"], "provider": "openai-compatible"})
    assert result.status_code == 200
    assert result.json()["fallback"] is True
    assert result.json()["sourceIds"] == ["python-1"]


def test_untrusted_extra_tool_argument(client):
    response = client.post("/v1/ai/answer", headers=HEADERS, json={"question": "Python lists", "sources": [], "tool": "execute_sql"})
    assert response.status_code == 422


def test_disabled_ai_health_survives(client, monkeypatch):
    monkeypatch.setenv("AI_ENABLED", "false")
    assert client.post("/v1/ai/answer", headers=HEADERS, json={"question": "Python lists", "sources": []}).status_code == 503
    assert client.get("/health").status_code == 200
