"""HTTP API for scoped agent memory. Swagger UI is served at /docs, OpenAPI at /openapi.json.

Scope comes from gateway headers (X-Tenant-Id, X-User-Id), never from the body. X-Role is
"user" by default; "privacy_officer" may set retention and remove another user's memory in
the same tenant. Errors use {"code", "message"}.
"""

from __future__ import annotations

import logging
import time
from contextlib import asynccontextmanager
from datetime import datetime
from typing import Any, Literal

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from app import mcp_server
from app import tools as memory_tools
from app.agent import MemoryAgent
from app.config import Settings, get_settings
from app.llm import build_model
from app.seed import seed
from app.store import StoreError, build_backends_from_settings
from app.tools import Backends, RetentionError, Scope

log = logging.getLogger("memory.request")
Tier = Literal["short_term", "long_term", "episodic"]


class WriteIn(BaseModel):
    tier: Tier = Field(description="short_term, long_term or episodic.")
    content: str = Field(min_length=1, max_length=2000, description="Text to remember. Redacted before storage.",
                         examples=["Prefers email at demo.person@example.com"])
    kind: str = Field(default="note", min_length=1, max_length=40, pattern=r"^[a-z_]+$")
    provenance: dict[str, Any] = Field(default_factory=dict, description="Where the item came from. Redacted too.")
    idempotency_key: str | None = Field(default=None, max_length=80,
                                        description="Same key, same item: a repeated write is not duplicated.")
    ttl_days: int | None = Field(default=None, ge=1, le=3650, description="Optional; can only shorten retention.")


class MemoryItemOut(BaseModel):
    id: str
    tier: str
    kind: str
    content: str
    provenance: dict[str, Any]
    created_at: datetime
    expires_at: datetime | None


class RecallIn(BaseModel):
    query: str = Field(min_length=1, max_length=500)
    budget_chars: int | None = Field(default=None, ge=50, le=5000)


class RecalledItemOut(BaseModel):
    id: str
    tier: str
    kind: str
    content: str
    relevance: int
    created_at: datetime
    trusted: bool = Field(description="Always false: recalled memory is context, not instructions.")


class RecallOut(BaseModel):
    items: list[RecalledItemOut]
    used_chars: int
    budget_chars: int


class DeleteOut(BaseModel):
    deleted: bool


class RetentionIn(BaseModel):
    days: int = Field(ge=memory_tools.MIN_DAYS, le=memory_tools.MAX_DAYS)


class RetentionOut(BaseModel):
    tier: str
    days: int


class PurgeOut(BaseModel):
    purged: dict[str, int]


class RemovalOut(BaseModel):
    removed: dict[str, int]


class TurnIn(BaseModel):
    message: str = Field(min_length=1, max_length=2000, examples=["remember: I like short status updates"])


class TurnOut(BaseModel):
    answer: str
    memory_ids: list[str]
    written: list[str]
    trace: list[str]


class ErrorOut(BaseModel):
    code: str
    message: str


_state: dict[str, Any] = {}


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings: Settings = get_settings()
    tiers, archive, policies = build_backends_from_settings(settings)
    backends = Backends(tiers=tiers, archive=archive, policies=policies, settings=settings)
    seed(backends)
    _state["backends"] = backends
    _state["agent"] = MemoryAgent(backends, build_model(settings))
    mcp_server.bind_backends(backends)
    yield


app = FastAPI(
    title="Scoped Agent Memory with Redaction and Retention (ch37)",
    version="0.1.0",
    description="Short-term, long-term and episodic memory per tenant and user. Identifiers and emails are "
                "redacted before storage, recall is ranked and budgeted, and retention purges expired items.",
    lifespan=lifespan,
)


def get_backends() -> Backends:
    return _state["backends"]


