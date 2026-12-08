/**
 * Build a fully static, offline-only copy of the editor for Capacitor.
 *
 * The web product needs API routes, middleware, Supabase and billing. A pure static
 * export cannot include any of those, so this script temporarily moves every server
 * route out of src/app, replaces the landing page with the editor, builds `out/`, and
 * restores the repository in a finally block.
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const appDir = path.join(root, "src", "app");
const aside = path.join(root, ".mobile-aside");
const outDir = path.join(root, "out");
const keep = new Set(["layout.tsx", "page.tsx", "icon.svg"]);
const moved = [];

function move(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.renameSync(from, to);
  moved.push([from, to]);
}

const pagePath = path.join(appDir, "page.tsx");
const originalPage = fs.readFileSync(pagePath, "utf8");

try {
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.rmSync(aside, { recursive: true, force: true });
  fs.mkdirSync(aside, { recursive: true });

  // Remove every route except the ones needed for a single-screen editor app.
  for (const entry of fs.readdirSync(appDir)) {
    if (keep.has(entry)) continue;
    move(path.join(appDir, entry), path.join(aside, "app", entry));
  }
  const middleware = path.join(root, "src", "middleware.ts");
  if (fs.existsSync(middleware)) move(middleware, path.join(aside, "middleware.ts"));

  // The native app opens straight into the editor: no marketing, auth, pricing or APIs.
  fs.writeFileSync(
    pagePath,
    `import type { Metadata } from "next";
import Editor from "@/components/Editor";

export const metadata: Metadata = {
  title: "MethodFlow AI — Offline Editor",
  robots: { index: false, follow: false },
};

export default function MobileHome() {
  return <Editor />;
}
`
  );

  const env = { ...process.env, MOBILE_BUILD: "1", NEXT_PUBLIC_OFFLINE: "1", NODE_ENV: "production" };
  const npx = process.platform === "win32" ? "npx.cmd" : "npx";
  const res = spawnSync(npx, ["next", "build"], { cwd: root, env, stdio: "inherit", shell: process.platform === "win32" });
  if (res.status !== 0) throw new Error(`next build failed with exit code ${res.status}`);

  const index = path.join(outDir, "index.html");
  if (!fs.existsSync(index)) throw new Error("static export did not produce out/index.html");
  const files = fs.readdirSync(outDir).length;
  const bytes = fs.statSync(index).size;
  console.log(`\n[offline-build] out/index.html ${bytes} bytes · ${files} top-level entries`);
  console.log("[offline-build] static editor build complete");
} finally {
  fs.writeFileSync(pagePath, originalPage);
  for (const [from, to] of moved.reverse()) {
    fs.mkdirSync(path.dirname(from), { recursive: true });
    fs.renameSync(to, from);
  }
  fs.rmSync(aside, { recursive: true, force: true });
}
