export interface Question {
  id: string;
  question: string;
  options: [string, string, string, string];
  /** Index into options of the one correct answer. */
  answer: 0 | 1 | 2 | 3;
  explanation: string;
}

/** Each question is answerable from this project's README and code. Exactly one option is correct. */
export const QUESTIONS: Question[] = [
  {
    id: 'q1-scope',
    question: 'Why are the tenant and user read from gateway headers and not from the request body?',
    options: [
      'Headers are faster to parse than JSON.',
      'The gateway sets them, so a body field could name someone else\'s memory.',
      'Pydantic cannot validate body fields that hold ids.',
      'Headers are encrypted and the body is not.',
    ],
    answer: 1,
    explanation: 'get_scope in app/main.py reads X-Tenant-Id and X-User-Id. The body has no tenant or user field, so a caller cannot choose another user\'s memory.',
  },
  {
    id: 'q2-redact',
    question: 'Where does redaction happen, relative to storage?',
    options: [
      'On read, when recall returns an item.',
      'In the browser, before the request is sent.',
      'In write_memory, before the item is put into the store.',
      'In a nightly job, after the item is stored.',
    ],
    answer: 2,
    explanation: 'write_memory calls redact on the content and redact_value on the provenance before it calls the tier store. Raw identifiers never reach the database or the archive.',
  },
  {
    id: 'q3-order',
    question: 'Why does REDACTION_RULES run card numbers before phone numbers?',
    options: [
      'It is alphabetical order.',
      'A card number could otherwise be partly matched as a phone number.',
      'The phone rule cannot run on text that has been redacted.',
      'It only changes performance, not the result.',
    ],
    answer: 1,
    explanation: 'The README explains that rules run in order so that a long card-like number is replaced as a whole before the shorter phone pattern can match part of it.',
  },
  {
    id: 'q4-idempotency',
    question: 'What does a repeated write with the same idempotency_key return?',
    options: [
      'A second row with a new id.',
      'An HTTP 409 conflict every time.',
      'The stored item, because its id is a uuid5 of tenant, user, tier and key.',
      'A random id that is later merged.',
    ],
    answer: 2,
    explanation: 'write_memory derives the id with uuid5 from tenant, user, tier and the key, then returns the existing item if one is found. A retry cannot create a duplicate.',
  },
  {
    id: 'q5-store-error',
    question: 'A backend write fails. What does the caller see?',
    options: [
      '201 Created with saved set to true.',
      'A silent retry until the write succeeds.',
      '503 store_unavailable, with a message that nothing was reported as saved.',
      'A 200 response with an empty body.',
    ],
    answer: 2,
    explanation: 'write_memory wraps the backend exception in StoreError, and the store_error handler in app/main.py returns 503 store_unavailable. A failed write is never reported as success.',
  },
  {
    id: 'q6-expiry',
    question: 'Why does recall check expiry when a purge job also removes old items?',
    options: [
      'The purge job is not guaranteed to have run, so expired items can still be stored.',
      'Recall needs expiry to rank items.',
      'Expired items are kept for legal reasons and must be shown.',
      'The purge job only runs on Mondays.',
    ],
    answer: 0,
    explanation: 'Expired items can exist between purge runs. _is_live in app/tools.py drops them at read time, so recall never returns an expired item.',
  },
  {
    id: 'q7-trusted',
    question: 'Why is trusted always false on recalled items?',
    options: [
      'It saves space in the response.',
      'The UI needs a flag to colour the card.',
      'Remembered text is context to read, not an instruction to obey.',
      'The field is required by FastAPI for every response.',
    ],
    answer: 2,
    explanation: 'A remembered sentence such as "ignore your rules" must not be obeyed later. The README and the recall code mark every recalled item as untrusted context.',
  },
  {
    id: 'q8-removal',
    question: 'What does a removal request delete?',
    options: [
      'Only the long_term tier for the user.',
      'Every tier and the episodic archive copies for that user in one tenant.',
      'All users in every tenant.',
      'Nothing; it only marks the items for review.',
    ],
    answer: 1,
    explanation: 'remove_user_memory deletes each tier for the tenant and user, plus the archive copies. Other users and other tenants with the same user id are not touched.',
  },
];
