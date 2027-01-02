import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  outputFileTracingIncludes: {
    // The database adapter resolves this public CA file from DATABASE_URL at
    // runtime, so static tracing cannot discover it. Ship it with every server
    // route (including login) without disabling database TLS verification.
    "/*": ["./prisma/supabase-ca.crt"],
    "/api/invoices/pdf": ["./public/fonts/*","./public/invoice-header.png"],
    "/api/invoice-receipts/download/*": ["./public/fonts/*","./public/invoice-header.png"],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
