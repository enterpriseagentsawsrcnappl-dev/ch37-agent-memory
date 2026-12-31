export const PRD_PATH = '../../PRDs/PRD-CH37-AGENT-MEMORY.md';

export const PURPOSE =
  'A memory service that stores agent memory per tenant and user, redacts identifiers and email addresses before anything is stored, ' +
  'ranks recall by relevance within a size budget, and removes memory when its retention period ends or when the user asks. ' +
  'It illustrates Chapter 37, Short-Term, Long-Term and Episodic Agent Memory.';

export const IMPLEMENTED: string[] = [
  'Scope every read and write to a tenant and user, taken from gateway headers.',
  'Redact identifiers, card-like numbers, phone numbers and email addresses before storage, including the archive copy.',
  'Recall ranked by term overlap, then recency, within a character budget. Every recalled item is untrusted.',
  'Purge expired items (retention job endpoint) and a removal request for one user across all tiers.',
  'Three tiers (short_term, long_term, episodic) behind one TierStore interface, with PostgreSQL as the compose store.',
  'Idempotent writes with idempotency_key, 503 on store failure, and an agent turn that writes an episodic summary.',
  'REST API with Swagger at /docs, an MCP server with three tools, and unit tests that run offline.',
];

/** Quoted from the README "Not exercised" section. Keep in step with README.md. */
export const NOT_EXERCISED: string[] = [
  'No live AWS. DynamoTier, S3Archive and BedrockModel are tested only against fakes. Live DynamoDB TTL behaviour, S3 with KMS, and Bedrock calls are not run.',
  'Retention schedule. purge_expired is tested, but nothing in this project runs it on a schedule. The EventBridge or cron job and the DynamoDB TTL timing (background deletion, usually within about 48 hours) are not exercised. Reads filter expired items regardless.',
  'S3 archive expiry. Archived episodic objects expire through an S3 lifecycle rule, which is infrastructure code and is not part of this project.',
  'Least-privilege IAM, KMS key policy, infrastructure as code, dashboards and the runbook (PRD week 3) are not in this project.',
  'Traces and metrics. The project writes one structured log line per request (method, route template, status, duration). No OpenTelemetry exporter is configured.',
  'Live compose run. The compose stack (api, postgres and ui) was started and checked with HTTP calls (see Screenshots). Nothing is deployed to AWS, and the stack is not run under load or in CI.',
  'Integration with other platform components (PRD week 2) is not part of this project.',
  'Free-text personal data. Redaction is pattern-based. It does not catch names, addresses, obfuscated emails such as "jane at example dot com", or identifiers in formats outside the test set.',
];

export type CriterionStatus = 'met' | 'partial';

export interface Criterion {
  criterion: string;
  status: CriterionStatus;
  evidence: string;
}

/** PRD section 8 acceptance criteria, with the status the README and tests support. */
export const ACCEPTANCE: Criterion[] = [
  {
    criterion: 'No cross-tenant or cross-user read in tests',
    status: 'met',
    evidence: 'test_no_cross_tenant_read, test_no_cross_user_read (tests/unit/test_memory_service.py)',
  },
  {
    criterion: 'Redaction tests catch identifiers and emails in 100% of cases in the test set',
    status: 'met',
    evidence: 'test_redaction_removes_every_identifier_and_email_in_the_test_set (21 cases, tests/unit/test_redaction.py)',
  },
  {
    criterion: 'Items past retention are removed within the agreed schedule',
    status: 'partial',
    evidence: 'purge is tested (test_items_past_retention_are_purged_on_schedule); the schedule itself is not run',
  },
  {
    criterion: "A removal request deletes all of that user's memory",
    status: 'met',
    evidence: 'test_removal_request_deletes_all_of_one_users_memory_in_every_tier (tests/unit/test_recall_and_retention.py)',
  },
];

export const NOT_USED: string[] = [
  'LangGraph: no approval gate, so the agent is a plain loop (app/agent.py).',
  'LangChain: not used.',
  'Azure: no Azure resources or services.',
  'Vector search: the compose image is pgvector, but no vector column or embedding is written by this code.',
];
