import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // libsql ships a native binding; heic packages use wasm/eval, so require at runtime.
  serverExternalPackages: ["@libsql/client", "libsql", "heic-convert", "heic-decode", "libheif-js"],
  webpack: (config, { dev }) => {
    if (dev) {
      // The source lives on an SMB share, where filesystem events are unreliable.
      config.watchOptions = {
        poll: 1000,
        aggregateTimeout: 300,
      };
    }
    return config;
  },
};

export default nextConfig;
