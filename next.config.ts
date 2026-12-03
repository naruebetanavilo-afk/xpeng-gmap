import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // /check is a plain ES5 page so it still runs when the car browser is too
  // old for the app bundle.
  async rewrites() {
    return [{ source: "/check", destination: "/check.html" }];
  },
};

export default nextConfig;