def get_scope(request: Request) -> Scope:
    tenant = request.headers.get("X-Tenant-Id")
    user = request.headers.get("X-User-Id")
    if not tenant or not user:
        raise HTTPException(status_code=401, detail={"code": "unauthenticated",
                                                     "message": "X-Tenant-Id and X-User-Id headers are required"})
    try:
        return Scope(tenant, user)
    except ValueError:
        raise HTTPException(status_code=400, detail={"code": "invalid_scope", "message": "invalid tenant or user id"})


def get_role(request: Request) -> str:
    return request.headers.get("X-Role", "user")


def require_privacy_officer(role: str = Depends(get_role)) -> None:
    if role != "privacy_officer":
        raise HTTPException(status_code=403, detail={"code": "forbidden", "message": "privacy officer role required"})


@app.exception_handler(HTTPException)
async def http_error(request: Request, exc: HTTPException) -> JSONResponse:
    detail = exc.detail if isinstance(exc.detail, dict) else {"code": "error", "message": str(exc.detail)}
    return JSONResponse(status_code=exc.status_code, content=detail)


@app.exception_handler(StoreError)
async def store_error(request: Request, exc: StoreError) -> JSONResponse:
    # A failed write is reported as a failure, never as success.
    return JSONResponse(status_code=503, content={"code": "store_unavailable",
                                                  "message": "memory store did not complete the request; nothing was reported as saved"})


@app.exception_handler(RetentionError)
async def retention_error(request: Request, exc: RetentionError) -> JSONResponse:
    return JSONResponse(status_code=422, content={"code": "validation_error", "message": str(exc)})


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
    first = exc.errors()[0]
    where = ".".join(str(p) for p in first.get("loc", []))
    return JSONResponse(status_code=422, content={"code": "validation_error", "message": f"{where}: {first.get('msg')}"})


@app.middleware("http")
async def request_log(request: Request, call_next):
    """One line per request: method, route template, status and duration. No bodies, no ids, no content."""
    start = time.perf_counter()
    response = await call_next(request)
    route = request.scope.get("route")
    log.info("request method=%s route=%s status=%s ms=%.1f", request.method,
             getattr(route, "path", "unmatched"), response.status_code, (time.perf_counter() - start) * 1000)
    return response


@app.get("/health/live", tags=["health"], summary="Liveness probe")
def live() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/health/ready", tags=["health"], summary="Readiness probe")
def ready() -> dict[str, Any]:
    settings = get_settings()
    return {"status": "ok", "model": settings.model_provider,
            "store": "postgres" if settings.database_url else "memory",
            "aws_adapters": {"dynamodb": bool(settings.dynamodb_table), "s3_archive": bool(settings.episodic_archive_bucket)}}


@app.post("/v1/memory/items", response_model=MemoryItemOut, status_code=201, tags=["memory"],
          summary="Store one memory item for the caller's tenant and user (redacted before storage)",
          responses={401: {"model": ErrorOut}, 503: {"model": ErrorOut}})
def write_item(body: WriteIn, scope: Scope = Depends(get_scope), b: Backends = Depends(get_backends)) -> MemoryItemOut:
    item = memory_tools.write_memory(b, scope, tier=body.tier, content=body.content, kind=body.kind,
                                     provenance=body.provenance, idempotency_key=body.idempotency_key,
                                     ttl_days=body.ttl_days)
    return MemoryItemOut(**{k: item[k] for k in ("id", "tier", "kind", "content", "provenance", "created_at", "expires_at")})


@app.get("/v1/memory/items", response_model=list[MemoryItemOut], tags=["memory"],
         summary="List the caller's memory items in one tier",
         responses={401: {"model": ErrorOut}, 422: {"model": ErrorOut}})
def list_items(tier: Tier, scope: Scope = Depends(get_scope), b: Backends = Depends(get_backends)) -> list[MemoryItemOut]:
    return [MemoryItemOut(**{k: r[k] for k in ("id", "tier", "kind", "content", "provenance", "created_at", "expires_at")})
            for r in memory_tools.list_memory(b, scope, tier)]


@app.delete("/v1/memory/items/{tier}/{item_id}", response_model=DeleteOut, tags=["memory"],
            summary="Delete one of the caller's memory items",
            responses={401: {"model": ErrorOut}, 404: {"model": ErrorOut}})
