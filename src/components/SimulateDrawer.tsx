"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

type Stage = "queued" | "ontology" | "graph" | "simulating" | "report";
type Status = "running" | "succeeded" | "failed";

type GraphSummary = { nodes: number; edges: number; keyActors: string[] };

type Job = {
  jobId: string;
  status: Status;
  stage: Stage;
  progress: number;
  message: string;
  rounds: number;
  simulationId?: string;
  reportMarkdown?: string;
  graphSummary?: GraphSummary;
  error?: { code: string; message: string };
  elapsedMs: number;
};

type Props = {
  open: boolean;
  onClose: () => void;
  methodologyText: string;
};

const INK = "#0B1426";
const PANEL = "#131E35";
const GOLD = "#C5A059";
const LINE = "#25324A";
const TEXT = "#E7ECF5";
const MUTED = "#8C99B0";

const STEPS: { key: Stage; label: string }[] = [
  { key: "ontology", label: "Extracting Ontology" },
  { key: "graph", label: "Building Graph" },
  { key: "simulating", label: "Simulating Agents" },
  { key: "report", label: "Synthesizing Report" },
];

const rank = (stage: Stage) => {
  const index = STEPS.findIndex((step) => step.key === stage);
  return index < 0 ? -1 : index;
};

function inline(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g).filter(Boolean);
  return parts.map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={index} style={{ color: "#FFFFFF", fontWeight: 600 }}>
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={index}
          style={{ background: "#0F1A2C", border: `1px solid ${LINE}`, borderRadius: 3, padding: "1px 4px", fontSize: "0.92em" }}
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith("*") && part.endsWith("*")) {
      return <em key={index}>{part.slice(1, -1)}</em>;
    }
    return <span key={index}>{part}</span>;
  });
}

