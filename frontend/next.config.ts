import type { NextConfig } from "next";

// Куда проксировать /api в dev. В проде /api отдаёт nginx напрямую на backend.
const backend = process.env.BACKEND_INTERNAL_URL || "http://localhost:8000";

const nextConfig: NextConfig = {
  // standalone: компактный прод-образ (node server.js без полного node_modules)
  output: "standalone",
  // Туннели для проверки Mini App с телефона в dev (cloudflared / ngrok)
  allowedDevOrigins: ["*.trycloudflare.com", "*.ngrok-free.app", "*.ngrok.app"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${backend}/api/:path*` }];
  },
};

export default nextConfig;
