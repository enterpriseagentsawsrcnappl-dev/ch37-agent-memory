# Request flow: one write and one recall

This sequence follows `POST /v1/memory/items` (a write) and `POST /v1/memory/recall`. Scope comes from headers, the content is redacted before any store call, and a backend failure becomes a 503 rather than a success.

```mermaid
sequenceDiagram
  participant C as Caller
  participant API as app/main.py
  participant T as app/tools.py
  participant R as redact
  participant S as TierStore
  C->>API: POST /v1/memory/items with tenant and user headers
  API->>API: get_scope (401 if missing, 400 if invalid)
  API->>T: write_memory(scope, tier, content, idempotency_key)
  alt idempotency key already stored
    T->>S: get(tenant, user, derived id)
    S-->>T: existing item
    T-->>API: existing item (no duplicate)
  else new item
    T->>R: redact(content) and redact_value(provenance)
    T->>S: put(item with expires_at from retention)
    alt backend error
      S--xT: exception
      T-->>API: StoreError
      API-->>C: 503 store_unavailable, nothing reported as saved
    else stored
      S-->>T: stored item
      T-->>API: item
      API-->>C: 201 with redacted content
    end
  end
  C->>API: POST /v1/memory/recall
  API->>T: recall(scope, query, budget)
  T->>S: scan(tenant, user) for each tier
  T->>T: drop expired items, rank by term overlap, apply size budget
  T-->>API: items, used_chars, budget_chars (trusted false)
  API-->>C: 200 RecallOut
```
