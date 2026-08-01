import type { NextConfig } from "next";
import path from "node:path";

const isVercelBuild = process.env.VERCEL === "1";

const nextConfig: NextConfig = {
  ...(isVercelBuild
    ? {
        turbopack: {
          root: process.cwd(),
          resolveAlias: {
            "cloudflare:workers": "./db/vercel-bindings.ts",
          },
        },
        webpack(config) {
          config.resolve.alias["cloudflare:workers"] = path.resolve(
            process.cwd(),
            "db/vercel-bindings.ts",
          );
          return config;
        },
      }
    : {}),
};

export default nextConfig;
