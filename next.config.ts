import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep ordinary deployments unchanged; the Windows release script opts in.
  ...(process.env.PORTABLE_BUILD === "1" ? { output: "standalone" as const } : {}),
  outputFileTracingIncludes: {
    "/api/parse-*": ["./scripts/document-worker.cjs", "./chi_sim.traineddata", "./node_modules/tesseract.js/**/*", "./node_modules/tesseract.js-core/**/*", "./node_modules/pdf-parse/**/*", "./node_modules/node-ensure/**/*", "./node_modules/debug/**/*", "./node_modules/mammoth/**/*"],
  },
  webpack: (config) => {
    config.resolve.alias.canvas = false;
    return config;
  },
};

export default nextConfig;
