import { describe, expect, it } from "vitest";
import { detectOfflineMethod, offlineDraft } from "@/lib/offline";
import { IRSchema } from "@/lib/core/ir";

const text =
  "A cross-sectional survey was conducted with 250 postgraduate students recruited through stratified random sampling. Data were collected using a validated 45-item questionnaire. Ethical approval was obtained from the institutional review board. If the response rate is below 50%, a reminder is sent. Responses were analysed using descriptive statistics and hierarchical multiple regression in SPSS.";

describe("offline edition draft", () => {
  it("detects the design from the text", () => {
    expect(detectOfflineMethod(text)).toBe("quantitative");
    expect(detectOfflineMethod("A systematic review following PRISMA 2020.")).toBe("prisma");
    expect(detectOfflineMethod("Semi-structured interviews analysed with thematic analysis.")).toBe("qualitative");
    expect(detectOfflineMethod("A convergent mixed methods design.")).toBe("mixed");
  });

  it("creates a schema-valid diagram without any network call", () => {
    const ir = offlineDraft(text, "auto");
    const parsed = IRSchema.safeParse(ir);
    expect(parsed.success).toBe(true);
    expect(ir.meta.methodology).toBe("quantitative");
    expect(ir.meta.title).toContain("Offline draft");
    expect(ir.nodes.length).toBeGreaterThan(3);
    expect(ir.nodes.some((n) => /cross-sectional survey/i.test(n.label))).toBe(true);
    expect(ir.nodes.some((n) => n.shape === "terminator")).toBe(true);
  });

  it("honours an explicitly selected design and stays valid for non-quantitative text", () => {
    const ir = offlineDraft("Interviews were coded thematically.", "mixed");
    expect(IRSchema.safeParse(ir).success).toBe(true);
    expect(ir.meta.methodology).toBe("mixed");
  });

  it("falls back to a valid template when there is no usable text", () => {
    const ir = offlineDraft("", "auto");
    expect(IRSchema.safeParse(ir).success).toBe(true);
    expect(ir.nodes.length).toBeGreaterThan(1);
  });
});
