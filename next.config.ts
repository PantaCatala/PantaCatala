import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    return [
      {
        source: "/ranking",
        destination: "/subvencions",
        permanent: true,
      },
      {
        source: "/entity/:identifier",
        destination: "/entitat/:identifier",
        permanent: true,
      },
      {
        source: "/methodology",
        destination: "/metodologia",
        permanent: true,
      },
      {
        source: "/feedback",
        destination: "/suggeriments",
        permanent: true,
      },
      {
        source: "/whistleblower/track",
        destination: "/denuncia/seguiment",
        permanent: true,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Strict-Transport-Security",
            value: "max-age=31536000; includeSubDomains",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          // CSP is handled by Edge Middleware (src/middleware.ts) with nonce-based script-src
        ],
      },
    ];
  },
};

export default nextConfig;
