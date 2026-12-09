import type { IR } from "@/lib/core/ir";

const MAX = 12000;

export function methodologyBrief(ir: IR, sourceText: string, extra?: string): string {
  const lines: string[] = [];
  const title = ir.meta.title.trim() || "Untitled methodology";
  lines.push(`# ${title}`, "", `Research design: ${ir.meta.methodology}`);

  const src = sourceText.trim();
  if (src) lines.push("", "## Methodology text", "", src.slice(0, MAX));

  const key = extra?.trim();
  if (key) lines.push("", `Key details: ${key}`);

  if (ir.nodes.length) {
    lines.push("", "## Workflow steps", "");
    ir.nodes.forEach((n, i) => {
      const kind =
        n.shape === "decision"
          ? " (decision)"
          : n.shape === "terminator"
            ? " (start/end)"
            : "";
      lines.push(`${i + 1}. ${n.label}${kind}`);
    });

    const byId = new Map(ir.nodes.map((n) => [n.id, n.label]));
    const transitions = ir.edges
      .map((e) => {
        const a = byId.get(e.source);
        const b = byId.get(e.target);
        return a && b ? `- ${a} -> ${b}${e.label ? ` [${e.label}]` : ""}` : "";
      })
      .filter(Boolean);
    if (transitions.length) lines.push("", "## Transitions", "", ...transitions);

    const phases = ir.groups.filter((g) => g.label.trim()).map((g) => `- ${g.label}`);
    if (phases.length) lines.push("", "## Phases", "", ...phases);
  }

  return lines.join("\n").slice(0, MAX);
}
