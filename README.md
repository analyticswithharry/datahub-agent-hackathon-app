# DataHub ContextPilot

A hackathon-ready, provider-agnostic DataHub demo app that finds trusted datasets, explains metadata, traces lineage, and drafts grounded outputs for data and AI teams.

## What it does

- Searches DataHub metadata through a lightweight GraphQL adapter
- Summarizes trusted datasets and the context around them
- Drafts SQL, lineage notes, and README-ready artifacts
- Builds a local chunk index from docs/datasets for retrieval-augmented answers
- Falls back to sample context for offline demo mode
- Keeps the AI layer BYO-model / BYO-key instead of bundling a default service

## DataHub API strategy

- This app uses **DataHub GraphQL** for interactive read/search UX (quick metadata lookup and dataset exploration).
- For **bulk writes, ingestion, and programmatic metadata mutation workflows**, prefer official **DataHub SDKs** (Python/Java), as recommended by DataHub docs.
- GraphQL responses may include `errors` even when HTTP status is `200`; this project handles and surfaces those errors before fallback.

## Stack

- Next.js 15
- React 19
- TypeScript
- Tailwind CSS
- DataHub GraphQL integration
- Optional BYO LLM endpoint

## Run locally

1. Copy `.env.example` to `.env` or edit `.env` directly.
2. Set one of the following:
   - `DATAHUB_MODE=mock` for offline demo mode
   - `DATAHUB_MODE=live` plus `DATAHUB_GRAPHQL_URL` and `DATAHUB_GMS_TOKEN` for a live DataHub catalog
3. Optionally set `LLM_BASE_URL`, `LLM_API_KEY`, and `LLM_MODEL` for live generation.
4. Install dependencies and start the app.

### Vercel environment variables (recommended for OpenAI)

Set these in your Vercel project settings (Environment Variables):

- `OPENAI_API_KEY` = your secret key
- `OPENAI_MODEL` = `gpt-4.1-mini` (or your preferred model)
- Optional: `OPENAI_BASE_URL` if using an OpenAI-compatible proxy

The app automatically prefers `OPENAI_*` variables when present, and falls back to `LLM_*` variables for provider-agnostic setups.

## RAG chunk training and retrieval

This app now includes a lightweight local RAG pipeline:

- **Train chunks** from project corpus (`docs`, `datasets`, workspace `documentation`, and `demo/rag-studio/docs` when present)
- Persist index under `main-app/.rag/index.json`
- Retrieve top chunks per question and pass them to the LLM prompt for grounded responses

### UI flow

1. Open the app.
2. In the left panel, use **Train chunks** to build the index.
3. Ask a question and run the agent.
4. Review citations/notes showing retrieved context sources.

### RAG API endpoints

- `GET /api/rag/index` → current index status
- `POST /api/rag/index` → rebuild index

### Notes

- Retrieval is local and file-based (BM25-style lexical ranking) for hackathon portability.
- BYO model is still honored through `LLM_BASE_URL`, `LLM_API_KEY`, and `LLM_MODEL`.
- If no LLM is configured, the app returns deterministic fallback outputs while still surfacing retrieved source context.

## Hackathon workflow (recommended)

For the Build with DataHub Agent Hackathon, this app works best with a local DataHub plus sample datasets.

1. Start DataHub locally via quickstart.
2. Load one dataset from `./datasets` into DataHub.
3. Set this app to live mode (`DATAHUB_MODE=live`) with token + endpoint.
4. Run this UI and ask grounded metadata/lineage/SQL questions.

Local sample datasets in this repo:

- `./datasets/nyc-taxi`
- `./datasets/healthcare`
- `./datasets/fiction-retail`

Each dataset folder includes `ingest.yaml`, `add_lineage.py`, and `add_metadata.py`.

## Required values for live DataHub

You will need to provide:

- DataHub GraphQL URL or DataHub GMS base URL (the app normalizes to `/api/graphql`)
- DataHub personal access token or OAuth-enabled access token (`DATAHUB_GMS_TOKEN`)
- Optional actor URN (`DATAHUB_ACTOR_URN`) when your deployment expects actor-context headers
- Optional LLM endpoint and key if you want non-mocked generated text

Security note: keep tokens in local env/secrets tooling and never commit them to source control.

## MCP endpoint notes

- DataHub Cloud managed endpoint: `https://<tenant>.acryl.io/integrations/ai/mcp/`
- Universal OAuth endpoint: `https://mcp.datahub.com/mcp`
- Self-hosted MCP server reads `DATAHUB_GMS_URL` and `DATAHUB_GMS_TOKEN`.

## API choice quick rules

- **GraphQL**: best for interactive read/search UI flows.
- **Python / Java SDK**: best for bulk programmatic writes, ingestion, and automation.
- **MCP server**: best when an agent should call structured tools like search, lineage, schema, and dataset query history.

## Upstream references (local clones)

- MCP server reference: `/Users/hemantkumarthapa/Desktop/datahub_agent/mcp-server-datahub-main`
- DataHub docs source: `/Users/hemantkumarthapa/Desktop/datahub_agent/datahub-master`
- DataHub skills source: `/Users/hemantkumarthapa/Desktop/datahub_agent/datahub-skills-main`

These are useful for validating tool behavior, auth setup, and agent workflow patterns during hackathon iteration.

## Submission notes

- Include an Apache 2.0 license in the repository before final submission.
- Add a short demo video under 3 minutes.
- Keep the `examples/` folder in the repo so judges can inspect generated artifacts.
