import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Next 16 blocks dev assets requested from a non-localhost origin. This app is
  // meant to be opened on a phone over the local network, so the private ranges
  // are allowed here. Dev-only setting — it has no effect on a production build.
  allowedDevOrigins: ["192.168.1.4", "192.168.1.*", "10.0.0.*", "172.16.*"],
};

export default nextConfig;
