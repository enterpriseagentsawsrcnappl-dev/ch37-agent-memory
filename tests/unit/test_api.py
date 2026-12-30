import pytest
from fastapi.testclient import TestClient

from app import main
from app.agent import MemoryAgent
from app.llm import OfflineModel
from app.seed import seed
from app.store import TIERS, MemoryArchive, MemoryPolicies, MemoryTier
from app.tools import Backends
from app.config import Settings

ALICE = {"X-Tenant-Id": "tenant-a", "X-User-Id": "alice"}
BOB = {"X-Tenant-Id": "tenant-a", "X-User-Id": "bob"}
OFFICER = {"X-Tenant-Id": "tenant-a", "X-User-Id": "officer-1", "X-Role": "privacy_officer"}


@pytest.fixture
def backends():
    settings = Settings(model_provider="offline")
    b = Backends(tiers={t: MemoryTier(t) for t in TIERS}, archive=MemoryArchive(), policies=MemoryPolicies(),
                 settings=settings)
    seed(b)
    return b


@pytest.fixture
def client(backends):
    # The lifespan (startup) is not run here; the same state it builds is set directly.
    main._state["backends"] = backends
    main._state["agent"] = MemoryAgent(backends, OfflineModel())
    return TestClient(main.app)


def test_health_live(client):
    assert client.get("/health/live").json() == {"status": "ok"}


def test_health_ready_reports_adapters_off_by_default(client):
    body = client.get("/health/ready").json()
    assert body["store"] == "memory" and body["aws_adapters"] == {"dynamodb": False, "s3_archive": False}


def test_missing_scope_headers_are_unauthenticated(client):
    r = client.get("/v1/memory/items", params={"tier": "long_term"})
    assert r.status_code == 401 and r.json()["code"] == "unauthenticated"


def test_invalid_scope_is_rejected(client):
    r = client.get("/v1/memory/items", params={"tier": "long_term"},
                   headers={"X-Tenant-Id": "bad/tenant", "X-User-Id": "alice"})
    assert r.status_code == 400 and r.json()["code"] == "invalid_scope"


def test_write_returns_201_and_redacted_content(client):
    r = client.post("/v1/memory/items", headers=ALICE,
                    json={"tier": "long_term", "content": "mail jane@example.com, ACC-100009", "kind": "fact"})
    body = r.json()
    assert r.status_code == 201
    assert body["content"] == "mail [REDACTED_EMAIL], [REDACTED_ID]"


def test_write_validation_errors_use_the_error_envelope(client):
    r = client.post("/v1/memory/items", headers=ALICE, json={"tier": "gossip", "content": "x"})
    assert r.status_code == 422 and r.json()["code"] == "validation_error"
    r = client.post("/v1/memory/items", headers=ALICE, json={"tier": "long_term", "content": ""})
    assert r.status_code == 422 and r.json()["code"] == "validation_error"


def test_idempotency_key_over_http_does_not_duplicate(client):
    payload = {"tier": "long_term", "content": "pay by card", "idempotency_key": "req-1"}
    first = client.post("/v1/memory/items", headers=ALICE, json=payload).json()
    second = client.post("/v1/memory/items", headers=ALICE, json=payload).json()
    assert first["id"] == second["id"]


def test_list_shows_only_the_callers_items(client):
    client.post("/v1/memory/items", headers=ALICE, json={"tier": "long_term", "content": "alice fact"})
    client.post("/v1/memory/items", headers=BOB, json={"tier": "long_term", "content": "bob fact"})
    bob_items = client.get("/v1/memory/items", params={"tier": "long_term"}, headers=BOB).json()
    assert [i["content"] for i in bob_items] == ["bob fact"]


def test_delete_item_then_not_found(client):
    item = client.post("/v1/memory/items", headers=ALICE, json={"tier": "long_term", "content": "temp fact"}).json()
    assert client.delete(f"/v1/memory/items/long_term/{item['id']}", headers=ALICE).json() == {"deleted": True}
    r = client.delete(f"/v1/memory/items/long_term/{item['id']}", headers=ALICE)
    assert r.status_code == 404 and r.json()["code"] == "not_found"


