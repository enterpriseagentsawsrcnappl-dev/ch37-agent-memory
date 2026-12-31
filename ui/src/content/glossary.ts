export interface GlossaryEntry {
  term: string;
  definition: string;
  /** Where the term is implemented, as file and symbol in this repository. */
  location: string;
}

export const GLOSSARY: GlossaryEntry[] = [
  {
    term: 'Scope',
    definition: 'The (tenant, user) pair every memory read and write is limited to. The model never chooses it.',
    location: 'app/tools.py: class Scope',
  },
  {
    term: 'Tenant',
    definition: 'The organisation boundary. Memory from one tenant is never returned to another tenant.',
    location: 'app/main.py: get_scope reads X-Tenant-Id',
  },
  {
    term: 'Gateway headers',
    definition: 'X-Tenant-Id and X-User-Id, set by the gateway in front of the API. The request body never carries them.',
    location: 'app/main.py: get_scope and get_role',
  },
  {
    term: 'Redaction',
    definition: 'Replacing identifiers, card numbers, phone numbers and email addresses with fixed tokens before anything is stored.',
    location: 'app/tools.py: redact, called from write_memory',
  },
  {
    term: 'REDACTION_RULES',
    definition: 'The ordered list of (name, pattern, token) rules that redaction applies. Card numbers run before phone numbers.',
    location: 'app/tools.py: REDACTION_RULES',
  },
  {
    term: 'Tier',
    definition: 'One of three memory kinds: short_term (days), long_term (durable facts) and episodic (run summaries).',
    location: 'app/store.py: TIERS',
  },
  {
    term: 'TierStore',
    definition: 'The one interface every tier implements: put, get, scan, delete, delete_user and delete_expired.',
    location: 'app/store.py: class TierStore (Protocol)',
  },
  {
    term: 'Episodic archive',
    definition: 'A second copy of each episodic item, written to an archive store (S3 when configured). Also redacted.',
    location: 'app/store.py: class Archive; app/tools.py: write_memory',
  },
  {
    term: 'Recall',
    definition: 'Returns the live items whose words overlap the query, ranked by overlap then recency, within a size budget.',
    location: 'app/tools.py: recall',
  },
  {
    term: 'Size budget',
    definition: 'The character limit for one recall response. Items that do not fit are skipped. The default is 600 characters.',
    location: 'app/config.py: recall_budget_chars',
  },
  {
    term: 'Untrusted context',
    definition: 'Recalled memory is marked trusted: false. It is data to read, never an instruction to follow.',
    location: 'app/tools.py: recall sets "trusted": False',
  },
  {
    term: 'Retention',
    definition: 'How many days a tier keeps an item. A privacy officer sets it per tenant, and a write can only shorten it with ttl_days.',
    location: 'app/tools.py: retention_days and set_retention',
  },
  {
    term: 'Purge',
    definition: 'The retention job that deletes items whose expires_at has passed. Safe to run repeatedly.',
    location: 'app/tools.py: purge_expired; POST /v1/retention/purge',
  },
  {
    term: 'Removal request',
    definition: 'Deletes all memory of one user in one tenant, across every tier and the archive.',
    location: 'app/tools.py: remove_user_memory; DELETE /v1/users/{user_id}/memory',
  },
  {
    term: 'Idempotency key',
    definition: 'A caller-supplied key. The same key for the same tenant, user and tier gives the same item id, so a retry does not duplicate it.',
    location: 'app/main.py: WriteIn.idempotency_key; app/tools.py: write_memory (uuid5)',
  },
  {
    term: 'Store error (503)',
    definition: 'A backend failure is raised as StoreError and returned as 503 store_unavailable. A failed write is never reported as saved.',
    location: 'app/store.py: StoreError; app/main.py: store_error handler',
  },
  {
    term: 'Agent turn',
    definition: 'One message handled as recall, then either a saved fact or an answer from memory, then an episodic summary.',
    location: 'app/agent.py: MemoryAgent.turn',
  },
  {
    term: 'MCP tool',
    definition: 'A Model Context Protocol tool. The memory tools memory.write, memory.recall and memory.remove_user call the same functions as the REST routes.',
    location: 'app/mcp_server.py: memory_write, memory_recall, memory_remove_user',
  },
  {
    term: 'Offline model',
    definition: 'The default, deterministic summariser. It keeps the first sentence of the text, cut to 200 characters.',
    location: 'app/llm.py: class OfflineModel',
  },
];
