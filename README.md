# Constellation AI Workspace

NotebookLM-style organization dashboard for ChatGPT + Claude workflows.

## Quick Start (Demo Ready)

1. Start the local app + API proxy:

```bash
cd "/Users/lifequestaimac/Library/Mobile Documents/com~apple~CloudDocs/_Codex Projects/GPTAI-HTML/AI LLM Dashboard"
npm install
npm start
```

2. Open:

`http://127.0.0.1:8787`

## Production Deploy (Render, Persistent Data)

1. Push this project to a GitHub repo.
2. In Render, create a new Blueprint service and select this repo.
3. Render will read `render.yaml` and create:
   - a Node web service
   - a persistent disk mounted at `/var/data`
4. In Render service settings, add these secrets:
   - `OPENAI_API_KEY` (optional)
   - `ANTHROPIC_API_KEY` (optional)
5. Deploy.
6. Open your live URL and create your workspace account.

Notes:
- Data persists because `DATA_DIR=/var/data` is on a persistent disk.
- Auth cookies are secure in production (`COOKIE_SECURE=true`).
- If you do not use Render, copy values from `.env.example`.

## Demo Flow (for your boss)

1. `Overview`: show workspace health and click `Export Exec Brief`.
2. `Import`: upload ChatGPT/Claude export ZIP and import with one click.
3. `Integrations`: add/test OpenAI and/or Anthropic keys.
4. `Threads`: open a thread and click `Generate AI Draft`.
5. `Sources`: add a source item to show linked evidence.
6. `Team`: add/remove members and show activity audit trail.
7. `Account`: create/login workspace account and sync shared data.

## Pages

- `/index.html` overview
- `/threads.html` thread workspace + AI draft generation
- `/sources.html` source library
- `/prompts.html` prompt vault
- `/import.html` one-click ZIP/JSON import
- `/integrations.html` provider setup and connection tests
- `/team.html` team workspace and activity feed
- `/account.html` auth + shared workspace sync controls

## Architecture

- `server.js`: static hosting + API proxy + auth + workspace persistence
- `ai.js`: provider client that uses proxy mode by default
- `store.js`: hybrid local + remote sync store

## Proxy Endpoints

- `GET /api/health`
- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`
- `GET /api/workspace/bootstrap`
- `PUT /api/workspace/bootstrap`
- `POST /api/import/parse`
- `POST /api/openai/test`
- `POST /api/openai/generate`
- `POST /api/anthropic/test`
- `POST /api/anthropic/generate`

## Security Notes

- Use `Integrations > Mode: Proxy` for demos and production-like behavior.
- Session-only key mode is supported (default; keys not persisted in localStorage).
- For production, move key storage to secure server secrets and authenticated backend sessions.
- Set `AUTH_SECRET` in production before launch.

## Enterprise Track

- Keep this importer for consumer and smaller teams.
- Add optional enterprise connectors later:
  - OpenAI Compliance API ingestion
  - Claude enterprise audit/export ingestion
- Market this as:
  - `Starter`: manual export + one-click import
  - `Pro/Enterprise`: policy-grade ingestion and retention controls
