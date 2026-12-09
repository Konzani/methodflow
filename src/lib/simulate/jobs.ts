import "server-only";
import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type SimPhase =
  | "ontology"
  | "graph_start"
  | "graph_poll"
  | "sim_create"
  | "prepare_start"
  | "prepare_poll"
  | "sim_start"
  | "run_poll"
  | "report_start"
  | "report_poll"
  | "report_fetch";

export type GraphSummary = { nodes: number; edges: number; keyActors: string[] };
export type JobError = { code: string; message: string };

export type SimulationJob = {
  id: string;
  userId: string;
  status: "running" | "succeeded" | "failed";
  stage: "queued" | "ontology" | "graph" | "simulating" | "report";
  progress: number;
  message: string;
  rounds: number;
  input: { methodologyText: string; scenarioPrompt: string; rounds: number };
  state: {
    phase?: SimPhase;
    projectId?: string;
    buildTaskId?: string;
    graphId?: string;
    simulationId?: string;
    prepareTaskId?: string;
    reportId?: string;
    reportTaskId?: string;
    appliedRounds?: number;
  };
  simulationId?: string;
  reportMarkdown?: string;
  graphSummary?: GraphSummary;
  error?: JobError;
  startedAt: number;
  updatedAt: number;
  lockToken?: string;
};

const globalStore = globalThis as unknown as { __mfSimJobsDb?: Map<string, SimulationJob> };
const memoryJobs: Map<string, SimulationJob> = (globalStore.__mfSimJobsDb ??= new Map());

const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;
const forceMemory = process.env.SIM_JOBS_MEMORY === "1" && process.env.NODE_ENV !== "production";
const memoryMode = forceMemory || !url || !key;

