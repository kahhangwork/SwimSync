import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  eslint: { ignoreDuringBuilds: true },
  async redirects() {
    return [
      { source: "/lesson-coaches", destination: "/substitutes", permanent: true },
    ];
  },
};

export default nextConfig;
