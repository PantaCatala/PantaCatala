import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    root: process.cwd().includes(".worktrees")
      ? require("path").resolve(process.cwd(), "../../..")
      : process.cwd(),
  },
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
      // Politica hub: merge /carrecs + /politics → /politica
      {
        source: "/carrecs",
        destination: "/politica?vista=carrecs",
        permanent: true,
      },
      {
        source: "/politics",
        destination: "/politica",
        permanent: true,
      },
      {
        source: "/politics/partit/:slug",
        destination: "/politica/partit/:slug",
        permanent: true,
      },
      {
        source: "/politics/representant/:id",
        destination: "/politica/representant/:id",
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
        ],
      },
      // Auth routes: relaxed CSP for Telegram Login Widget
      // Must come BEFORE the catch-all block below
      {
        source: "/auth/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          {
            key: "Content-Security-Policy",
            value:
              "default-src 'self'; " +
              "script-src 'self' 'unsafe-inline' https://telegram.org https://va.vercel-scripts.com; " +
              "frame-src https://oauth.telegram.org; " +
              "connect-src 'self' https://va.vercel-scripts.com; " +
              "img-src 'self' data: https://t.me https://*.telegram.org; " +
              "style-src 'self' 'unsafe-inline'; " +
              "base-uri 'self'; form-action 'self'",
          },
        ],
      },
      {
        source: "/((?!api/|auth/).*)",
        headers: [
          {
            key: "Content-Security-Policy",
            value:
              "default-src 'self'; script-src 'self' 'unsafe-inline' https://va.vercel-scripts.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' https://va.vercel-scripts.com https://*.supabase.co https://*.supabase.in; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
