import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    // Allow-listed poster hosts for next/image.
    remotePatterns: [
      // TV posters from the TVMaze API
      { protocol: "https", hostname: "static.tvmaze.com", pathname: "/uploads/images/**" },
      // Movie posters (Wikimedia-hosted theatrical posters)
      { protocol: "https", hostname: "upload.wikimedia.org", pathname: "/wikipedia/**" },
      // iTunes artwork, planned for movie search in Milestone 2
      { protocol: "https", hostname: "*.mzstatic.com", pathname: "/**" },
    ],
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
