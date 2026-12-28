import type { NextConfig } from "next";

const isProduction = process.env.NODE_ENV === "production";
const mediaOrigin = (process.env.NEXT_PUBLIC_MEDIA_ORIGIN ?? "")
  .trim()
  .replace(/\/+$/, "");

// Next hydration scripts are inline in the App Router. 'unsafe-inline' for
// scripts is a documented exception; script-src never allows third parties.
// Future hardening: nonce or 'strict-dynamic' once routes support nonces.
const scriptSources = ["'self'", "'unsafe-inline'"];
const connectSources = ["'self'"];

// Socket.IO connects directly to the API origin.
const apiOrigin = (process.env.NEXT_PUBLIC_API_URL ?? "").trim().replace(/\/+$/, "");

if (apiOrigin) {
  try {
    const url = new URL(apiOrigin);
    connectSources.push(
      url.origin,
      `${url.protocol === "https:" ? "wss:" : "ws:"}//${url.host}`,
    );
  } catch {
    // Invalid API origin is ignored at build time.
  }
}

if (!isProduction) {
  // Next dev needs eval for hot reload and a WebSocket to the dev server.
  scriptSources.push("'unsafe-eval'");
  connectSources.push("ws:", "wss:");
}

const imgSources = ["'self'", "data:", "blob:"];

if (mediaOrigin) {
  try {
    imgSources.push(new URL(mediaOrigin).origin);
  } catch {
    // Invalid media origin is ignored at build time.
  }
}

const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src ${scriptSources.join(" ")}`,
  // Tailwind and Next inject inline styles.
  "style-src 'self' 'unsafe-inline'",
  `img-src ${imgSources.join(" ")}`,
  "font-src 'self'",
  `connect-src ${connectSources.join(" ")}`,
  "worker-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  ...(isProduction ? ["upgrade-insecure-requests"] : []),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "no-referrer" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
  ...(isProduction
    ? [
        {
          key: "Strict-Transport-Security",
          value: "max-age=31536000; includeSubDomains",
        },
      ]
    : []),
];

// Pages that handle e-mail tokens must not be cached or indexed.
const tokenPages = [
  "/verificar-email",
  "/recuperar-senha",
  "/redefinir-senha",
  "/confirmar-email",
  "/confirmar-exclusao",
];

const noStorePaths = [
  ...tokenPages,
  "/api/auth/:path*",
  "/api/admin/:path*",
  "/api/agent/:path*",
  "/api/backend/:path*",
  "/conta",
  "/carrinho",
  "/checkout",
  "/pedidos",
  "/pedidos/:path*",
  "/favoritos",
  "/admin",
];

const noStoreHeaders = [
  { key: "Cache-Control", value: "no-store" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
];

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
      ...noStorePaths.map((source) => ({
        source,
        headers: noStoreHeaders,
      })),
    ];
  },
  experimental: {
    agentFeedback: true,
  },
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
};

export default nextConfig;
