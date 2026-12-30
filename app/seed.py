"""Demo data: synthetic tenant and user with obviously fake identifiers. No real personal data.

Seeding uses idempotency keys, so starting the API twice does not duplicate the demo items.
The seeded text contains fake identifiers on purpose, so the redaction is visible in the demo.
"""

from __future__ import annotations

from app.tools import Backends, Scope, write_memory

DEMO_SCOPE = Scope("tenant-demo", "user-001")
OTHER_SCOPE = Scope("tenant-demo", "user-002")

DEMO_ITEMS = [
    ("long_term", "fact", "Prefers a weekly summary email sent to demo.person@example.com", "seed-pref-1"),
    ("long_term", "fact", "Account reference ACC-100001 is the household account, plan Standard", "seed-acct-1"),
    ("long_term", "fact", "Preferred contact by phone 555-010-0199 after 5pm", "seed-phone-1"),
    ("short_term", "note", "Asked about the quarterly budget review on Friday", "seed-short-1"),
    ("episodic", "run_summary", "Answered a question about the budget review schedule", "seed-epi-1"),
]
OTHER_ITEMS = [
    ("long_term", "fact", "Prefers paper statements, contact at other.person@example.org", "seed-other-1"),
]


def seed(b: Backends) -> int:
    count = 0
    for tier, kind, content, key in DEMO_ITEMS:
        write_memory(b, DEMO_SCOPE, tier=tier, kind=kind, content=content, idempotency_key=key)
        count += 1
    for tier, kind, content, key in OTHER_ITEMS:
        write_memory(b, OTHER_SCOPE, tier=tier, kind=kind, content=content, idempotency_key=key)
        count += 1
    return count
