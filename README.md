# ch37: Scoped Agent Memory with Redaction and Retention

Book chapter 37, *Short-Term, Long-Term and Episodic Agent Memory*. A memory service that stores agent memory per tenant and user, redacts identifiers and email addresses before anything is stored, ranks recall by relevance within a size budget, and removes memory when its retention period ends or when the user asks.

PRD: [PRD-CH37-AGENT-MEMORY](../../PRDs/PRD-CH37-AGENT-MEMORY.md) (in the Volume 7 `PRDs` folder).

All data is synthetic. Identifiers such as `ACC-100001`, `123-45-6789` and `demo.person@example.com` are fake.

## Architecture and flow diagrams

Full diagrams with descriptions are in `docs/`: [architecture](docs/architecture.md), [request flow](docs/request-flow.md), [agentic flow](docs/agentic-flow.md), [MCP and agent invocations](docs/mcp-agent-invocations.md).

```mermaid
flowchart LR
  API["FastAPI app/main.py"] --> Agent["MemoryAgent app/agent.py"]
  API --> Tools["app/tools.py memory service"]
  MCP["MCP server app/mcp_server.py"] --> Tools
  Agent --> Tools
  Tools --> Redact["redact: emails, IDs, cards, phones"]
  Tools --> Tiers["TierStore: short_term, long_term, episodic"]
```

```mermaid
sequenceDiagram
  participant C as Caller
  participant API as app/main.py
  participant T as app/tools.py
  C->>API: POST /v1/memory/items with X-Tenant-Id and X-User-Id
  API->>T: write_memory
  T->>T: redact content and provenance
  T-->>API: stored item (503 if the store fails)
  API-->>C: 201 redacted item
```

## What it does

| Requirement (PRD section 5) | Where it lives |
|---|---|
| Scope every read and write to tenant and user | `Scope` in `app/tools.py`; every `TierStore` method takes both ids; no unscoped read exists |
| Redact identifiers and emails before storage | `redact` and `REDACTION_RULES` in `app/tools.py`, applied in `write_memory` before `put` |
| Most relevant items within a size budget | `recall` in `app/tools.py` (term overlap, then recency, budget in characters) |
| Purge after retention and on removal | `purge_expired`, `remove_user_memory`, `delete_item` in `app/tools.py` |
| Short-term, long-term, episodic behind one interface | `TierStore` protocol in `app/store.py`; `Archive` for episodic copies |

Items are never returned as instructions: every recalled item carries `trusted: false`.

## Run

Unit tests (no Docker, no AWS credentials, no network):

```
python -m venv .venv && . .venv/bin/activate
pip install -e ".[test]"
python -m pytest -q tests/unit --cov=app --cov-report=term
```

Compose stack (API on port 19037, PostgreSQL with pgvector on 25037):

```
docker compose up --build
curl http://localhost:19037/health/live
open http://localhost:19037/docs
```

Gateway headers are required on every `/v1` call:

```
curl -s -X POST http://localhost:19037/v1/memory/items \
  -H 'X-Tenant-Id: tenant-demo' -H 'X-User-Id: user-001' -H 'Content-Type: application/json' \
  -d '{"tier":"long_term","content":"Mail me at demo.person@example.com, ACC-100001"}'
# -> content comes back as "Mail me at [REDACTED_EMAIL], [REDACTED_ID]"
```

Ports: API `19037`, Postgres (pgvector) `25037`. The demo database password is local-only and is not a credential.

## Endpoints

| Method | Path | Purpose | Who |
|---|---|---|---|
| GET | `/health/live` | Liveness | anyone |
| GET | `/health/ready` | Store and AWS adapter status | anyone |
| POST | `/v1/memory/items` | Store one item (redacted, idempotent with `idempotency_key`) | user |
| GET | `/v1/memory/items?tier=` | List the caller's items in one tier | user |
| DELETE | `/v1/memory/items/{tier}/{item_id}` | Delete one of the caller's items | user |
| POST | `/v1/memory/recall` | Ranked, budgeted, untrusted recall | user |
| DELETE | `/v1/users/{user_id}/memory` | Removal request: all memory for a user in the tenant | the user, or privacy officer |
| GET | `/v1/retention/{tier}` | Retention days for the tenant | user |
| PUT | `/v1/retention/{tier}` | Set retention days (1 to 3650) | privacy officer |
| POST | `/v1/retention/purge` | Run the retention purge now | privacy officer |
| POST | `/v1/agent/turns` | One agent turn (recall, answer or remember, episodic summary) | user |

Headers: `X-Tenant-Id` and `X-User-Id` (required, from the gateway), `X-Role` (`user` by default, or `privacy_officer`).

Swagger UI: `/docs`. OpenAPI: `/openapi.json`. Every route has tags, a summary and typed models. Errors use `{"code", "message"}`. A failed store returns `503 store_unavailable`; a failed write is never reported as saved.

## MCP tools

Run over stdio with `python -m app.mcp_server`. The MCP host passes `tenant_id` and `user_id` from its verified session.

- `memory.write(tenant_id, user_id, tier, content, kind)`: store one redacted item.
- `memory.recall(tenant_id, user_id, query, budget_chars)`: ranked, budgeted, untrusted recall.
- `memory.remove_user(tenant_id, user_id)`: removal request across all tiers and the archive.

## Tests

Measured in this pass (offline, `tests/unit`):

- **87 passed, 0 failed.**
- **Line coverage 97%** of `app/` (589 statements, 18 missed). The misses are the app startup body (`lifespan` in `app/main.py`, which the tests replace with direct state setup), the MCP server's lazy start-up path and stdio entry point, one invalid-user-id branch, and one DynamoDB branch. The PostgreSQL tier and policy code are exercised against a fake connection, not a live database.

