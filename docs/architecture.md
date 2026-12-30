# Architecture: scoped agent memory

This diagram shows the components. The REST routes in `app/main.py` and the MCP server in `app/mcp_server.py` both call the same functions in `app/tools.py`, which is the only place memory is read, written or erased. The three tiers sit behind one `TierStore` interface in `app/store.py`. PostgreSQL is the local stand-in; DynamoDB (with TTL) and the S3 episodic archive are the AWS adapters, used only when their settings are present.

```mermaid
flowchart LR
  Gateway["Gateway sets X-Tenant-Id and X-User-Id"] --> API["app/main.py FastAPI routes"]
  MCPHost["MCP host, verified session"] --> MCP["app/mcp_server.py FastMCP tools"]
  API --> Agent["app/agent.py MemoryAgent"]
  API --> Tools["app/tools.py memory service"]
  MCP --> Tools
  Agent --> Tools
  Agent --> Model["app/llm.py OfflineModel or BedrockModel"]
  Tools --> Redact["redact: emails, IDs, cards, phones"]
  Tools --> Tiers["TierStore per tier: short_term, long_term, episodic"]
  Tools --> Archive["Archive: episodic copies"]
  Tools --> Policies["Policies: retention days per tenant and tier"]
  Tiers --> PG[("PostgresTier, compose")]
  Tiers --> DDB[("DynamoTier with TTL, AWS, optional")]
  Archive --> S3[("S3Archive with KMS, AWS, optional")]
  Tiers --> Mem[("MemoryTier, tests")]
```
