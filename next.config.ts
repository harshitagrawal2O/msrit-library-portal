import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // lets parallel developers run separate `next dev` servers from one source tree (NEXT_DIST_DIR=.next-b)
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // lets pages and actions call forbidden() so a user without access gets a real 403 page (AUTH-3)
  experimental: { authInterrupts: true },
  // native / WASM database drivers must not be bundled
  serverExternalPackages: ["@electric-sql/pglite", "@node-rs/argon2", "postgres"],
  async redirects() {
    return [
      { source: "/coursepack", destination: "/course-packs", permanent: true },
      // pages of the old Wix site that moved or were renamed
      { source: "/aicte-prefered-oss", destination: "/commercial-softwares-oss", permanent: true },
      { source: "/msrit-innovations", destination: "/svce-innovations", permanent: true },
      { source: "/blank", destination: "/course-packs", permanent: true },
      { source: "/blank-1", destination: "/course-packs", permanent: true },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), interest-cohort=()" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;
