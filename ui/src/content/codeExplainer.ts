/** Each excerpt must be copied verbatim from the file named. tests/codeExplainer.test.ts checks this. */
export interface LayoutEntry {
  path: string;
  purpose: string;
}

export const LAYOUT: LayoutEntry[] = [
  { path: 'app/main.py', purpose: 'FastAPI app. Every route, the gateway-header scope check, the error envelope and the request log line.' },
  { path: 'app/tools.py', purpose: 'The memory rules: redact, write_memory, recall, list, delete, removal request, retention and purge. The only place memory changes.' },
  { path: 'app/store.py', purpose: 'TierStore and Archive protocols, the in-memory stores for tests, PostgresTier and PostgresPolicies, and the DynamoDB and S3 adapters.' },
  { path: 'app/agent.py', purpose: 'MemoryAgent.turn: recall, then either save a "remember:" fact or answer from memory, then write an episodic summary.' },
  { path: 'app/llm.py', purpose: 'The summariser adapter. OfflineModel is the default; BedrockModel is used only when MEMORY_MODEL_PROVIDER=bedrock.' },
  { path: 'app/config.py', purpose: 'Settings from MEMORY_* environment variables: database URL, budget, retention days, AWS names.' },
  { path: 'app/seed.py', purpose: 'Synthetic demo items with fake identifiers. Idempotent, so restarts do not duplicate them.' },
  { path: 'app/mcp_server.py', purpose: 'FastMCP server with memory.write, memory.recall and memory.remove_user. Calls the same tools.py functions.' },
  { path: 'tests/unit/', purpose: 'Offline pytest suite: redaction, scope isolation, recall, retention, API, MCP, agent and adapters with fakes.' },
  { path: 'ui/src/', purpose: 'This React app: Overview (write and recall), API reference, Knowledge Base and Check My Understanding.' },
];

export interface FlowStep {
  label: string;
  detail: string;
}

export const WRITE_FLOW: FlowStep[] = [
  { label: 'Gateway headers', detail: 'get_scope in app/main.py reads X-Tenant-Id and X-User-Id. Missing headers give 401.' },
  { label: 'Body validation', detail: 'WriteIn checks tier, content length (1 to 2000) and kind. Failures return 422 validation_error.' },
  { label: 'Redact', detail: 'write_memory calls redact on the content and redact_value on the provenance, before building the item.' },
  { label: 'Store', detail: 'The item goes to the tier store (and to the archive for episodic). A backend error raises StoreError and returns 503.' },
  { label: 'Respond', detail: 'The route returns 201 with the stored, already redacted content.' },
];

export const RECALL_FLOW: FlowStep[] = [
  { label: 'Scope', detail: 'The same two headers limit the search to one tenant and user.' },
  { label: 'Scan tiers', detail: 'recall reads each tier for that scope with scan, in TIERS order.' },
  { label: 'Live only', detail: '_is_live drops items whose expires_at has passed, even before the purge runs.' },
  { label: 'Rank', detail: 'Items with word overlap are sorted by overlap, then created_at, then id.' },
  { label: 'Budget', detail: 'Items are added while the total stays within budget_chars. Each one is marked trusted: false.' },
];

export interface Excerpt {
  file: string;
  title: string;
  code: string;
}

export const EXCERPTS: Excerpt[] = [
  {
    file: 'app/tools.py',
    title: 'Redaction runs in order, before anything is stored',
    code: `def redact(text: str) -> str:
    """Replace identifiers, card numbers, phone numbers and email addresses with fixed tokens."""
    for _, pattern, token in REDACTION_RULES:
        text = pattern.sub(token, text)
    return text`,
  },
  {
    file: 'app/tools.py',
    title: 'Backend failure is reported, never counted as a write',
    code: `    try:
        stored = b.tiers[tier].put(item)
        if tier == "episodic" and b.archive is not None:
            b.archive.put(item)
    except Exception as exc:  # backend failure: report it, never count it as a write
        raise StoreError(f"write to {tier} failed") from exc`,
  },
  {
    file: 'app/tools.py',
    title: 'Recall ranks by word overlap, then recency',
    code: `    ranked.sort(key=lambda r: (r[0], r[1], r[2]), reverse=True)`,
  },
  {
    file: 'app/main.py',
    title: 'The scope comes from headers, not the body',
    code: `def get_scope(request: Request) -> Scope:
    tenant = request.headers.get("X-Tenant-Id")
    user = request.headers.get("X-User-Id")`,
  },
  {
    file: 'app/main.py',
    title: 'The write route passes the validated body to the tools',
    code: `def write_item(body: WriteIn, scope: Scope = Depends(get_scope), b: Backends = Depends(get_backends)) -> MemoryItemOut:
    item = memory_tools.write_memory(b, scope, tier=body.tier, content=body.content, kind=body.kind,`,
  },
  {
    file: 'app/store.py',
    title: 'One interface for every tier',
    code: `class TierStore(Protocol):
    tier: str

    def put(self, item: dict[str, Any]) -> dict[str, Any]: ...
    def get(self, tenant_id: str, user_id: str, item_id: str) -> dict[str, Any] | None: ...
    def scan(self, tenant_id: str, user_id: str) -> list[dict[str, Any]]: ...`,
  },
  {
    file: 'app/agent.py',
    title: 'The agent decides between saving a fact and answering',
    code: `        remember = REMEMBER.match(message)
        if remember:`,
  },
  {
    file: 'app/llm.py',
    title: 'The model is chosen from settings',
    code: `def build_model(settings: Settings) -> ChatModel:
    if settings.model_provider == "bedrock":`,
  },
  {
    file: 'app/mcp_server.py',
    title: 'An MCP tool calls the same function as the REST route',
    code: `@mcp.tool(name="memory.write")
def memory_write(tenant_id: str, user_id: str, tier: str, content: str, kind: str = "note") -> dict[str, Any]:`,
  },
  {
    file: 'ui/src/api/client.ts',
    title: 'The UI sends the scope as headers',
    code: `  if (opts.scope) Object.assign(headers, scopeHeaders(opts.scope));`,
  },
];
