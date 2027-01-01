// Vercel serves React. Render handles the API, Clerk relay and callbacks.
const origin = process.env.RENDER_API_ORIGIN?.trim().replace(/\/$/, "");
if (!origin || !/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(origin) ||
    new URL(origin).origin !== origin || origin === "https://" + process.env.VERCEL_URL) {
  throw new Error("Set RENDER_API_ORIGIN to the Render service's HTTPS origin without /api.");
}
if (process.env.REACT_APP_BACKEND_URL || process.env.REACT_APP_ADMIN_API_URL) {
  throw new Error("Remove the React API URL overrides so requests use the Vercel proxy.");
}

export const config = {
  framework: null,
  installCommand: "cd frontend && yarn install --frozen-lockfile",
  buildCommand: "cd frontend && NODE_ENV=production BABEL_ENV=production GENERATE_SOURCEMAP=false yarn build",
  outputDirectory: "frontend/build",
  headers: [
    { source: "/static/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
    ...["assets", "icons", "brand"].map(dir => ({
      source: "/" + dir + "/:path*",
      headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=3600" }],
    })),
    ...["/sw.js", "/manifest.webmanifest", "/index.html"].map(source => ({
      source, headers: [{ key: "Cache-Control", value: "no-cache" }],
    })),
  ],
  rewrites: [
    { source: "/api/:path*", destination: origin + "/api/:path*" },
    { source: "/([^.]*)", destination: "/index.html" },
  ],
};
