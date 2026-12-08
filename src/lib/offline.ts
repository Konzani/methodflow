import { fallbackFor } from "./templates";
import type { IR, Method, RequestMethod } from "./core/ir";

/** Compile-time flag set only for the Capacitor static build. */
export const OFFLINE = process.env.NEXT_PUBLIC_OFFLINE === "1";

const METHOD_LABEL: Record<Method, string> = {
  quantitative: "Quantitative",
  qualitative: "Qualitative",
  mixed: "Mixed methods",
  prisma: "Systematic review (PRISMA)",
  consort: "Randomised trial (CONSORT)",
  dsr: "Design science",
  survey: "Survey",
  experimental: "Experimental",
  custom: "Custom",
};

export function detectOfflineMethod(text: string): Method {
  const t = text.toLowerCase();
  if (/\b(prisma|systematic review|meta-analysis)\b/.test(t)) return "prisma";
  if (/\b(consort|randomi[sz]ed|randomized controlled|clinical trial)\b/.test(t)) return "consort";
  if (/\b(mixed[- ]methods?|convergent design|explanatory sequential|exploratory sequential)\b/.test(t)) return "mixed";
  if (/\b(qualitative|interview|focus group|thematic analysis|ethnograph)\b/.test(t)) return "qualitative";
  if (/\b(design science|design-science)\b/.test(t)) return "dsr";
  return "quantitative";
}

function extraction(text: string): string[] {
  const chunks = text
    .replace(/\r/g, "")
    .split(/\n+|(?<=[.!?;])\s+/)
    .map((s) => s.replace(/^\s*(?:\d+[).]|[-*•])\s*/, "").trim())
    .filter((s) => s.length >= 12 && s.length <= 120 && /[a-z]/i.test(s));
  return Array.from(new Set(chunks)).slice(0, 12);
}

const isConditional = (s: string) =>
  /\b(if|when|whether|unless|approval|approved|threshold|meets|satisf|exceed|below|above|accuracy|response rate)\b/i.test(s);

/**
 * Offline draft: deterministic, on-device blueprint. No network, no model call.
 * It seeds the chosen design's phases/decisions, then replaces step labels with the
 * researcher's own sentences. Users must review and edit every step.
 */
export function offlineDraft(text: string, request: RequestMethod): IR {
  const method: Method = request === "auto" ? detectOfflineMethod(text) : request;
  const ir = JSON.parse(JSON.stringify(fallbackFor(method))) as IR;
  const steps = extraction(text);
  const label = METHOD_LABEL[method] ?? "Custom";
  ir.meta.methodology = method;
  ir.meta.title = `Offline draft — ${label}`;
  ir.meta.caption = "Offline draft created on this device from your methodology text using a built-in design blueprint. Verify every step before submission.";
  if (!steps.length) return ir;

  const conditional = steps.filter(isConditional);
  const plain = steps.filter((s) => !isConditional(s));
  const nonDecision = ir.nodes.filter((n) => n.shape !== "terminator" && n.shape !== "decision");
  nonDecision.forEach((n, i) => {
    const step = plain[i] ?? steps[i];
    if (step) n.label = step.slice(0, 110);
  });
  const decisions = ir.nodes.filter((n) => n.shape === "decision");
  decisions.forEach((n, i) => {
    const c = conditional[i];
    if (c) n.label = (c.endsWith("?") ? c : `${c.replace(/[.!;]+$/, "")}?`).slice(0, 110);
  });
  return ir;
}
