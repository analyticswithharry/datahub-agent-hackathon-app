# DataHub Hackathon Playbook (for this workspace)

This playbook aligns this project with official DataHub GraphQL, SDK, MCP, and hackathon resource guidance.

## 0) Upstream references

Use these public sources as the source of truth while building:

- MCP server source: `https://github.com/acryldata/mcp-server-datahub`
- DataHub core/docs source: `https://github.com/datahub-project/datahub`
- DataHub skills source: `https://github.com/datahub-project/datahub/tree/master/metadata-ingestion-modules/datahub-graphql-core`

What to learn from each:

- `mcp-server-datahub-main/README.md`: tool surface, env flags, mutation safety toggles.
- `datahub-master/docs/features/feature-guides/mcp.md`: managed vs self-hosted MCP, OAuth vs PAT auth, client config patterns.
- `datahub-master/docs/dev-guides/agent-context/*.md`: Agent Context Kit workflows by platform.
- `datahub-skills-main/README.md`: skills install and usage patterns (`search`, `lineage`, `enrich`, `quality`, `setup`).

## 1) Bring up local DataHub

Prereqs:

- Docker Desktop running
- Python 3.10+

Recommended quickstart:

- Install CLI (`datahub`)
- Run `datahub docker quickstart`
- Open DataHub at `http://localhost:9002` (`datahub` / `datahub`)

## 2) Load sample metadata + lineage

Use the datasets already present in this repository:

- `./datasets/nyc-taxi`
- `./datasets/healthcare`
- `./datasets/fiction-retail`

Per dataset, run:

1. `datahub ingest -c ingest.yaml`
2. `python add_lineage.py`
3. `python add_metadata.py`

Tip:

- `nyc-taxi` is best for freshness / staleness demos.
- `healthcare` is best for data quality / circuit-breaker demos.
- `fiction-retail` is best for broad analytics and joins.

## 3) Configure app live mode

In `.env`:

- `DATAHUB_MODE=live`
- `DATAHUB_GRAPHQL_URL=http://localhost:8080/api/graphql` (or your cloud URL)
- `DATAHUB_GMS_TOKEN=<token>`
- `DATAHUB_ACTOR_URN=urn:li:corpuser:<user>` (optional, but recommended)
- `DATAHUB_MCP_URL=https://mcp.datahub.com/mcp` (or tenant/self-hosted)

## 4) API choice rules (important)

- Use **GraphQL** for interactive reads/search and UI-driven workflows.
- Use **Python/Java SDKs** for bulk writes/ingestion and automation.
- Use **MCP tools** when agent workflows need structured capabilities (search, lineage, schema, query history).

## 5) GraphQL safety checks

DataHub GraphQL may return HTTP 200 with top-level `errors`.
Always inspect both:

- `data`
- `errors`

Also keep query scope tight:

- request only needed fields
- limit `count`
- prefer `scroll*` APIs for deep pagination
- use stable sort (`urn`) for deep scrolling

## 6) MCP auth options

- Cloud OAuth universal endpoint: `https://mcp.datahub.com/mcp`
- Cloud tenant endpoint: `https://<tenant>.acryl.io/integrations/ai/mcp/`
- Self-hosted MCP server: configure `DATAHUB_GMS_URL` + `DATAHUB_GMS_TOKEN`

### Which auth mode to choose

- **OAuth (recommended)** for interactive human sessions on supported clients.
- **PAT** for unattended jobs, service accounts, or clients without OAuth remote MCP support.
- **Self-hosted MCP** for DataHub Core and older cloud versions; run via `uvx mcp-server-datahub@latest` with env vars.

### Useful MCP server flags (self-hosted)

- `TOOLS_IS_MUTATION_ENABLED=false` by default (keep this off unless you explicitly want writes).
- `TOOLS_IS_USER_ENABLED=true` to expose identity tooling.
- `SEMANTIC_SEARCH_ENABLED=true` only when you intentionally need semantic retrieval behavior.

For safer demos, start read-only first, then enable mutations when governance workflows are part of the demo.

## 7) Skills + MCP + Analytics Agent pattern (recommended)

DataHub guidance is: **tools + instructions together**.

- MCP server = tool APIs (search, lineage, schema, query history, docs).
- DataHub Skills = higher-level workflow orchestration over those tools.
- Analytics Agent = full text-to-SQL UX loop (question → context gathering → SQL → chart).

Practical pattern for this workspace:

1. Load one local dataset under `./datasets`.
2. Use MCP read tools to identify trusted source assets and lineage.
3. Run SQL generation grounded by DataHub metadata and dataset query history.
4. Improve docs/tags/terms where confidence is low.
5. Re-run the same question and compare answer quality.

## 8) Submission guardrails

- Keep Apache 2.0 license in repo.
- Use redistributable datasets only (current sample datasets are suitable).
- Record a short demo with grounded outputs (asset selection, lineage, generated SQL, and citations).