def test_recall_returns_budgeted_untrusted_items(client):
    r = client.post("/v1/memory/recall", headers=ALICE, json={"query": "budget review friday"})
    body = r.json()
    assert r.status_code == 200
    assert body["used_chars"] <= body["budget_chars"]
    assert all(item["trusted"] is False for item in body["items"])


def test_recall_query_length_is_validated(client):
    r = client.post("/v1/memory/recall", headers=ALICE, json={"query": ""})
    assert r.status_code == 422


def test_user_can_remove_own_memory_but_not_anothers(client):
    client.post("/v1/memory/items", headers=BOB, json={"tier": "long_term", "content": "bob fact"})
    client.post("/v1/memory/items", headers=ALICE, json={"tier": "long_term", "content": "alice fact"})
    assert client.delete("/v1/users/bob/memory", headers=ALICE).status_code == 403
    r = client.delete("/v1/users/alice/memory", headers=ALICE)
    assert r.status_code == 200 and set(r.json()["removed"]) == {"short_term", "long_term", "episodic", "archive"}
    assert client.get("/v1/memory/items", params={"tier": "long_term"}, headers=ALICE).json() == []
    assert len(client.get("/v1/memory/items", params={"tier": "long_term"}, headers=BOB).json()) == 1


def test_privacy_officer_can_remove_a_user_in_the_same_tenant(client):
    assert client.delete("/v1/users/bob/memory", headers=OFFICER).status_code == 200


def test_retention_read_and_officer_only_update(client):
    assert client.get("/v1/retention/long_term", headers=ALICE).json() == {"tier": "long_term", "days": 365}
    assert client.put("/v1/retention/long_term", headers=ALICE, json={"days": 30}).status_code == 403
    assert client.put("/v1/retention/long_term", headers=OFFICER, json={"days": 30}).json() == {"tier": "long_term", "days": 30}


def test_retention_days_out_of_range_is_422(client):
    r = client.put("/v1/retention/long_term", headers=OFFICER, json={"days": 0})
    assert r.status_code == 422 and r.json()["code"] == "validation_error"


def test_purge_is_officer_only(client):
    assert client.post("/v1/retention/purge", headers=ALICE).status_code == 403
    body = client.post("/v1/retention/purge", headers=OFFICER).json()
    assert set(body["purged"]) == set(TIERS)


def test_agent_turn_returns_trace_and_writes(client):
    r = client.post("/v1/agent/turns", headers=ALICE, json={"message": "remember: I prefer short updates"})
    body = r.json()
    assert r.status_code == 200 and body["answer"] == "Saved to long-term memory."
    assert body["trace"] and len(body["written"]) == 2


def test_store_failure_returns_503_and_does_not_claim_success(client, backends):
    class Down:
        tier = "long_term"

        def put(self, item):
            raise ConnectionError("down")

    backends.tiers["long_term"] = Down()
    r = client.post("/v1/memory/items", headers=ALICE, json={"tier": "long_term", "content": "fact"})
    assert r.status_code == 503 and r.json()["code"] == "store_unavailable"
    assert "saved" in r.json()["message"]


def test_openapi_documents_every_route_with_summary_and_tags(client):
    spec = client.get("/openapi.json").json()
    assert "/v1/memory/items" in spec["paths"] and "/v1/retention/{tier}" in spec["paths"]
    for path, methods in spec["paths"].items():
        if path.startswith("/health"):
            continue
        for method, op in methods.items():
            assert op.get("summary"), f"{method} {path} has no summary"
            assert op.get("tags"), f"{method} {path} has no tags"


def test_swagger_ui_is_served(client):
    assert client.get("/docs").status_code == 200


def test_request_log_has_no_user_identifier(client, caplog):
    with caplog.at_level("INFO", logger="memory.request"):
        client.get("/v1/memory/items", params={"tier": "long_term"},
                   headers={"X-Tenant-Id": "tenant-a", "X-User-Id": "user-secret-77"})
    assert caplog.records and "user-secret-77" not in caplog.text
