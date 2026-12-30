import asyncio

from app import mcp_server
from app.tools import Backends


def _tool_names():
    return {t.name for t in asyncio.run(mcp_server.mcp.list_tools())}


def test_mcp_server_exposes_the_three_memory_tools():
    assert _tool_names() == {"memory.write", "memory.recall", "memory.remove_user"}


def test_mcp_write_then_recall_uses_the_bound_backends(backends):
    mcp_server.bind_backends(Backends(tiers=backends.tiers, archive=backends.archive,
                                      policies=backends.policies, settings=backends.settings))
    asyncio.run(mcp_server.mcp.call_tool("memory.write", {
        "tenant_id": "tenant-a", "user_id": "alice", "tier": "long_term",
        "content": "budget review, mail jane@example.com"}))
    result = asyncio.run(mcp_server.mcp.call_tool("memory.recall", {
        "tenant_id": "tenant-a", "user_id": "alice", "query": "budget review"}))
    assert "[REDACTED_EMAIL]" in str(result) and "jane@example.com" not in str(result)
