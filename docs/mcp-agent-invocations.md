# MCP and agent invocations

The MCP server (`python -m app.mcp_server`, FastMCP) exposes three tools over stdio. The MCP host passes `tenant_id` and `user_id` from its verified session; the model cannot choose them.

```mermaid
sequenceDiagram
  participant H as MCP host
  participant MCP as app/mcp_server.py
  participant T as app/tools.py
  H->>MCP: memory.write(tenant_id, user_id, tier, content)
  MCP->>T: write_memory (redacted before storage)
  T-->>MCP: item
  MCP-->>H: id, tier, redacted content
  H->>MCP: memory.recall(tenant_id, user_id, query, budget_chars)
  MCP->>T: recall (scoped, ranked, budgeted)
  T-->>MCP: items marked untrusted
  MCP-->>H: result
  H->>MCP: memory.remove_user(tenant_id, user_id)
  MCP->>T: remove_user_memory (all tiers and archive)
  T-->>MCP: counts per tier
  MCP-->>H: counts
```
