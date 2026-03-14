import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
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
};

export default nextConfig;
