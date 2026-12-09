# Scenario simulation (MiroFish)

MethodFlow can run the current method and workflow through MiroFish, a multi-agent OASIS
simulation, and return a reviewer-style Markdown forecast.

## Topology

| Piece | Location | Purpose |
| --- | --- | --- |
| MiroFish Flask engine | `../mirofish-engine` | ontology, graph, OASIS run, report |
| Orchestrator | `src/app/api/simulate/route.ts` | auth, quotas, persisted state machine |
| Job store | Supabase `simulation_jobs` | survives serverless containers; poll-driven |
| UI drawer | `src/components/SimulateDrawer.tsx` | start, poll, render forecast |

There is **no detached background loop**. `POST` validates and stores a job, then each
authenticated `GET ?jobId=` advances the job by one bounded step and persists after every
transition. This is deliberately compatible with Vercel functions that freeze immediately
after returning the response.

## Database migration

Run once in Supabase → SQL Editor:

```sql
-- supabase/migrations/0002_simulation_jobs.sql
```

The table is RLS-enabled with no policies; only the server service-role key can access it.
The API additionally checks job ownership (`user_id = auth.uid()` from the session).

## Authentication and plan

- `POST` and `GET` require a signed-in MethodFlow user (Supabase session cookies).
- Simulations are **Pro-only**; free users get `403 PLAN_REQUIRED`.
- Pro limits: **5 simulations/day**, **one running job per user**, **10–20 rounds**,
  **12,000 character** methodology brief, 3–2,000 character scenario prompt.
- The daily quota is enforced twice: Upstash rate limit and a Supabase count, so it holds
  even if Redis is unavailable.
- A unique partial index on `(user_id) WHERE status = 'running'` enforces the concurrency
  rule under racing requests.

## Engine shared-secret authentication

Set the same random value in both places:

```env
# mirofish-engine/.env
MIROFISH_INTERNAL_SECRET=<long-random-secret>

# methodflow-work/.env.local / Vercel
MIROFISH_INTERNAL_SECRET=<same-value>
```

Every Flask request is rejected with `401 UNAUTHORIZED` unless it carries
`X-Internal-Secret`. Local development can leave it empty on both sides; production must
set it. The Next route attaches the header to every engine call, including `/health`.

```powershell
curl.exe -H "X-Internal-Secret: <secret>" http://127.0.0.1:5001/health
```

## Upstream resilience

`engineFetch` retries HTTP **429**, **502** and **504** with exponential backoff
(2s, 5s, 10s), honouring `Retry-After` when present. This covers Zep Cloud free-tier
throttling during graph build and simulation. After retries are exhausted the job fails
with `UPSTREAM_RATE_LIMITED`/`UPSTREAM_ERROR` instead of hanging.

## Timeouts and watchdog

- `GET` fails a running job if `updated_at` is older than **310 seconds** →
  `SIMULATION_TIMEOUT`.
- A hard **45-minute** job ceiling also fails stalled jobs.
- Locks (`locked_until`, `lock_token`) prevent overlapping polls from advancing the same
  step twice; the lock is released after each bounded advancement.
- Client polling is sequential (no overlapping requests) with a 2s interval.

## API

`POST /api/simulate` (Pro session required)

```json
{ "methodologyText": "...", "scenarioPrompt": "...", "rounds": 10 }
```

Returns `202 { jobId, status, stage, rounds }`.

`GET /api/simulate?jobId=<id>` (owner session required)

```json
{
  "jobId": "...",
  "status": "running | succeeded | failed",
  "stage": "queued | ontology | graph | simulating | report",
  "progress": 0,
  "message": "Simulating Agents · round 4/10",
  "simulationId": "sim_...",
  "graphSummary": { "nodes": 12, "edges": 14, "keyActors": ["..."] },
  "reportMarkdown": "# ...",
  "error": { "code": "SIMULATION_TIMEOUT", "message": "..." }
}
```

`GET /api/simulate` without `jobId` returns engine reachability and the signed-in user's
active job count.

## Failure codes

| Code | HTTP | Meaning |
| --- | --- | --- |
| `AUTH_REQUIRED` | 401 | No MethodFlow session |
| `PLAN_REQUIRED` | 403 | Not a Pro account |
| `RATE_LIMITED` | 429 | 5/day quota reached |
| `SIM_IN_PROGRESS` | 429 | Another simulation is running |
| `ENGINE_UNREACHABLE` | 503 | Engine not reachable |
| `ENGINE_DEGRADED` | 503 | Engine has no ZEP_API_KEY |
| `PERSISTENCE_UNAVAILABLE` | 503 | Migration/service key missing |
| `SIMULATION_TIMEOUT` | job | 310s no progress or 45min ceiling |
| `UPSTREAM_RATE_LIMITED` | job | 429 after retries |
| `UPSTREAM_ERROR` | job | Engine 5xx / success:false |

## Local development

Engine:

```powershell
cd ..\mirofish-engine
# .env: LLM_API_KEY, LLM_BASE_URL, LLM_MODEL_NAME, ZEP_API_KEY, MIROFISH_INTERNAL_SECRET
python -m uv sync --python 3.12 --directory backend
$env:FLASK_HOST='127.0.0.1'; $env:FLASK_PORT='5001'
backend\.venv\Scripts\python.exe backend\run.py
```

MethodFlow:

```powershell
# .env.local: MIROFISH_API_URL=http://127.0.0.1:5001 and the same MIROFISH_INTERNAL_SECRET
npm run dev
```

The migration must exist even locally; use the same Supabase project. Set
`SIM_JOBS_MEMORY=1` only for a throwaway local mock; it is explicitly disabled as a
production fallback.

## Offline smoke test

`../tmp/mock-mirofish.mjs` mocks every engine endpoint. It now needs the same
`X-Internal-Secret` if the engine runs with a secret; when using the mock, start MethodFlow
with `SIM_JOBS_MEMORY=1` and a signed-in Pro test user, or exercise the engine auth directly.
