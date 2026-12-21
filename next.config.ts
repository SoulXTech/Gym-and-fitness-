import os from "node:os";
import type { NextConfig } from "next";

function getLocalLanHosts(): string[] {
  const hosts = new Set<string>(["localhost", "127.0.0.1"]);
  const nets = os.networkInterfaces();
  for (const entries of Object.values(nets)) {
    for (const entry of entries || []) {
      if (entry.family === "IPv4" && !entry.internal) {
        hosts.add(entry.address);
      }
    }
  }
  const extra = (process.env.ALLOWED_DEV_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  for (const h of extra) hosts.add(h);
  return Array.from(hosts);
}

const nextConfig: NextConfig = {
  serverExternalPackages: ["pg"],
  allowedDevOrigins: getLocalLanHosts(),
};

export default nextConfig;
