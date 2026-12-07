import type { NextConfig } from "next";

const config: NextConfig = {
  devIndicators: false,
  serverExternalPackages: ["better-sqlite3"],   // a native module, so it can't be bundled
};

export default config;
