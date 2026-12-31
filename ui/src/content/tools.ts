export type ToolGroup = 'Backend' | 'Data' | 'Infrastructure' | 'Frontend' | 'Testing';

export interface ToolEntry {
  name: string;
  version: string;
  group: ToolGroup;
  role: string;
  /** Where the version is pinned, so the claim can be checked. */
  source: string;
}

/** Taken from pyproject.toml, ui/package-lock.json, ui/Dockerfile and docker-compose.yml. No Azure entries. */
export const TOOLS: ToolEntry[] = [
  { name: 'Python', version: '3.12 (>=3.12)', group: 'Backend', role: 'Language for the API, the tools and the MCP server.', source: 'pyproject.toml requires-python; Dockerfile python:3.12-slim' },
  { name: 'FastAPI', version: '0.169.0', group: 'Backend', role: 'HTTP routes, Pydantic models, and the Swagger UI and OpenAPI document at /docs and /openapi.json.', source: 'pyproject.toml; app/main.py' },
  { name: 'Uvicorn', version: '0.38.0', group: 'Backend', role: 'ASGI server that runs app.main:app in the container on port 8000.', source: 'pyproject.toml; Dockerfile CMD' },
  { name: 'Pydantic', version: '2.14.4', group: 'Backend', role: 'Request and response models (WriteIn, RecallIn, MemoryItemOut and others).', source: 'pyproject.toml; app/main.py' },
  { name: 'pydantic-settings', version: '2.10.1', group: 'Backend', role: 'Settings read from MEMORY_* environment variables (app/config.py).', source: 'pyproject.toml; app/config.py' },
  { name: 'MCP Python SDK (FastMCP)', version: '1.30.0', group: 'Backend', role: 'Exposes memory.write, memory.recall and memory.remove_user over stdio (app/mcp_server.py).', source: 'pyproject.toml; app/mcp_server.py' },
  { name: 'boto3', version: '1.40.0', group: 'Backend', role: 'DynamoDB, S3 and Bedrock adapters. Used only when their settings are set; not exercised live.', source: 'pyproject.toml; app/store.py; app/llm.py' },
  { name: 'PostgreSQL', version: '16 (pgvector/pgvector:pg16 image)', group: 'Data', role: 'Local store for the three memory tables and the retention policies. The code uses no vector column.', source: 'docker-compose.yml; app/store.py' },
  { name: 'psycopg (binary)', version: '3.3.11', group: 'Data', role: 'PostgreSQL driver used by PostgresTier and PostgresPolicies.', source: 'pyproject.toml; app/store.py' },
  { name: 'Docker Compose', version: 'Compose specification (no version key)', group: 'Infrastructure', role: 'Runs the api service and the postgres service; the ui service runs this React app.', source: 'docker-compose.yml' },
  { name: 'Node.js', version: '22 (node:22-alpine)', group: 'Frontend', role: 'Builds and serves the UI with Vite preview inside its container.', source: 'ui/Dockerfile' },
  { name: 'React', version: '18.3.1', group: 'Frontend', role: 'Pages, the left menu and the animated diagrams.', source: 'ui/package.json; ui/package-lock.json' },
  { name: 'React Router', version: '7.18.8', group: 'Frontend', role: 'Client routes such as /knowledge/glossary and /learn.', source: 'ui/package-lock.json; ui/src/App.tsx' },
  { name: 'Vite', version: '7.3.8', group: 'Frontend', role: 'Dev server, production build and the preview proxy for /v1, /health, /openapi.json and /docs.', source: 'ui/vite.config.ts' },
  { name: 'TypeScript', version: '5.9.3', group: 'Frontend', role: 'Type checking for the UI (npm run typecheck).', source: 'ui/package-lock.json; ui/package.json' },
  { name: 'Vitest', version: '3.2.7', group: 'Testing', role: 'UI unit tests and the coverage gate (npm test).', source: 'ui/package-lock.json; ui/vite.config.ts' },
  { name: 'Testing Library (React)', version: '16.3.3', group: 'Testing', role: 'Renders pages in jsdom and checks what the user sees.', source: 'ui/package-lock.json; ui/src/test/render.tsx' },
  { name: 'pytest', version: '8.4.1', group: 'Testing', role: 'Offline API, unit and MCP tests in tests/unit.', source: 'pyproject.toml [test]; pytest.ini' },
  { name: 'httpx', version: '0.29.0', group: 'Testing', role: 'Client used by FastAPI TestClient in the API tests.', source: 'pyproject.toml [test]' },
  { name: 'pytest-cov', version: '6.2.1', group: 'Testing', role: 'Line coverage of app/ (README reports 97%).', source: 'pyproject.toml [test]' },
];

/** Not used by this project. Listed so a reader does not look for them. */
export const NOT_USED_TOOLS = ['LangChain', 'LangGraph', 'Azure services', 'OpenTelemetry exporter', 'Redis'];
