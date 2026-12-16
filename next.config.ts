import type { NextConfig } from "next";

const dev = process.env.NODE_ENV === "development";
/**
 * Only this site's own files may run, load or receive anything. Inline scripts stay allowed, because
 * pages that are built ahead of time cannot carry a fresh one-time code for each visitor.
 */
const POLICY = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self' data: blob:${dev ? " ws:" : ""}`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const config: NextConfig = {
  agentRules: false,
  poweredByHeader: false,
  devIndicators: false,
  experimental: { agentUpgrade: false },
  serverExternalPackages: ["@electric-sql/pglite", "postgres"],
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: POLICY },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    },
  ],
  turbopack: { root: import.meta.dirname },
};
export default config;
