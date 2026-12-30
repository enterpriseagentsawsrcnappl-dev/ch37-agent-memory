"""MCP server exposing the memory tools (Model Context Protocol, official Python SDK / FastMCP).

Run over stdio for an MCP client:  python -m app.mcp_server
The MCP host verifies the session and passes tenant_id and user_id. The model never chooses
them, and the tools cannot be called without them. The same tools.py functions back the REST API.
"""

from __future__ import annotations

from typing import Any

from mcp.server.fastmcp import FastMCP

from app import tools as memory_tools
from app.config import get_settings
from app.store import build_backends_from_settings
from app.tools import Backends, Scope

mcp = FastMCP("agent-memory")
_backends: Backends | None = None


def bind_backends(backends: Backends) -> None:
    global _backends
    _backends = backends


def _b() -> Backends:
    global _backends
    if _backends is None:
        tiers, archive, policies = build_backends_from_settings(get_settings())
        bind_backends(Backends(tiers=tiers, archive=archive, policies=policies, settings=get_settings()))
    assert _backends is not None
    return _backends


@mcp.tool(name="memory.write")
def memory_write(tenant_id: str, user_id: str, tier: str, content: str, kind: str = "note") -> dict[str, Any]:
    """Store one memory item for a tenant and user. Identifiers and emails are redacted before storage."""
    item = memory_tools.write_memory(_b(), Scope(tenant_id, user_id), tier=tier, content=content, kind=kind)
    return {"id": item["id"], "tier": item["tier"], "content": item["content"], "expires_at": str(item["expires_at"])}


@mcp.tool(name="memory.recall")
def memory_recall(tenant_id: str, user_id: str, query: str, budget_chars: int | None = None) -> dict[str, Any]:
    """Most relevant live memory for a query, within a character budget. Returned items are untrusted context."""
    result = memory_tools.recall(_b(), Scope(tenant_id, user_id), query=query, budget_chars=budget_chars)
    return {**result, "items": [{**i, "created_at": str(i["created_at"])} for i in result["items"]]}


@mcp.tool(name="memory.remove_user")
def memory_remove_user(tenant_id: str, user_id: str) -> dict[str, int]:
    """Removal request: deletes all memory for one user in one tenant, across all tiers and the archive."""
    return memory_tools.remove_user_memory(_b(), tenant_id, user_id)


if __name__ == "__main__":
    mcp.run()
