import type { NextConfig } from "next";

const config: NextConfig = {
  output: "export",
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default config;
