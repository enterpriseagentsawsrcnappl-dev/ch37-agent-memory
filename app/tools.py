"""Plain-Python memory tools. The only place where memory is read, written or erased.

Rules enforced here (the REST routes and the MCP tools both call these functions):
  * every read and write is scoped to (tenant_id, user_id); the scope comes from the gateway,
    never from the model;
  * identifiers and email addresses are redacted BEFORE anything is stored;
  * recall ranks by term overlap and stops at a size budget;
  * items expire by tier retention; a removal request deletes all of one user's memory.
"""

from __future__ import annotations

import re
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any

from app.config import Settings
from app.store import TIERS, Archive, Policies, StoreError

ID_NAMESPACE = uuid.UUID("6f1f0c1e-37a0-4c3b-9d0e-0c0ffee00037")
_SCOPE_PART = re.compile(r"^[A-Za-z0-9_.-]{1,64}$")
_WORD = re.compile(r"[a-z0-9]+")
MIN_DAYS, MAX_DAYS = 1, 3650

# Order matters: identifiers and cards are replaced before phone numbers, so a card number
# is never half-matched as a phone number.
REDACTION_RULES: tuple[tuple[str, re.Pattern[str], str], ...] = (
    ("email", re.compile(r"[A-Za-z0-9._%+-]+@(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,}"), "[REDACTED_EMAIL]"),
    ("us_ssn", re.compile(r"\b\d{3}[- ]\d{2}[- ]\d{4}\b"), "[REDACTED_ID]"),
    ("account_id", re.compile(r"\b(?:ACC|MBR|CUST|acc|mbr|cust)-\d{4,12}\b"), "[REDACTED_ID]"),
    ("card_number", re.compile(r"\b(?:\d[ -]?){12,18}\d\b"), "[REDACTED_CARD]"),
    ("phone", re.compile(r"(?<!\d)(?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]?\d{3}[ .-]\d{4}(?!\d)"), "[REDACTED_PHONE]"),
)


def redact(text: str) -> str:
    """Replace identifiers, card numbers, phone numbers and email addresses with fixed tokens."""
    for _, pattern, token in REDACTION_RULES:
        text = pattern.sub(token, text)
    return text


def redact_value(value: Any) -> Any:
    """Redacts every string inside a nested dict or list. Other values pass through unchanged."""
    if isinstance(value, str):
        return redact(value)
    if isinstance(value, dict):
        return {k: redact_value(v) for k, v in value.items()}
    if isinstance(value, list):
        return [redact_value(v) for v in value]
    return value


@dataclass(frozen=True)
class Scope:
    tenant_id: str
    user_id: str

    def __post_init__(self) -> None:
        for part in (self.tenant_id, self.user_id):
            if not _SCOPE_PART.match(part or ""):
                raise ValueError("invalid scope identifier")


@dataclass
class Backends:
    tiers: dict[str, Any]
    archive: Archive | None
    policies: Policies
    settings: Settings


class RetentionError(ValueError):
    pass


def _now(now: datetime | None) -> datetime:
    return now or datetime.now(timezone.utc)


def _check_tier(tier: str) -> None:
    if tier not in TIERS:
        raise ValueError(f"unknown tier: {tier}")


def retention_days(b: Backends, tenant_id: str, tier: str) -> int:
    _check_tier(tier)
    stored = b.policies.get(tenant_id, tier)
    if stored is not None:
        return stored
    return {"short_term": b.settings.retention_days_short_term,
            "long_term": b.settings.retention_days_long_term,
            "episodic": b.settings.retention_days_episodic}[tier]


def set_retention(b: Backends, tenant_id: str, tier: str, days: int) -> int:
    _check_tier(tier)
    if not MIN_DAYS <= days <= MAX_DAYS:
        raise RetentionError(f"days must be between {MIN_DAYS} and {MAX_DAYS}")
    b.policies.set(tenant_id, tier, days)
    return days