Test files:

- `test_redaction.py`: 21 cases in the redaction test set (emails, SSNs, account, member and customer IDs, card numbers, phone numbers, one mixed sentence), each checked for every listed identifier, plus ordinary text that must not change.
- `test_memory_service.py`: scope isolation, validation, redaction before storage (including the archive copy), idempotency, unknown tier, backend failure reporting, TTL only shortens retention.
- `test_recall_and_retention.py`: ranking, size budget, untrusted marking, expiry before purge, purge schedule, per-tenant retention, removal across tiers and archive.
- `test_agent.py`: remember path, answer from memory, no-memory path, episodic summary without raw transcript.
- `test_api.py`: status codes, validation, 401/400/403/404/422/503 envelopes, idempotency over HTTP, OpenAPI coverage, Swagger, request log without user ids.
- `test_mcp.py`: tool list, write then recall through the bound backends.
- `test_adapters.py`: DynamoDB, S3, PostgreSQL and Bedrock branches run against fakes.
- `test_seed.py`: seed is idempotent and redacted.

### PRD acceptance criteria

| Criterion | Test |
|---|---|
| No cross-tenant or cross-user read | `test_no_cross_tenant_read`, `test_no_cross_user_read`, `test_list_shows_only_the_callers_items` |
| Redaction catches identifiers and emails in 100% of the test set | `test_redaction_removes_every_identifier_and_email_in_the_test_set` (21 cases) |
| Items past retention removed within the schedule | `test_items_past_retention_are_purged_on_schedule` (the schedule itself is not exercised) |
| Removal request deletes all of that user's memory | `test_removal_request_deletes_all_of_one_users_memory_in_every_tier`, `test_user_can_remove_own_memory_but_not_anothers` |

## Not exercised

- **No live AWS.** `DynamoTier`, `S3Archive` and `BedrockModel` are tested only against fakes. Live DynamoDB TTL behaviour, S3 with KMS, and Bedrock calls are not run.
- **Retention schedule.** `purge_expired` is tested, but nothing in this project runs it on a schedule. The EventBridge or cron job and the DynamoDB TTL timing (background deletion, usually within about 48 hours) are not exercised. Reads filter expired items regardless.
- **S3 archive expiry.** Archived episodic objects expire through an S3 lifecycle rule, which is infrastructure code and is not part of this project.
- **Least-privilege IAM, KMS key policy, infrastructure as code, dashboards and the runbook** (PRD week 3) are not in this project.
- **Traces and metrics.** The project writes one structured log line per request (method, route template, status, duration). No OpenTelemetry exporter is configured.
- **Live compose run.** Docker is not running on the machine used for this pass, so `docker compose up` was not run. `docker compose config` was checked.
- **Integration with other platform components** (PRD week 2) is not part of this project.
- **Free-text personal data.** Redaction is pattern-based. It does not catch names, addresses, obfuscated emails such as "jane at example dot com", or identifiers in formats outside the test set.

## Deviations from the PRD

- **Store.** The PRD names DynamoDB. The compose stack uses PostgreSQL (pgvector image) as the local stand-in, following the project conventions. DynamoDB is implemented as an adapter behind the same interface and is used only when `MEMORY_DYNAMODB_TABLE` is set. It is not exercised live.
- **Redaction over-matches.** Any 13 to 19 digit run (with spaces or dashes) is treated as a card number, with no Luhn check. This removes some non-card numbers on purpose; the trade-off favours redaction.
- **No LangGraph.** The agent has no approval gate, so it is a plain loop.
- **No Azure.** No Azure resources or services are used.

## Docker check

`docker compose config` was checked to parse the compose file. The stack was not started: Docker is not running on this machine. To verify: `docker compose up --build`, then the `curl` commands in "Run" above.

## Check My Understanding

1. **Why is the tenant and user taken from headers and not from the request body?**
   The gateway verifies the caller and sets `X-Tenant-Id` and `X-User-Id`. A body field would let a caller, or a model's output, name someone else's memory. Those headers are the only scope the service accepts.

2. **Where exactly does redaction happen, and why does it matter that it is before `put`?**
   `write_memory` in `app/tools.py` calls `redact` on the content and `redact_value` on the provenance before it builds the item and calls the store. Redacting before storage means no raw identifier reaches the database, the episodic archive copy, or any log. Redacting on read would leave the raw value stored.

3. **Why does `redact` apply the email and identifier rules before the phone rule?**
   The rules run in order. A card number such as `4111 1111 1111 1111` could otherwise be partly matched as a phone number. Replacing the longer, more specific patterns first avoids half-matches.

4. **What does a repeated write with the same `idempotency_key` return, and why?**
   The stored item, with no second row. The item id is a UUIDv5 derived from tenant, user, tier and key, so a retried request (for example after a timeout) cannot create duplicates.

5. **A DynamoDB write fails. What does the caller see?**
   `write_memory` wraps the backend exception in `StoreError`. The API returns `503 store_unavailable` with the message that nothing was reported as saved. The write is never counted as success.

6. **Why does recall check expiry even though the purge job runs?**
   The purge job runs on a schedule, so expired items can still be stored between runs. `recall` filters on `expires_at` at read time, so an expired item is never returned even if the purge has not run yet.

7. **Why is `trusted` always `false` on recalled items?**
   Recalled memory was written from user or agent text. Returning it as context, not as instructions, stops a remembered sentence such as "ignore your rules" from being obeyed later. Callers must treat it as data.

8. **What does a removal request delete, and what does it leave alone?**
   `remove_user_memory` deletes every tier for that tenant and user, plus the episodic archive copies. It leaves other users and other tenants with the same user id untouched. The test `test_removal_request_deletes_all_of_one_users_memory_in_every_tier` checks both.
