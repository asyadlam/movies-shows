import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    // Allow-listed poster hosts for next/image.
    remotePatterns: [
      // TV posters from the TVMaze API
      { protocol: "https", hostname: "static.tvmaze.com", pathname: "/uploads/images/**" },
      // Demo movie posters (Wikimedia-hosted theatrical posters) until upgraded to TMDB
      { protocol: "https", hostname: "upload.wikimedia.org", pathname: "/wikipedia/**" },
      // Movie posters from TMDB (w500 size)
      { protocol: "https", hostname: "image.tmdb.org", pathname: "/t/p/**" },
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