function Markdown({ source }: { source: string }) {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let list: string[] = [];
  let code: string[] | null = null;

  const flushList = () => {
    if (!list.length) return;
    blocks.push(
      <ul key={`ul-${blocks.length}`} style={{ margin: "10px 0", paddingLeft: 20, color: "#D6DEEB" }}>
        {list.map((item, index) => (
          <li key={index} style={{ margin: "4px 0", lineHeight: 1.6 }}>
            {inline(item)}
          </li>
        ))}
      </ul>,
    );
    list = [];
  };

  for (const raw of lines) {
    const line = raw.trimEnd();

    if (line.startsWith("```")) {
      if (code) {
        blocks.push(
          <pre
            key={`pre-${blocks.length}`}
            style={{ background: "#0A1322", border: `1px solid ${LINE}`, borderRadius: 4, padding: 12, overflowX: "auto", fontSize: 12.5, color: "#C9D6EA" }}
          >
            {code.join("\n")}
          </pre>,
        );
        code = null;
      } else {
        flushList();
        code = [];
      }
      continue;
    }

    if (code) {
      code.push(raw);
      continue;
    }

    if (!line.trim()) {
      flushList();
      continue;
    }

    if (/^#{1,6}\s/.test(line)) {
      flushList();
      const level = line.match(/^#+/)?.[0].length ?? 1;
      const text = line.replace(/^#+\s*/, "");
      blocks.push(
        <div
          key={`h-${blocks.length}`}
          style={{
            fontFamily: "Georgia, serif",
            fontWeight: 600,
            fontSize: level <= 2 ? 20 : 16,
            color: level <= 2 ? GOLD : TEXT,
            margin: blocks.length ? "22px 0 8px" : "0 0 8px",
            letterSpacing: 0.2,
          }}
        >
          {inline(text)}
        </div>,
      );
      continue;
    }

    if (/^([-*]|\d+\.)\s/.test(line)) {
      list.push(line.replace(/^([-*]|\d+\.)\s*/, ""));
      continue;
    }

    if (line.startsWith(">")) {
      flushList();
      blocks.push(
        <blockquote
          key={`q-${blocks.length}`}
          style={{ margin: "10px 0", padding: "2px 0 2px 12px", borderLeft: `2px solid ${GOLD}`, color: MUTED, fontStyle: "italic" }}
        >
          {inline(line.replace(/^>\s?/, ""))}
        </blockquote>,
      );
      continue;
    }

    if (/^-{3,}$/.test(line.trim())) {
      flushList();
      blocks.push(<hr key={`hr-${blocks.length}`} style={{ border: 0, borderTop: `1px solid ${LINE}`, margin: "18px 0" }} />);
      continue;
    }

    flushList();
    blocks.push(
      <p key={`p-${blocks.length}`} style={{ margin: "9px 0", lineHeight: 1.7, color: "#D6DEEB" }}>
        {inline(line)}
      </p>,
    );
  }

  flushList();
  return <div style={{ fontSize: 14 }}>{blocks}</div>;
}

export function SimulateDrawer({ open, onClose, methodologyText }: Props) {
  const [scenario, setScenario] = useState("Peer-review critique and fieldwork bottleneck analysis");
  const [rounds, setRounds] = useState(10);
  const [job, setJob] = useState<Job | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [gate, setGate] = useState<"signin" | "upgrade" | null>(null);
  const [starting, setStarting] = useState(false);
  const [copied, setCopied] = useState(false);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const reset = useCallback(() => {
    setJob(null);
    setError(null);
    setGate(null);
    setCopied(false);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    panelRef.current?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!job || job.status !== "running") return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      try {
        const response = await fetch(`/api/simulate?jobId=${encodeURIComponent(job.jobId)}`, { cache: "no-store" });
        const data = (await response.json()) as Job & { message?: string; error?: { code: string; message: string } };
        if (!live) return;
        if (response.status === 401) {
          setGate("signin");
          setError("Sign in to continue watching this simulation.");
          setJob((current) => (current ? { ...current, status: "failed" } : current));
          return;
        }
        if (response.status === 403) {
          setGate("upgrade");
          setError("Scenario stress-tests are a Pro feature.");
          setJob((current) => (current ? { ...current, status: "failed" } : current));
          return;
        }
        if (response.status === 404) {
          setError("This simulation job expired. Start a new stress-test.");
          setJob((current) => (current ? { ...current, status: "failed" } : current));
          return;
        }
        if (!response.ok) {
          setError(data?.error?.message ?? data?.message ?? "Lost contact with the simulation job.");
          setJob((current) => (current ? { ...current, status: "failed" } : current));
          return;
        }
        setJob(data);
        if (data.status === "running") timer = setTimeout(poll, 2000);
      } catch {
        if (live) {
          setError("Lost contact with the simulation job. It will be retried by the server watchdog.");
          setJob((current) => (current ? { ...current, status: "failed" } : current));
        }
      }
    };
    timer = setTimeout(poll, 1200);
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
    };
  }, [job?.jobId, job?.status]);

  const start = async () => {
    if (starting) return;
    setStarting(true);
    setError(null);
    setGate(null);
    setCopied(false);
    try {
      const response = await fetch("/api/simulate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ methodologyText, scenarioPrompt: scenario, rounds }),
      });
      const data = await response.json();
      if (!response.ok) {
        if (response.status === 401) setGate("signin");
        else if (response.status === 403) setGate("upgrade");
        setError(String(data?.message ?? data?.error ?? "The simulation could not start."));
        setJob(null);
        return;
      }
      setJob({
        jobId: data.jobId,
        status: "running",
        stage: "queued",
        progress: 0,
        message: "Queued",
        rounds: data.rounds ?? rounds,
        elapsedMs: 0,
      });
    } catch {
      setError("The MethodFlow server could not reach the simulation route.");
    } finally {
      setStarting(false);
    }
  };

  const copyReport = async () => {
    if (!job?.reportMarkdown) return;
    try {
      await navigator.clipboard.writeText(job.reportMarkdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Clipboard access was blocked by the browser.");
    }
  };

  const downloadReport = () => {
    if (!job?.reportMarkdown) return;
    const blob = new Blob([job.reportMarkdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `methodflow-stress-test-${job.simulationId ?? job.jobId}.md`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  if (!open) return null;

  const active = job ? rank(job.stage) : -1;
  const finished = job?.status === "succeeded";
  const running = job?.status === "running";

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 300, display: "flex", justifyContent: "flex-end" }}>
      <button
        aria-label="Close simulation panel"
        onClick={onClose}
        style={{ position: "absolute", inset: 0, background: "rgba(5, 10, 20, 0.55)", border: 0, cursor: "default" }}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Simulate Methodology Stress-Test"
        tabIndex={-1}
        style={{
          position: "relative",
          width: "min(620px, 100%)",
          height: "100%",
          background: INK,
          color: TEXT,
          borderLeft: `1px solid ${LINE}`,
          boxShadow: "-24px 0 60px rgba(0,0,0,.45)",
          display: "flex",
          flexDirection: "column",
          outline: "none",
        }}
      >
        <header style={{ padding: "22px 26px 18px", borderBottom: `1px solid ${LINE}`, background: PANEL }}>
          <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 16 }}>
            <div>
              <div style={{ fontSize: 11, letterSpacing: 2.4, textTransform: "uppercase", color: GOLD, fontWeight: 600 }}>
                MiroFish · OASIS · Pro
              </div>
              <h2 style={{ margin: "6px 0 0", fontFamily: "Georgia, serif", fontSize: 24, fontWeight: 600, color: TEXT }}>
                Simulate Methodology Stress-Test
              </h2>
            </div>
            <button
              onClick={onClose}
              aria-label="Close"
              style={{ background: "none", border: `1px solid ${LINE}`, color: MUTED, borderRadius: 4, width: 32, height: 32, cursor: "pointer", fontSize: 16 }}
            >
              ×
            </button>
          </div>
          <p style={{ margin: "10px 0 0", fontSize: 13, color: MUTED, lineHeight: 1.6 }}>
            Run your current method through a multi-agent world, then read the forecast. Pro feature · 5 runs/day.
          </p>
        </header>

        <div style={{ flex: 1, overflowY: "auto", padding: "22px 26px 30px" }}>
          <label style={{ display: "block", fontSize: 11, letterSpacing: 1.6, textTransform: "uppercase", color: MUTED, marginBottom: 6 }}>
            Scenario prompt
          </label>
          <textarea
            value={scenario}
            onChange={(event) => setScenario(event.target.value)}
            maxLength={2000}
            rows={3}
            disabled={running}
            placeholder="e.g. Peer-review critique and fieldwork bottleneck analysis"
            style={{
              width: "100%",
              resize: "vertical",
              background: "#0A1322",
              border: `1px solid ${LINE}`,
              borderRadius: 4,
              padding: "10px 12px",
              color: TEXT,
              fontSize: 14,
              lineHeight: 1.55,
              outline: "none",
              boxSizing: "border-box",
            }}
          />

          <div style={{ display: "flex", alignItems: "flex-end", gap: 16, marginTop: 16 }}>
            <label style={{ fontSize: 11, letterSpacing: 1.6, textTransform: "uppercase", color: MUTED }}>
              Rounds
              <input
                type="number"
                min={10}
                max={20}
                value={rounds}
                disabled={running}
                onChange={(event) => setRounds(Math.max(10, Math.min(20, Number(event.target.value) || 10)))}
                style={{
                  display: "block",
                  marginTop: 6,
                  width: 84,
                  background: "#0A1322",
                  border: `1px solid ${LINE}`,
                  borderRadius: 4,
                  padding: "8px 10px",
                  color: TEXT,
                  fontSize: 14,
                }}
              />
            </label>
            <div style={{ flex: 1, fontSize: 12, color: MUTED, lineHeight: 1.5 }}>
              {methodologyText.length.toLocaleString()} characters of method context will be sent.
            </div>
            <button
              onClick={start}
              disabled={running || starting || methodologyText.trim().length < 20}
              style={{
                background: running ? "#3A4356" : GOLD,
                color: running ? MUTED : "#141008",
                border: 0,
                borderRadius: 4,
                padding: "11px 20px",
                fontSize: 13,
                fontWeight: 700,
                letterSpacing: 0.6,
                cursor: running || starting ? "default" : "pointer",
              }}
            >
              {running ? "Running…" : starting ? "Starting…" : finished ? "Run again" : "Run stress-test"}
            </button>
          </div>

          {error && (
            <div
              role="alert"
              style={{ marginTop: 18, border: "1px solid #6B3030", background: "#241318", borderRadius: 4, padding: "10px 12px", color: "#F0B9B9", fontSize: 13, lineHeight: 1.55 }}
            >
              {error}
              {gate === "signin" && (
                <a href="/login?next=%2Fapp" style={{ display: "inline-block", marginTop: 8, color: GOLD, fontWeight: 600 }}>
                  Sign in to MethodFlow →
                </a>
              )}
              {gate === "upgrade" && (
                <a href="/pricing" style={{ display: "inline-block", marginTop: 8, color: GOLD, fontWeight: 600 }}>
                  Upgrade to MethodFlow AI Pro →
                </a>
              )}
            </div>
          )}

          {job && (
            <div style={{ marginTop: 22 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: MUTED, marginBottom: 8 }}>
                <span>{job.message}</span>
                <span style={{ color: GOLD, fontVariantNumeric: "tabular-nums" }}>{job.progress}%</span>
              </div>
              <div style={{ height: 4, background: "#1C2942", borderRadius: 2, overflow: "hidden" }}>
                <div
                  style={{
                    width: `${job.progress}%`,
                    height: "100%",
                    background: job.status === "failed" ? "#8C3A3A" : GOLD,
                    transition: "width 400ms ease",
                  }}
                />
              </div>

              <ol style={{ listStyle: "none", padding: 0, margin: "18px 0 0", display: "grid", gap: 10 }}>
                {STEPS.map((step, index) => {
                  const done = finished || index < active;
                  const current = running && index === active;
                  return (
                    <li key={step.key} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13 }}>
                      <span
                        style={{
                          width: 18,
                          height: 18,
                          borderRadius: "50%",
                          border: `1px solid ${done ? GOLD : current ? GOLD : LINE}`,
                          background: done ? GOLD : "transparent",
                          color: done ? "#141008" : current ? GOLD : MUTED,
                          display: "grid",
                          placeItems: "center",
                          fontSize: 10,
                          fontWeight: 700,
                          flex: "0 0 auto",
                        }}
                      >
                        {done ? "✓" : index + 1}
                      </span>
                      <span style={{ color: done || current ? TEXT : MUTED }}>{step.label}</span>
                      {current && <span style={{ color: GOLD, fontSize: 11, letterSpacing: 1 }}>· live</span>}
                    </li>
                  );
                })}
              </ol>

              {job.graphSummary && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 18 }}>
                  {[
                    `${job.graphSummary.nodes} nodes`,
                    `${job.graphSummary.edges} edges`,
                    job.simulationId ? `sim ${job.simulationId.slice(0, 14)}` : "",
                  ]
                    .filter(Boolean)
                    .map((label) => (
                      <span
                        key={label}
                        style={{ border: `1px solid ${LINE}`, background: PANEL, color: "#C6D0E2", borderRadius: 999, padding: "4px 10px", fontSize: 11.5 }}
                      >
                        {label}
                      </span>
                    ))}
                </div>
              )}

              {job.graphSummary && job.graphSummary.keyActors.length > 0 && (
                <div style={{ marginTop: 12, fontSize: 12, color: MUTED, lineHeight: 1.6 }}>
                  <span style={{ color: GOLD }}>Key actors · </span>
                  {job.graphSummary.keyActors.join(", ")}
                </div>
              )}
            </div>
          )}

          {job?.status === "failed" && job.error && (
            <div style={{ marginTop: 16, border: "1px solid #6B3030", background: "#241318", borderRadius: 4, padding: "10px 12px", color: "#F0B9B9", fontSize: 13, lineHeight: 1.55 }}>
              <strong style={{ display: "block", marginBottom: 4, letterSpacing: 0.4 }}>{job.error.code}</strong>
              {job.error.message}
            </div>
          )}

          {job?.reportMarkdown && (
            <article style={{ marginTop: 26, borderTop: `1px solid ${LINE}`, paddingTop: 20 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 12 }}>
                <h3 style={{ margin: 0, fontFamily: "Georgia, serif", fontSize: 18, color: TEXT }}>Forecast</h3>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    onClick={copyReport}
                    style={{ background: "none", border: `1px solid ${LINE}`, color: "#C6D0E2", borderRadius: 4, padding: "6px 10px", fontSize: 12, cursor: "pointer" }}
                  >
                    {copied ? "Copied" : "Copy"}
                  </button>
                  <button
                    onClick={downloadReport}
                    style={{ background: "none", border: `1px solid ${LINE}`, color: "#C6D0E2", borderRadius: 4, padding: "6px 10px", fontSize: 12, cursor: "pointer" }}
                  >
                    .md
                  </button>
                </div>
              </div>
              <Markdown source={job.reportMarkdown} />
            </article>
          )}

          {!job && !error && (
            <div style={{ marginTop: 24, border: `1px dashed ${LINE}`, borderRadius: 4, padding: "16px 14px", color: MUTED, fontSize: 12.5, lineHeight: 1.7 }}>
              The engine builds a knowledge graph from your method, casts agents drawn from its entities, runs the OASIS
              simulation, and returns a reviewer-style forecast. This is a Pro feature; runs are processed by the MethodFlow
              MiroFish engine and limited to 5 per day.
            </div>
          )}
        </div>

        <footer style={{ padding: "12px 26px", borderTop: `1px solid ${LINE}`, background: PANEL, display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11, color: MUTED }}>
          <span>{job ? `Elapsed ${Math.round(job.elapsedMs / 1000)}s` : "Pro · MiroFish OASIS engine"}</span>
          {job && !running && (
            <button onClick={reset} style={{ background: "none", border: 0, color: GOLD, fontSize: 11, cursor: "pointer", letterSpacing: 0.6 }}>
              Clear result
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
