const isDev = process.env.NODE_ENV !== "production";
const isMobile = process.env.MOBILE_BUILD === "1";

const csp = [
  "default-src 'self'",
  // Dev needs 'unsafe-eval' and 'unsafe-inline' for HMR + React Refresh.
  isDev
    ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
    : "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  // Dev needs websockets for HMR. Production allows Supabase connections.
  isDev
    ? "connect-src 'self' ws: wss: https://*.supabase.co"
    : "connect-src 'self' https://*.supabase.co",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

/** @type {import('next').NextConfig} */
const base = {
  reactStrictMode: true,
  env: {
    NEXT_PUBLIC_BUILD: (process.env.VERCEL_GIT_COMMIT_SHA || "dev").slice(0, 7),
    NEXT_PUBLIC_OFFLINE: process.env.NEXT_PUBLIC_OFFLINE || "0",
  },
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  compiler: { removeConsole: { exclude: ["error"] } },
  ...(isMobile
    ? {
        output: "export",
        trailingSlash: true,
        images: { unoptimized: true },
      }
    : {}),
};

if (!isMobile) {
  base.headers = async () => [
    {
      source: "/(.*)",
      headers: [
        { key: "Content-Security-Policy", value: csp },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
      ],
    },
  ];
  // The canonical host moved from the Geodesia domain to methodflow.alethevis.org.
  // If either legacy host is still attached to this deployment, send it to the new host
  // with a permanent redirect so search engines consolidate signals instead of splitting them.
  base.redirects = async () =>
    ["methodflow.geodesia.online", "flowchart.geodesia.online"].map((host) => ({
      source: "/:path*",
      has: [{ type: "host", value: host }],
      destination: "https://methodflow.alethevis.org/:path*",
      permanent: true,
    }));
}

export default base;
