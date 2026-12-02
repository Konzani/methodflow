// Canonical production host. Legacy Geodesia hosts are explicitly remapped so stale
// NEXT_PUBLIC_SITE_URL values cannot leak into canonicals, sitemaps or JSON-LD.
const DEFAULT_URL = "https://methodflow.alethevis.org";
const LEGACY_URL = /^https?:\/\/(?:flowchart|methodflow)\.geodesia\.online\/?$/i;
const ENV_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "").trim().replace(/\/$/, "");

export const SITE = {
  name: "MethodFlow",
  aiName: "MethodFlow AI",
  url: ENV_URL && !LEGACY_URL.test(ENV_URL) ? ENV_URL : DEFAULT_URL,
  tagline: "MethodFlow AI — methodology flowcharts, drawn to thesis standard.",
  desc: "MethodFlow AI turns your methodology paragraph or research document into an editable, thesis-ready flowchart. Generate phases, decisions and labelled branches, then export to Word, PDF, SVG or LaTeX. Free to start; Pro adds the deeper MethodFlow AI engine, document upload, watermark-free exports and cloud save.",
  email: "contact@alethevis.org",
  parent: "Alethevis",
  parentUrl: "https://alethevis.org",
};
