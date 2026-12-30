"""Scope, write, redaction-before-storage, idempotency and failure reporting."""

from datetime import datetime, timezone

import pytest

from app.store import StoreError
from app.tools import Scope, list_memory, recall, write_memory

NOW = datetime(2026, 12, 30, 9, 0, tzinfo=timezone.utc)


def _write(b, scope, content="quarterly budget review notes", tier="long_term", **kw):
    return write_memory(b, scope, tier=tier, content=content, now=NOW, **kw)


def test_no_cross_tenant_read(backends, alice):
    _write(backends, alice, "budget review with alice")
    same_user_other_tenant = Scope("tenant-b", "alice")
    assert recall(backends, same_user_other_tenant, query="budget review", now=NOW)["items"] == []
    assert list_memory(backends, same_user_other_tenant, "long_term") == []


def test_no_cross_user_read(backends, alice, bob):
    _write(backends, alice, "budget review for alice")
    assert recall(backends, bob, query="budget review", now=NOW)["items"] == []
    assert list_memory(backends, bob, "long_term") == []


def test_scope_identifiers_are_validated():
    with pytest.raises(ValueError):
        Scope("tenant a", "alice")
    with pytest.raises(ValueError):
        Scope("tenant-a", "")
    with pytest.raises(ValueError):
        Scope("tenant-a", "x" * 65)


def test_write_stores_redacted_content_and_provenance(backends, alice):
    _write(backends, alice, content="mail jane@example.com, SSN 123-45-6789",
           provenance={"source": "form", "email": "j@example.org"})
    stored = list_memory(backends, alice, "long_term")[0]
    assert stored["content"] == "mail [REDACTED_EMAIL], SSN [REDACTED_ID]"
    assert stored["provenance"] == {"source": "form", "email": "[REDACTED_EMAIL]"}
    raw_tier_rows = backends.tiers["long_term"]._rows.values()
    assert all("jane@example.com" not in str(row) and "123-45-6789" not in str(row) for row in raw_tier_rows)


def test_episodic_archive_copy_is_redacted_too(backends, alice, archive):
    write_memory(backends, alice, tier="episodic", content="summary for ops@example.net", now=NOW)
    archived = list(archive._objects.values())
    assert len(archived) == 1
    assert "ops@example.net" not in archived[0]["content"]


def test_idempotency_key_returns_the_same_item_and_does_not_duplicate(backends, alice):
    first = _write(backends, alice, idempotency_key="order-42")
    second = _write(backends, alice, content="changed text", idempotency_key="order-42")
    assert first["id"] == second["id"]
    assert len(list_memory(backends, alice, "long_term")) == 1


def test_unknown_tier_is_rejected(backends, alice):
    with pytest.raises(ValueError):
        write_memory(backends, alice, tier="gossip", content="x", now=NOW)


def test_backend_failure_is_reported_not_treated_as_success(backends, alice):
    class Broken:
        tier = "long_term"

        def put(self, item):
            raise ConnectionError("timeout")

    backends.tiers["long_term"] = Broken()
    with pytest.raises(StoreError):
        _write(backends, alice)


def test_write_with_ttl_only_shortens_retention(backends, alice):
    long_item = _write(backends, alice, ttl_days=400)
    short_item = _write(backends, alice, content="short note", ttl_days=5)
    assert (long_item["expires_at"] - NOW).days == 365
    assert (short_item["expires_at"] - NOW).days == 5
