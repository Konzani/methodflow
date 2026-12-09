import { NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { limit } from "@/lib/ratelimit";
import {
  claimJob,
  countRecent,
  countRunning,
  createJob,
  failJob,
  failStale,
  failStaleForUser,
  getJob,
  persistenceConfigured,
  pruneOldJobs,
  releaseJob,
  saveJob,
  type GraphSummary,
  type SimulationJob,
  type SimPhase,
} from "@/lib/simulate/jobs";

export const runtime = "nodejs";
export const maxDuration = 300;

const MAX_TEXT = 12_000;
const MAX_ROUNDS = 20;
const MIN_ROUNDS = 10;
const DAILY_CAP = Number(process.env.SIM_DAILY_CAP || 5) || 5;
const ADVANCE_BUDGET_MS = 24_000;
const WATCHDOG_MS = 310_000;

const base = () => (process.env.MIROFISH_API_URL || "http://127.0.0.1:5001").replace(/\/+$/, "");
const internalSecret = process.env.MIROFISH_INTERNAL_SECRET?.trim();

class EngineError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, message: string, code = "UPSTREAM_ERROR") {
    super(message);
    this.name = "EngineError";
    this.status = status;
    this.code = code;
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function withSecret(init: RequestInit): RequestInit {
  const headers = new Headers(init.headers);
  if (internalSecret) headers.set("X-Internal-Secret", internalSecret);
  return { ...init, headers };
}

async function engineFetch(
  path: string,
  init: RequestInit = {},
  timeoutMs = 60_000,
  attempt = 0,
): Promise<any> {
  let response: Response;
  try {
    response = await fetch(`${base()}${path}`, {
      ...withSecret(init),
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    if (attempt < 2) {
      await sleep([2000, 5000][attempt] ?? 5000);
      return engineFetch(path, init, timeoutMs, attempt + 1);
    }
    const reason = error instanceof Error ? error.message : "network error";
    throw new EngineError(503, `MiroFish request to ${path} failed: ${reason}`, "ENGINE_UNREACHABLE");
  }

  const text = await response.text();
  let body: any = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { success: false, error: text.slice(0, 500) };
  }

  if (!response.ok) {
    // Zep/DeepSeek rate limits are transient; wait them out instead of failing the job.
    const retryable = [429, 502, 504].includes(response.status);
    if (retryable && attempt < 3) {
      const header = Number(response.headers.get("retry-after"));
      const delay = Number.isFinite(header) && header > 0
        ? Math.min(header * 1000, 15_000)
        : [2000, 5000, 10_000][attempt] ?? 10_000;
      await sleep(delay);
      return engineFetch(path, init, timeoutMs, attempt + 1);
    }
    const detail = typeof body?.error === "string" ? body.error : `HTTP ${response.status} from ${path}`;
    const code = response.status === 429
      ? "UPSTREAM_RATE_LIMITED"
      : response.status === 404
        ? "NOT_FOUND"
        : response.status >= 500
          ? "UPSTREAM_ERROR"
          : "UPSTREAM_REJECTED";
    throw new EngineError(response.status, detail, code);
  }

  if (body && body.success === false) {
    throw new EngineError(502, String(body.error || body.message || "MiroFish returned success=false"), "UPSTREAM_ERROR");
  }
  return body;
}

async function engineHealth(): Promise<{ reachable: boolean; zepConfigured: boolean; url: string }> {
  try {
    const response = await fetch(`${base()}/health`, {
      ...withSecret({}),
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) return { reachable: false, zepConfigured: false, url: base() };
    const body = (await response.json()) as { zep_configured?: boolean };
    return { reachable: true, zepConfigured: body.zep_configured !== false, url: base() };
  } catch {
    return { reachable: false, zepConfigured: false, url: base() };
  }
}

function setStage(job: SimulationJob, stage: SimulationJob["stage"], progress: number, message: string) {
  job.stage = stage;
  job.progress = Math.max(0, Math.min(99, Math.round(progress)));
  job.message = message;
}

function summarizeGraph(payload: any, fallback: { nodes?: number; edges?: number } = {}): GraphSummary {
  const data = payload?.data ?? {};
  const nodes: any[] = Array.isArray(data.nodes) ? data.nodes : [];
  const edges: any[] = Array.isArray(data.edges) ? data.edges : [];
  const degree = new Map<string, number>();
  for (const edge of edges) {
    for (const key of ["source_node_name", "target_node_name"]) {
      const name = edge?.[key];
      if (typeof name === "string" && name) degree.set(name, (degree.get(name) ?? 0) + 1);
    }
  }
  const keyActors = [...degree.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([name]) => name);
  if (!keyActors.length) {
    for (const node of nodes) {
      if (typeof node?.name === "string" && node.name && keyActors.length < 8) keyActors.push(node.name);
    }
  }
  return {
    nodes: Number(data.node_count ?? fallback.nodes ?? nodes.length),
    edges: Number(data.edge_count ?? fallback.edges ?? edges.length),
    keyActors,
  };
}

function phaseOf(job: SimulationJob): SimPhase {
  return job.state.phase ?? "ontology";
}

function publicJob(job: SimulationJob) {
  return {
    jobId: job.id,
    status: job.status,
    stage: job.stage,
    progress: job.progress,
    message: job.message,
    rounds: job.rounds,
    simulationId: job.simulationId,
    reportMarkdown: job.reportMarkdown,
    graphSummary: job.graphSummary,
    error: job.error,
    elapsedMs: Date.now() - job.startedAt,
  };
}

/**
 * One serverless-safe advancement of the workflow. It persists after every transition and
 * never relies on a detached background loop surviving after the HTTP response.
 */
async function advanceJob(jobId: string): Promise<SimulationJob | null> {
  const claimed = await claimJob(jobId);
  if (!claimed) return getJob(jobId);
  const job = claimed;
  const token = job.lockToken!;
  const deadline = Date.now() + ADVANCE_BUDGET_MS;

  try {
    for (let step = 0; step < 10 && Date.now() < deadline; step++) {
      if (job.status !== "running") return job;
      job.state.phase ??= "ontology";

      if (job.state.phase === "ontology") {
        setStage(job, "ontology", 3, "Extracting Ontology");
        await saveJob(job, token);

        const form = new FormData();
        form.append("simulation_requirement", job.input.scenarioPrompt);
        form.append(
          "additional_context",
          "MethodFlow methodological stress test. Surface reviewer objections, fieldwork bottlenecks, validity threats, and concrete mitigations.",
        );
        form.append("project_name", `MethodFlow stress test ${new Date().toISOString().slice(0, 10)}`);
        form.append("files", new Blob([job.input.methodologyText], { type: "text/markdown" }), "methodflow-brief.md");
        const ontology = await engineFetch("/api/graph/ontology/generate", { method: "POST", body: form }, 180_000);
        const projectId = ontology?.data?.project_id;
        if (!projectId) throw new EngineError(502, "Ontology response did not include project_id", "ONTOLOGY_FAILED");
        job.state.projectId = projectId;
        job.state.phase = "graph_start";
        setStage(job, "graph", 14, `Ontology ready · ${ontology?.data?.ontology?.entity_types?.length ?? 0} entity types`);
        await saveJob(job, token);
        continue;
      }

      if (job.state.phase === "graph_start") {
        const projectId = job.state.projectId;
        if (!projectId) throw new EngineError(502, "Missing project id", "GRAPH_FAILED");
        const build = await engineFetch(
          "/api/graph/build",
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ project_id: projectId, graph_name: `MethodFlow ${projectId}` }),
          },
          60_000,
        );
        const taskId = build?.data?.task_id;
        if (!taskId) throw new EngineError(502, "Graph build response did not include task_id", "GRAPH_FAILED");
        job.state.buildTaskId = taskId;
        job.state.phase = "graph_poll";
        setStage(job, "graph", 15, "Building Graph");
        await saveJob(job, token);
        continue;
      }

      if (job.state.phase === "graph_poll") {
        const taskId = job.state.buildTaskId;
        if (!taskId) throw new EngineError(502, "Missing graph task id", "GRAPH_FAILED");
        const body = await engineFetch(`/api/graph/task/${encodeURIComponent(taskId)}`, {}, 30_000);
        const data = body?.data ?? {};
        const status = String(data.status ?? "");
        if (status === "failed") throw new EngineError(502, String(data.error || "Graph build failed"), "GRAPH_FAILED");
        if (status !== "completed") {
          const pct = Number(data.progress ?? 0);
          setStage(job, "graph", 15 + Math.min(28, pct * 0.28), String(data.message || "Building Graph"));
          await saveJob(job, token);
          return job;
        }
        const built = data.result ?? {};
        const graphId = built.graph_id;
        if (!graphId) throw new EngineError(502, "Graph build finished without a graph_id", "GRAPH_FAILED");
        job.state.graphId = graphId;
        job.graphSummary = {
          nodes: Number(built.node_count ?? 0),
          edges: Number(built.edge_count ?? 0),
          keyActors: [],
        };
        job.state.phase = "sim_create";
        setStage(job, "graph", 45, `Graph built · ${built.node_count ?? 0} nodes`);
        await saveJob(job, token);
        continue;
      }

      if (job.state.phase === "sim_create") {
        const { projectId, graphId } = job.state;
        if (!projectId || !graphId) throw new EngineError(502, "Missing graph identifiers", "SIMULATION_FAILED");
        const simulation = await engineFetch(
          "/api/simulation/create",
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ project_id: projectId, graph_id: graphId }),
          },
          60_000,
        );
        const simulationId = simulation?.data?.simulation_id;
        if (!simulationId) throw new EngineError(502, "Simulation create did not return simulation_id", "SIMULATION_FAILED");
        job.simulationId = simulationId;
        job.state.simulationId = simulationId;
        job.state.phase = "prepare_start";
        setStage(job, "simulating", 46, "Preparing agents");
        await saveJob(job, token);
        continue;
      }

      if (job.state.phase === "prepare_start") {
        const simulationId = job.state.simulationId;
        if (!simulationId) throw new EngineError(502, "Missing simulation id", "PREPARE_FAILED");
        const prepared = await engineFetch(
          "/api/simulation/prepare",
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ simulation_id: simulationId }),
          },
          60_000,
        );
        if (prepared?.data?.already_prepared) {
          job.state.phase = "sim_start";
        } else {
          const taskId = prepared?.data?.task_id;
          if (!taskId) throw new EngineError(502, "Prepare response did not include task_id", "PREPARE_FAILED");
          job.state.prepareTaskId = taskId;
          job.state.phase = "prepare_poll";
        }
        setStage(job, "simulating", 47, "Preparing agents");
        await saveJob(job, token);
        continue;
      }

      if (job.state.phase === "prepare_poll") {
        const { simulationId, prepareTaskId } = job.state;
        if (!simulationId || !prepareTaskId) throw new EngineError(502, "Missing prepare identifiers", "PREPARE_FAILED");
        const body = await engineFetch(
          "/api/simulation/prepare/status",
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ task_id: prepareTaskId, simulation_id: simulationId }),
          },
          30_000,
        );
        const data = body?.data ?? {};
        const status = String(data.status ?? "");
        if (status === "failed") throw new EngineError(502, String(data.error || "Agent preparation failed"), "PREPARE_FAILED");
        if (status === "completed" || status === "ready") {
          job.state.phase = "sim_start";
          await saveJob(job, token);
          continue;
        }
        const pct = Number(data.progress ?? 0);
        setStage(job, "simulating", 47 + Math.min(6, pct * 0.06), String(data.message || "Preparing agents"));
        await saveJob(job, token);
        return job;
      }

      if (job.state.phase === "sim_start") {
        const simulationId = job.state.simulationId;
        if (!simulationId) throw new EngineError(502, "Missing simulation id", "SIMULATION_FAILED");
        const started = await engineFetch(
          "/api/simulation/start",
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ simulation_id: simulationId, platform: "parallel", max_rounds: job.rounds }),
          },
          60_000,
        );
        const applied = Number(started?.data?.total_rounds ?? job.rounds) || job.rounds;
        job.state.appliedRounds = applied;
        job.state.phase = "run_poll";
        setStage(job, "simulating", 53, `Simulating Agents · 0/${applied}`);
        await saveJob(job, token);
        continue;
      }

      if (job.state.phase === "run_poll") {
        const simulationId = job.state.simulationId;
        if (!simulationId) throw new EngineError(502, "Missing simulation id", "SIMULATION_FAILED");
        const body = await engineFetch(`/api/simulation/${encodeURIComponent(simulationId)}/run-status`, {}, 30_000);
        const data = body?.data ?? {};
        const status = String(data.runner_status ?? "idle");
        if (status === "failed") throw new EngineError(502, String(data.error || "Simulation failed"), "SIMULATION_FAILED");
        if (status === "completed" || status === "stopped") {
          job.state.phase = "report_start";
          setStage(job, "report", 79, "Synthesizing Report");
          await saveJob(job, token);
          continue;
        }
        const current = Number(data.current_round ?? 0);
        const total = Number(data.total_rounds ?? job.state.appliedRounds ?? job.rounds) || job.rounds;
        setStage(job, "simulating", 53 + (total > 0 ? Math.min(25, (current / total) * 25) : 0), `Simulating Agents · round ${current}/${total}`);
        await saveJob(job, token);
        return job;
      }

      if (job.state.phase === "report_start") {
        const simulationId = job.state.simulationId;
        if (!simulationId) throw new EngineError(502, "Missing simulation id", "REPORT_FAILED");
        const generated = await engineFetch(
          "/api/report/generate",
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ simulation_id: simulationId }),
          },
          60_000,
        );
        const reportId = generated?.data?.report_id;
        if (!reportId) throw new EngineError(502, "Report generate did not return report_id", "REPORT_FAILED");
        job.state.reportId = reportId;
        if (String(generated?.data?.status ?? "") === "completed") {
          job.state.phase = "report_fetch";
        } else {
          const taskId = generated?.data?.task_id;
          if (!taskId) throw new EngineError(502, "Report generate did not return task_id", "REPORT_FAILED");
          job.state.reportTaskId = taskId;
          job.state.phase = "report_poll";
        }
        setStage(job, "report", 80, "Synthesizing Report");
        await saveJob(job, token);
        continue;
      }

      if (job.state.phase === "report_poll") {
        const reportTaskId = job.state.reportTaskId;
        if (!reportTaskId) throw new EngineError(502, "Missing report task id", "REPORT_FAILED");
        const body = await engineFetch(
          "/api/report/generate/status",
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ task_id: reportTaskId }),
          },
          30_000,
        );
        const data = body?.data ?? {};
        const status = String(data.status ?? "");
        if (status === "failed") throw new EngineError(502, String(data.error || "Report generation failed"), "REPORT_FAILED");
        if (status === "completed") {
          if (data.report_id) job.state.reportId = data.report_id;
          job.state.phase = "report_fetch";
          await saveJob(job, token);
          continue;
        }
        const pct = Number(data.progress ?? 0);
        setStage(job, "report", 80 + Math.min(16, pct * 0.16), String(data.message || "Synthesizing Report"));
        await saveJob(job, token);
        return job;
      }

      if (job.state.phase === "report_fetch") {
        const reportId = job.state.reportId;
        if (!reportId) throw new EngineError(502, "Missing report id", "REPORT_FAILED");
        const report = await engineFetch(`/api/report/${encodeURIComponent(reportId)}`, {}, 60_000);
        const markdown = String(report?.data?.markdown_content ?? "");
        if (!markdown.trim()) throw new EngineError(502, "MiroFish returned an empty report", "REPORT_EMPTY");
        job.reportMarkdown = markdown;
        job.graphSummary = job.graphSummary ?? { nodes: 0, edges: 0, keyActors: [] };
        if (job.state.graphId) {
          try {
            const graph = await engineFetch(`/api/graph/data/${encodeURIComponent(job.state.graphId)}`, {}, 60_000);
            job.graphSummary = summarizeGraph(graph, {
              nodes: job.graphSummary.nodes,
              edges: job.graphSummary.edges,
            });
          } catch {
            setStage(job, "report", 96, "Report ready · graph summary unavailable");
          }
        }
        job.status = "succeeded";
        job.stage = "report";
        job.progress = 100;
        job.message = "Simulation complete";
        job.state.phase = "report_fetch";
        await saveJob(job, token);
        return job;
      }

      throw new EngineError(500, `Unknown simulation phase: ${job.state.phase}`, "SERVER");
    }

    await saveJob(job, token);
    return job;
  } catch (error) {
    const engineError = error instanceof EngineError ? error : null;
    const code = engineError?.code ??
      (error instanceof Error && error.name === "TimeoutError" ? "UPSTREAM_TIMEOUT" : "SERVER");
    const message = engineError?.message ??
      (error instanceof Error ? error.message : "Simulation failed");
    await failJob(job.id, code, message);
    return getJob(job.id);
  } finally {
    await releaseJob(job.id, token);
  }
}

