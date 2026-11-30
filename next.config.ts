import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // These packages ship Node-only code and are loaded at runtime instead of being bundled.
  serverExternalPackages: ["@react-pdf/renderer", "mammoth", "exceljs", "nodemailer"],
  experimental: {
    serverActions: { bodySizeLimit: "5mb" },
  },
};

export default nextConfig;