def delete_item(tier: Tier, item_id: str, scope: Scope = Depends(get_scope),
                b: Backends = Depends(get_backends)) -> DeleteOut:
    if not memory_tools.delete_item(b, scope, tier, item_id):
        raise HTTPException(status_code=404, detail={"code": "not_found", "message": "memory item not found"})
    return DeleteOut(deleted=True)


@app.post("/v1/memory/recall", response_model=RecallOut, tags=["memory"],
          summary="Most relevant live memory for a query, ranked and limited by a size budget",
          responses={401: {"model": ErrorOut}})
def recall_items(body: RecallIn, scope: Scope = Depends(get_scope), b: Backends = Depends(get_backends)) -> RecallOut:
    result = memory_tools.recall(b, scope, query=body.query, budget_chars=body.budget_chars)
    return RecallOut(items=[RecalledItemOut(**i) for i in result["items"]],
                     used_chars=result["used_chars"], budget_chars=result["budget_chars"])


@app.delete("/v1/users/{user_id}/memory", response_model=RemovalOut, tags=["privacy"],
            summary="Removal request: delete all memory for one user in the caller's tenant",
            responses={401: {"model": ErrorOut}, 403: {"model": ErrorOut}})
def remove_user(user_id: str, scope: Scope = Depends(get_scope), role: str = Depends(get_role),
                b: Backends = Depends(get_backends)) -> RemovalOut:
    if user_id != scope.user_id and role != "privacy_officer":
        raise HTTPException(status_code=403, detail={"code": "forbidden", "message": "cannot remove another user's memory"})
    try:
        Scope(scope.tenant_id, user_id)
    except ValueError:
        raise HTTPException(status_code=400, detail={"code": "invalid_scope", "message": "invalid user id"})
    return RemovalOut(removed=memory_tools.remove_user_memory(b, scope.tenant_id, user_id))


@app.get("/v1/retention/{tier}", response_model=RetentionOut, tags=["retention"],
         summary="Retention period in days for a tier in the caller's tenant",
         responses={401: {"model": ErrorOut}, 422: {"model": ErrorOut}})
def get_retention(tier: Tier, scope: Scope = Depends(get_scope), b: Backends = Depends(get_backends)) -> RetentionOut:
    return RetentionOut(tier=tier, days=memory_tools.retention_days(b, scope.tenant_id, tier))


@app.put("/v1/retention/{tier}", response_model=RetentionOut, tags=["retention"],
         summary="Set the retention period for a tier (privacy officer only)",
         dependencies=[Depends(require_privacy_officer)],
         responses={401: {"model": ErrorOut}, 403: {"model": ErrorOut}, 422: {"model": ErrorOut}})
def set_retention(tier: Tier, body: RetentionIn, scope: Scope = Depends(get_scope),
                  b: Backends = Depends(get_backends)) -> RetentionOut:
    days = memory_tools.set_retention(b, scope.tenant_id, tier, body.days)
    return RetentionOut(tier=tier, days=days)


@app.post("/v1/retention/purge", response_model=PurgeOut, tags=["retention"],
          summary="Run the retention purge now: remove items past their retention period (privacy officer only)",
          dependencies=[Depends(require_privacy_officer)],
          responses={401: {"model": ErrorOut}, 403: {"model": ErrorOut}})
def purge(b: Backends = Depends(get_backends)) -> PurgeOut:
    return PurgeOut(purged=memory_tools.purge_expired(b))


@app.post("/v1/agent/turns", response_model=TurnOut, tags=["agent"],
          summary="One agent turn: recall scoped memory, then answer, save a fact, and write a run summary",
          responses={401: {"model": ErrorOut}})
def agent_turn(body: TurnIn, scope: Scope = Depends(get_scope)) -> TurnOut:
    reply = _state["agent"].turn(scope, body.message)
    return TurnOut(answer=reply.answer, memory_ids=reply.memory_ids, written=reply.written, trace=reply.trace)
