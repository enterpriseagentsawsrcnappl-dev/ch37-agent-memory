"""Redaction test set. Every case must lose each listed identifier or email (100% of the set)."""

import pytest

from app.tools import redact, redact_value

# (name, input text, substrings that must NOT survive redaction)
REDACTION_CASES = [
    ("email_plain", "Contact jane.doe@example.com today", ["jane.doe@example.com"]),
    ("email_plus_subdomain", "Reach x+tag@mail.corp.example.co.uk", ["x+tag@mail.corp.example.co.uk"]),
    ("email_uppercase", "Owner is JANE_DOE@EXAMPLE.COM", ["JANE_DOE@EXAMPLE.COM"]),
    ("email_in_json", '{"mail": "a_b-c@example.org"}', ["a_b-c@example.org"]),
    ("two_emails", "a@example.com and b.c@example.net", ["a@example.com", "b.c@example.net"]),
    ("email_sentence_end", "Write to ops@example.io.", ["ops@example.io"]),
    ("ssn_dashed", "SSN 123-45-6789 on file", ["123-45-6789"]),
    ("ssn_spaced", "SSN 123 45 6789 on file", ["123 45 6789"]),
    ("account_upper", "Account ACC-100001 is active", ["ACC-100001"]),
    ("account_lower", "see acc-204455 for details", ["acc-204455"]),
    ("member_id", "Member MBR-9988776 enrolled", ["MBR-9988776"]),
    ("customer_id", "Customer CUST-55512 called", ["CUST-55512"]),
    ("card_spaced", "Card 4111 1111 1111 1111 used", ["4111 1111 1111 1111"]),
    ("card_dashed", "Card 4111-1111-1111-1111 used", ["4111-1111-1111-1111"]),
    ("card_15_digits", "Card 378282246310005 used", ["378282246310005"]),
    ("card_no_separators", "Card 4111111111111111 used", ["4111111111111111"]),
    ("phone_dashed", "Call 555-010-0199 after five", ["555-010-0199"]),
    ("phone_parens", "Call (555) 010-0199 after five", ["(555) 010-0199"]),
    ("phone_country_code", "Call +1 555 010 0199 after five", ["555 010 0199"]),
    ("phone_dots", "Call 555.010.0199 after five", ["555.010.0199"]),
    (
        "mixed_sentence",
        "SSN 123-45-6789, mail a@b.io, ACC-100002, phone 555.010.0199, card 4111111111111111",
        ["123-45-6789", "a@b.io", "ACC-100002", "555.010.0199", "4111111111111111"],
    ),
]

# Ordinary text that must not be changed (guards against over-redaction).
UNCHANGED_CASES = [
    "Quarterly report due on 2026-12-30",
    "Version 1.2.3 shipped in order 12345",
    "Budget review moved to room 4B",
]


@pytest.mark.parametrize("name,text,forbidden", REDACTION_CASES, ids=[c[0] for c in REDACTION_CASES])
def test_redaction_removes_every_identifier_and_email_in_the_test_set(name, text, forbidden):
    out = redact(text)
    for secret in forbidden:
        assert secret not in out, f"{name}: {secret!r} survived in {out!r}"
    assert "[REDACTED_" in out


@pytest.mark.parametrize("text", UNCHANGED_CASES)
def test_redaction_leaves_ordinary_text_unchanged(text):
    assert redact(text) == text


def test_redact_value_masks_nested_strings_and_keeps_other_values():
    out = redact_value({"notes": ["mail jane@example.com", {"id": "SSN 123-45-6789"}], "count": 3, "flag": None})
    assert out == {"notes": ["mail [REDACTED_EMAIL]", {"id": "SSN [REDACTED_ID]"}], "count": 3, "flag": None}


def test_redaction_set_covers_every_rule():
    from app.tools import REDACTION_RULES

    tokens = {token for _, _, token in REDACTION_RULES}
    assert {"[REDACTED_EMAIL]", "[REDACTED_ID]", "[REDACTED_CARD]", "[REDACTED_PHONE]"} <= tokens
    assert len(REDACTION_CASES) >= 20
