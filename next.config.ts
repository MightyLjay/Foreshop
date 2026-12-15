import type { NextConfig } from "next";

const config: NextConfig = {
  agentRules: false,
  devIndicators: false,
  experimental: { agentUpgrade: false },
  serverExternalPackages: ["@electric-sql/pglite", "postgres"],
  turbopack: { root: import.meta.dirname },
};
export default config;