const Body = z.object({
  methodologyText: z.string().trim().min(20).max(MAX_TEXT),
  scenarioPrompt: z.string().trim().min(3).max(2000),
  rounds: z.number().int().min(MIN_ROUNDS).max(MAX_ROUNDS).default(10),
});

export async function POST(request: NextRequest) {
  let payload: unknown;
  try {
    const raw = await request.text();
    if (raw.length > 30_000) {
      return Response.json({ error: "TOO_LARGE", message: "Methodology and scenario exceed the request limit." }, { status: 413 });
    }
    payload = JSON.parse(raw);
  } catch {
    return Response.json({ error: "BAD_REQUEST", message: "Body must be valid JSON." }, { status: 400 });
  }

  if (!persistenceConfigured()) {
    return Response.json(
      { error: "PERSISTENCE_UNAVAILABLE", message: "Simulation persistence is not configured. Apply the simulation-jobs migration and set the Supabase service-role key." },
      { status: 503 },
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return Response.json({ error: "AUTH_REQUIRED", message: "Sign in to run a methodology simulation." }, { status: 401 });
  }

  const { data: profile } = await supabase.from("profiles").select("plan").eq("id", user.id).single();
  if (profile?.plan !== "pro") {
    return Response.json(
      { error: "PLAN_REQUIRED", message: "Scenario stress-tests are a Pro feature. Upgrade to run a MiroFish simulation." },
      { status: 403 },
    );
  }

  const parsed = Body.safeParse(payload);
  if (!parsed.success) {
    return Response.json(
      {
        error: "BAD_REQUEST",
        message: `methodologyText (20–${MAX_TEXT} chars), scenarioPrompt (3–2000 chars) and rounds (${MIN_ROUNDS}–${MAX_ROUNDS}) are required.`,
        issues: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })),
      },
      { status: 400 },
    );
  }

  if (!(await limit("sim_daily", user.id, undefined, DAILY_CAP, "1 d"))) {
    return Response.json({ error: "RATE_LIMITED", message: `Daily simulation limit reached (${DAILY_CAP}/day). Try again tomorrow.` }, { status: 429 });
  }
  let recent: number;
  let running: number;
  try {
    await failStaleForUser(user.id);
    recent = await countRecent(user.id);
    running = await countRunning(user.id);
  } catch (error) {
    console.error("[simulate] quota query failed", error);
    return Response.json(
      { error: "PERSISTENCE_UNAVAILABLE", message: "Simulation persistence is not ready. Apply the simulation-jobs migration in Supabase and try again." },
      { status: 503 },
    );
  }
  if (recent >= DAILY_CAP) {
    return Response.json({ error: "RATE_LIMITED", message: `Daily simulation limit reached (${DAILY_CAP}/day). Try again tomorrow.` }, { status: 429 });
  }
  if (running >= 1) {
    return Response.json({ error: "SIM_IN_PROGRESS", message: "You already have a simulation running. Wait for it to finish before starting another." }, { status: 429 });
  }

  const health = await engineHealth();
  if (!health.reachable) {
    return Response.json(
      { error: "ENGINE_UNREACHABLE", message: `MiroFish is not reachable at ${health.url}. Start the Flask backend on port 5001.` },
      { status: 503 },
    );
  }
  if (!health.zepConfigured) {
    return Response.json(
      {
        error: "ENGINE_DEGRADED",
        message: "MiroFish is running without ZEP_API_KEY, so GraphRAG and simulation endpoints are unavailable. Add the key to mirofish-engine/.env and restart the engine.",
      },
      { status: 503 },
    );
  }

  try {
    const job = await createJob(user.id, parsed.data);
    void pruneOldJobs().catch(() => {});
    return Response.json({ jobId: job.id, status: job.status, stage: job.stage, rounds: job.rounds }, { status: 202 });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/duplicate key|unique/i.test(message)) {
      return Response.json({ error: "SIM_IN_PROGRESS", message: "You already have a simulation running. Wait for it to finish before starting another." }, { status: 429 });
    }
    console.error("[simulate] create job failed", error);
    return Response.json(
      { error: "PERSISTENCE_UNAVAILABLE", message: "The simulation job could not be stored. Check the Supabase migration and service-role key." },
      { status: 503 },
    );
  }
}

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return Response.json({ error: "AUTH_REQUIRED", message: "Sign in to view simulation jobs." }, { status: 401 });
  }

  const jobId = request.nextUrl.searchParams.get("jobId");
  if (!jobId) {
    const health = await engineHealth();
    return Response.json({ engine: health, activeJobs: await countRunning(user.id) });
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(jobId)) {
    return Response.json({ error: "JOB_NOT_FOUND", message: "No simulation job with that id." }, { status: 404 });
  }

  let job = await getJob(jobId, user.id);
  if (!job) {
    return Response.json({ error: "JOB_NOT_FOUND", message: "No simulation job with that id." }, { status: 404 });
  }

  if (job.status === "running" && Date.now() - job.updatedAt > WATCHDOG_MS) {
    job = await failStale(job.id);
  }
  if (job?.status === "running" && Date.now() - job.startedAt > 45 * 60_000) {
    await failJob(job.id, "SIMULATION_TIMEOUT", "Simulation exceeded the 45-minute job limit.");
    job = await getJob(job.id, user.id);
  }
  if (job?.status === "running") {
    job = await advanceJob(job.id);
  }
  if (!job) {
    return Response.json({ error: "JOB_NOT_FOUND", message: "No simulation job with that id." }, { status: 404 });
  }
  return Response.json(publicJob(job));
}