def write_memory(b: Backends, scope: Scope, *, tier: str, content: str, kind: str = "note",
                 provenance: dict[str, Any] | None = None, idempotency_key: str | None = None,
                 ttl_days: int | None = None, now: datetime | None = None) -> dict[str, Any]:
    """Stores one redacted item. A repeated idempotency_key returns the stored item, not a duplicate."""
    _check_tier(tier)
    current = _now(now)
    if idempotency_key:
        item_id = str(uuid.uuid5(ID_NAMESPACE, f"{scope.tenant_id}|{scope.user_id}|{tier}|{idempotency_key}"))
        existing = b.tiers[tier].get(scope.tenant_id, scope.user_id, item_id)
        if existing is not None:
            return existing
    else:
        item_id = str(uuid.uuid4())
    days = retention_days(b, scope.tenant_id, tier)
    if ttl_days is not None:
        days = min(days, ttl_days)  # a caller may shorten retention, never extend it
    item = {
        "id": item_id, "tenant_id": scope.tenant_id, "user_id": scope.user_id, "tier": tier, "kind": kind,
        "content": redact(content), "provenance": redact_value(provenance or {}),
        "created_at": current, "expires_at": current + timedelta(days=days),
    }
    try:
        stored = b.tiers[tier].put(item)
        if tier == "episodic" and b.archive is not None:
            b.archive.put(item)
    except Exception as exc:  # backend failure: report it, never count it as a write
        raise StoreError(f"write to {tier} failed") from exc
    return stored


def _words(text: str) -> set[str]:
    return set(_WORD.findall(text.lower()))


def _is_live(item: dict[str, Any], now: datetime) -> bool:
    expires = item.get("expires_at")
    return expires is None or (expires if expires.tzinfo else expires.replace(tzinfo=timezone.utc)) > now


def recall(b: Backends, scope: Scope, *, query: str, budget_chars: int | None = None,
           now: datetime | None = None) -> dict[str, Any]:
    """Most relevant live items for the query, across the user's tiers, within a character budget."""
    budget = budget_chars or b.settings.recall_budget_chars
    current = _now(now)
    terms = _words(query)
    ranked: list[tuple[int, datetime, str, dict[str, Any]]] = []
    for tier in TIERS:
        for item in b.tiers[tier].scan(scope.tenant_id, scope.user_id):
            if not _is_live(item, current):
                continue
            overlap = len(terms & _words(item["content"]))
            if overlap:
                ranked.append((overlap, item["created_at"], item["id"], item))
    ranked.sort(key=lambda r: (r[0], r[1], r[2]), reverse=True)
    items: list[dict[str, Any]] = []
    used = 0
    for overlap, _, _, item in ranked:
        size = len(item["content"])
        if used + size > budget:
            continue  # skip items that do not fit; smaller, less relevant ones may still fit
        used += size
        items.append({"id": item["id"], "tier": item["tier"], "kind": item["kind"], "content": item["content"],
                      "relevance": overlap, "created_at": item["created_at"], "trusted": False})
    return {"items": items, "used_chars": used, "budget_chars": budget}


def list_memory(b: Backends, scope: Scope, tier: str) -> list[dict[str, Any]]:
    _check_tier(tier)
    return b.tiers[tier].scan(scope.tenant_id, scope.user_id)


def delete_item(b: Backends, scope: Scope, tier: str, item_id: str) -> bool:
    _check_tier(tier)
    removed = b.tiers[tier].delete(scope.tenant_id, scope.user_id, item_id)
    if tier == "episodic" and b.archive is not None:
        b.archive.delete(scope.tenant_id, scope.user_id, item_id)
    return removed


def remove_user_memory(b: Backends, tenant_id: str, user_id: str) -> dict[str, int]:
    """Removal request: deletes every tier and the episodic archive for one user in one tenant."""
    scope = Scope(tenant_id, user_id)
    counts = {tier: b.tiers[tier].delete_user(scope.tenant_id, scope.user_id) for tier in TIERS}
    counts["archive"] = b.archive.delete_user(scope.tenant_id, scope.user_id) if b.archive else 0
    return counts


def purge_expired(b: Backends, now: datetime | None = None) -> dict[str, int]:
    """Retention job: removes items whose retention period has ended. Safe to run repeatedly."""
    current = _now(now)
    return {tier: b.tiers[tier].delete_expired(current) for tier in TIERS}
