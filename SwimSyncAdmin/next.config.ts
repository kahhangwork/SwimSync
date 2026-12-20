import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_BUILD_ID: process.env.VERCEL_GIT_COMMIT_SHA ?? "" },
  eslint: { ignoreDuringBuilds: true },
  async redirects() {
    return [
      { source: "/lesson-coaches", destination: "/substitutes", permanent: true },
    ];
  },
};

export default nextConfig;
