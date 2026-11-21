import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async rewrites() {
    const backend = process.env.EFFECT_API_URL || "http://127.0.0.1:8000";
    return [
      {
        source: "/api/v1/console/:path*",
        destination: backend + "/api/v1/console/:path*",
      },
    ];
  },
  /* config options here */
  experimental: {
    agentFeedback: true,
    // Registration requests wait for the SDK to analyze the candidate project.
    proxyTimeout: 120_000,
  },
  cacheComponents: true,
  partialPrefetching: true,
};

export default nextConfig;