let client: SupabaseClient | null = null;
function admin(): SupabaseClient {
  if (memoryMode) throw new Error("SIM_JOBS_MEMORY");
  if (!client) client = createClient(url!, key!, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}

function rowToJob(row: any): SimulationJob {
  return {
    id: row.id,
    userId: row.user_id,
    status: row.status,
    stage: row.stage,
    progress: row.progress,
    message: row.message,
    rounds: row.rounds,
    input: row.input,
    state: row.state ?? {},
    simulationId: row.simulation_id ?? undefined,
    reportMarkdown: row.report_markdown ?? undefined,
    graphSummary: row.graph_summary ?? undefined,
    error: row.error ?? undefined,
    startedAt: new Date(row.started_at).getTime(),
    updatedAt: new Date(row.updated_at).getTime(),
    lockToken: row.lock_token ?? undefined,
  };
}

function persistable(job: SimulationJob) {
  return {
    status: job.status,
    stage: job.stage,
    progress: job.progress,
    message: job.message,
    state: job.state,
    simulation_id: job.simulationId ?? null,
    report_markdown: job.reportMarkdown ?? null,
    graph_summary: job.graphSummary ?? null,
    error: job.error ?? null,
    updated_at: new Date(job.updatedAt).toISOString(),
  };
}

export function persistenceConfigured() {
  return !memoryMode || forceMemory;
}

export async function createJob(
  userId: string,
  input: SimulationJob["input"],
): Promise<SimulationJob> {
  const job: SimulationJob = {
    id: randomUUID(),
    userId,
    status: "running",
    stage: "queued",
    progress: 0,
    message: "Queued",
    rounds: input.rounds,
    input,
    state: { phase: "ontology" },
    startedAt: Date.now(),
    updatedAt: Date.now(),
  };
  if (memoryMode) {
    memoryJobs.set(job.id, job);
    return job;
  }
  const { data, error } = await admin()
    .from("simulation_jobs")
    .insert({
      id: job.id,
      user_id: userId,
      status: job.status,
      stage: job.stage,
      progress: job.progress,
      message: job.message,
      rounds: job.rounds,
      input: job.input,
      state: job.state,
      started_at: new Date(job.startedAt).toISOString(),
      updated_at: new Date(job.updatedAt).toISOString(),
    })
    .select("*")
    .single();
  if (error) throw new Error(`Could not create simulation job: ${error.message}`);
  return rowToJob(data);
}

export async function getJob(id: string, userId?: string): Promise<SimulationJob | null> {
  if (memoryMode) {
    const job = memoryJobs.get(id);
    return job && (!userId || job.userId === userId) ? job : null;
  }
  let query = admin().from("simulation_jobs").select("*").eq("id", id);
  if (userId) query = query.eq("user_id", userId);
  const { data, error } = await query.maybeSingle();
  if (error) throw new Error(`Could not read simulation job: ${error.message}`);
  return data ? rowToJob(data) : null;
}

/** Atomically take the job lock so overlapping polls cannot advance the same stage twice. */
export async function claimJob(id: string): Promise<SimulationJob | null> {
  if (memoryMode) return memoryJobs.get(id) ?? null;
  const token = randomUUID();
  const now = new Date();
  const { data, error } = await admin()
    .from("simulation_jobs")
    .update({
      lock_token: token,
      locked_until: new Date(now.getTime() + 240_000).toISOString(),
      updated_at: now.toISOString(),
    })
    .eq("id", id)
    .eq("status", "running")
    .or(`locked_until.is.null,locked_until.lt.${now.toISOString()}`)
    .select("*")
    .maybeSingle();
  if (error) throw new Error(`Could not lock simulation job: ${error.message}`);
  return data ? rowToJob(data) : null;
}

export async function saveJob(job: SimulationJob, token?: string): Promise<void> {
  job.updatedAt = Date.now();
  if (memoryMode) {
    memoryJobs.set(job.id, job);
    return;
  }
  let query = admin().from("simulation_jobs").update(persistable(job)).eq("id", job.id);
  if (token) query = query.eq("lock_token", token);
  const { error } = await query;
  if (error) throw new Error(`Could not save simulation job: ${error.message}`);
}

export async function releaseJob(id: string, token: string): Promise<void> {
  if (memoryMode) return;
  await admin()
    .from("simulation_jobs")
    .update({ lock_token: null, locked_until: null })
    .eq("id", id)
    .eq("lock_token", token);
}

export async function failJob(id: string, code: string, message: string): Promise<void> {
  const now = new Date();
  if (memoryMode) {
    const job = memoryJobs.get(id);
    if (job) {
      job.status = "failed";
      job.error = { code, message };
      job.message = message;
      job.updatedAt = now.getTime();
    }
    return;
  }
  const { error } = await admin()
    .from("simulation_jobs")
    .update({
      status: "failed",
      error: { code, message },
      message,
      lock_token: null,
      locked_until: null,
      updated_at: now.toISOString(),
      completed_at: now.toISOString(),
    })
    .eq("id", id);
  if (error) throw new Error(`Could not fail simulation job: ${error.message}`);
}

export async function countRunning(userId: string): Promise<number> {
  if (memoryMode) {
    return [...memoryJobs.values()].filter((job) => job.userId === userId && job.status === "running").length;
  }
  const { count, error } = await admin()
    .from("simulation_jobs")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("status", "running");
  if (error) throw new Error(`Could not count running simulations: ${error.message}`);
  return count ?? 0;
}

/** Database-backed daily quota, independent of Upstash availability. */
export async function countRecent(userId: string, windowMs = 24 * 60 * 60 * 1000): Promise<number> {
  if (memoryMode) {
    const cutoff = Date.now() - windowMs;
    return [...memoryJobs.values()].filter((job) => job.userId === userId && job.startedAt >= cutoff).length;
  }
  const since = new Date(Date.now() - windowMs).toISOString();
  const { count, error } = await admin()
    .from("simulation_jobs")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .gte("started_at", since);
  if (error) throw new Error(`Could not count daily simulations: ${error.message}`);
  return count ?? 0;
}

/** Fail stale running rows before enforcing the one-job-per-user rule. */
export async function failStaleForUser(userId: string, maxAgeMs = 310_000): Promise<void> {
  const cutoff = new Date(Date.now() - maxAgeMs);
  if (memoryMode) {
    for (const job of memoryJobs.values()) {
      if (job.userId === userId && job.status === "running" && job.updatedAt < cutoff.getTime()) {
        job.status = "failed";
        job.error = { code: "SIMULATION_TIMEOUT", message: "Simulation timed out: no progress for more than 310 seconds." };
        job.message = job.error.message;
        job.updatedAt = Date.now();
      }
    }
    return;
  }
  const { error } = await admin()
    .from("simulation_jobs")
    .update({
      status: "failed",
      error: { code: "SIMULATION_TIMEOUT", message: "Simulation timed out: no progress for more than 310 seconds." },
      message: "Simulation timed out: no progress for more than 310 seconds.",
      lock_token: null,
      locked_until: null,
      updated_at: new Date().toISOString(),
      completed_at: new Date().toISOString(),
    })
    .eq("user_id", userId)
    .eq("status", "running")
    .lt("updated_at", cutoff.toISOString());
  if (error) throw new Error(`Could not clear stale simulations: ${error.message}`);
}

/** Serverless watchdog: a stale "running" row becomes failed instead of polling forever. */
export async function failStale(id: string, maxAgeMs = 310_000): Promise<SimulationJob | null> {
  const job = await getJob(id);
  if (!job || job.status !== "running") return job;
  if (Date.now() - job.updatedAt <= maxAgeMs) return job;
  await failJob(id, "SIMULATION_TIMEOUT", "Simulation timed out: no progress for more than 310 seconds.");
  return getJob(id);
}

export async function pruneOldJobs(): Promise<void> {
  if (memoryMode) return;
  const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  await admin().from("simulation_jobs").delete().lt("updated_at", cutoff);
}
