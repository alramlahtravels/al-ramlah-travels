import path from "node:path"
import { withSentryConfig } from "@sentry/nextjs/config"
import type { NextConfig } from "next"

function getHost(urlString?: string): string | undefined {
  if (!urlString) return undefined
  try {
    return new URL(urlString).host
  } catch {
    return undefined
  }
}

function getHostname(urlString?: string): string | undefined {
  if (!urlString) return undefined
  try {
    const parsed = new URL(urlString)
    if (parsed.protocol !== "https:") return undefined
    return parsed.hostname
  } catch {
    return undefined
  }
}

const DEV_TUNNEL_ORIGINS = [
  "localhost:3000",
  "localhost",
  "127.0.0.1:3000",
  "127.0.0.1",
  "*.ngrok-free.app",
  "*.ngrok-free.dev",
  "*.ngrok.app",
  "*.ngrok.io",
  "*.trycloudflare.com",
  "*.devtunnels.ms",
  "*.asse.devtunnels.ms",
]

export function buildNextConfig(
  env: NodeJS.ProcessEnv = process.env
): NextConfig {
  const isProduction = env.NODE_ENV === "production"
  const pooledDbCandidate = env.DATABASE_URL_POOLED || env.DATABASE_URL || ""
  const isAuditLocal =
    env.AUDIT_E2E_LOCAL === "1" &&
    Boolean(
      env.DATABASE_URL &&
      (env.DATABASE_URL.includes("127.0.0.1") ||
        env.DATABASE_URL.includes("localhost")) &&
      (pooledDbCandidate.includes("127.0.0.1") ||
        pooledDbCandidate.includes("localhost"))
    )
  const isStrictProduction = isProduction && !isAuditLocal
  const appUrlHost = getHost(env.NEXT_PUBLIC_APP_URL)
  const authUrlHost = getHost(env.BETTER_AUTH_URL)
  const r2PublicHostname = getHostname(env.R2_PUBLIC_URL)

  const isVercelPreview = env.VERCEL_ENV === "preview"
  const vercelProdHost = env.VERCEL_PROJECT_PRODUCTION_URL?.trim()
  const includeVercelProdHost =
    Boolean(vercelProdHost) &&
    (isVercelPreview ||
      (!vercelProdHost!.toLowerCase().endsWith(".vercel.app") &&
        vercelProdHost!.toLowerCase() !== "*.vercel.app"))

  const prodOrigins = [
    appUrlHost,
    authUrlHost,
    "alramlahtravels.com",
    "www.alramlahtravels.com",
    ...(isVercelPreview
      ? [env.VERCEL_URL?.trim(), env.VERCEL_BRANCH_URL?.trim()]
      : []),
    ...(includeVercelProdHost ? [vercelProdHost] : []),
  ].filter((origin): origin is string =>
    Boolean(
      origin &&
      origin.trim() &&
      !origin.includes("localhost") &&
      !origin.includes("127.0.0.1")
    )
  )

  const serverActionOrigins = isStrictProduction
    ? Array.from(new Set(prodOrigins))
    : Array.from(
        new Set(
          [...DEV_TUNNEL_ORIGINS, appUrlHost, authUrlHost].filter(
            (origin): origin is string => Boolean(origin && origin.trim())
          )
        )
      )

  const configuredRemotePatterns = [
    {
      protocol: "https" as const,
      hostname: "r2.alramlahtravels.com",
    },
    {
      protocol: "https" as const,
      hostname: "assets.alramlahtravels.com",
    },
    {
      protocol: "https" as const,
      hostname: "*.r2.dev",
    },
    {
      protocol: "https" as const,
      hostname: "*.r2.cloudflarestorage.com",
    },
    {
      protocol: "https" as const,
      hostname: "images.unsplash.com",
    },
    {
      protocol: "https" as const,
      hostname: "plus.unsplash.com",
    },
    {
      protocol: "https" as const,
      hostname: "*.public.blob.vercel-storage.com",
    },
    {
      protocol: "https" as const,
      hostname: "lh3.googleusercontent.com",
    },
    {
      protocol: "https" as const,
      hostname: "avatars.githubusercontent.com",
    },
    ...(r2PublicHostname
      ? [
          {
            protocol: "https" as const,
            hostname: r2PublicHostname,
          },
        ]
      : []),
  ]

  const remotePatterns = Array.from(
    new Map(
      configuredRemotePatterns.map((pattern) => [
        `${pattern.protocol}://${pattern.hostname}`,
        pattern,
      ])
    ).values()
  )

  const excludedTraceGlobs = [
    "./.env*",
    "./public/uploads/**/*",
    "./tests/**/*",
    "./scripts/**/*",
    "./docs/**/*",
    "./.trigger/**/*",
  ]

  return {
    output: "standalone",
    poweredByHeader: false,
    skipTrailingSlashRedirect: true,
    turbopack: {
      resolveAlias: {
        cn: "./lib/utils.ts",
        "@/lib/seo/company-info-loader": {
          browser: "./lib/seo/company-info-loader.browser.ts",
          default: "./lib/seo/company-info-loader.ts",
        },
      },
    },
    webpack: (config, context) => {
      config.resolve = config.resolve || {}
      config.resolve.alias = {
        ...(config.resolve.alias || {}),
        cn: path.resolve(process.cwd(), "lib/utils.ts"),
        ...(!context.isServer
          ? {
              "@/lib/seo/company-info-loader": path.resolve(
                process.cwd(),
                "lib/seo/company-info-loader.browser.ts"
              ),
            }
          : {}),
      }
      return config
    },
    serverExternalPackages: ["pino", "pg", "sharp"],
    outputFileTracingExcludes: {
      "/*": excludedTraceGlobs,
      "*": excludedTraceGlobs,
    },
    ...(isProduction
      ? {}
      : {
          allowedDevOrigins: [
            "*.ngrok-free.app",
            "*.ngrok-free.dev",
            "*.ngrok.app",
            "*.ngrok.io",
            "*.trycloudflare.com",
            "*.devtunnels.ms",
            "*.asse.devtunnels.ms",
            "localhost",
            "127.0.0.1",
          ],
        }),
    experimental: {
      authInterrupts: true,
      optimizePackageImports: [
        "lucide-react",
        "recharts",
        "@base-ui/react",
        "date-fns",
      ],
      serverActions: {
        bodySizeLimit: (env.SERVER_ACTIONS_BODY_SIZE_LIMIT?.trim() ||
          (isProduction ? "4mb" : "20mb")) as "4mb" | "20mb",
        allowedOrigins: serverActionOrigins,
      },
    },
    images: {
      remotePatterns,
      ...(isAuditLocal ? { unoptimized: true } : {}),
    },
    async headers() {
      // Mirrors HOMEPAGE_AGENT_LINK_HEADER in lib/seo/ai-catalog.ts without @/ alias imports during config load.
      return [
        {
          source: "/",
          headers: [
            {
              key: "Link",
              value:
                '</.well-known/ai-catalog.json>; rel="ai-catalog"; type="application/ai-catalog+json", </.well-known/ard.json>; rel="ard"; type="application/ai-catalog+json", </openapi.json>; rel="service-desc"; type="application/vnd.oai.openapi+json"',
            },
          ],
        },
      ]
    },
    async redirects() {
      return [
        {
          source: "/:path*",
          has: [
            {
              type: "host",
              value: "www.alramlahtravels.com",
            },
          ],
          destination: "https://alramlahtravels.com/:path*",
          permanent: true,
        },
        {
          source: "/status",
          destination: "/track",
          permanent: true,
        },
        {
          source: "/admin/social",
          destination: "/admin/campaigns?tab=social",
          permanent: true,
        },
        {
          source: "/admin/hotels",
          destination: "/admin/catalog?tab=hotels",
          permanent: true,
        },
        {
          source: "/admin/flights",
          destination: "/admin/catalog?tab=flights",
          permanent: true,
        },
        {
          source: "/admin/groups",
          destination: "/admin/studio?tab=packages",
          permanent: true,
        },
        {
          source: "/admin/visa",
          destination: "/admin/catalog?tab=visa",
          permanent: true,
        },
        {
          source: "/admin/transport",
          destination: "/admin/catalog?tab=transport",
          permanent: true,
        },
        {
          source: "/admin/ziyarat",
          destination: "/admin/catalog?tab=ziyarat",
          permanent: true,
        },
        {
          source: "/admin/content",
          destination: "/admin/catalog?tab=content",
          permanent: true,
        },
        {
          source: "/admin/messages",
          destination: "/admin/desk?tab=inquiries",
          permanent: true,
        },
        {
          source: "/admin/users",
          destination: "/admin/settings?tab=staff",
          permanent: true,
        },
        {
          source: "/admin/post-lookup",
          destination: "/admin/studio",
          permanent: true,
        },
        {
          source: "/admin/supplier-flyers",
          destination: "/admin/studio",
          permanent: true,
        },
        {
          source: "/admin/distribution",
          destination: "/admin/campaigns",
          permanent: true,
        },
        {
          source: "/admin/outreach",
          destination: "/admin/campaigns",
          permanent: true,
        },
      ]
    },
    async rewrites() {
      const posthogRegion =
        env.NEXT_PUBLIC_POSTHOG_REGION?.trim().toLowerCase() === "eu"
          ? "eu"
          : "us"
      return [
        {
          source: "/:key([A-Za-z0-9-]{16,128}).txt",
          destination: "/api/indexnow-key?key=:key",
        },
        {
          source: "/ingest/static/:path*",
          destination: `https://${posthogRegion}-assets.i.posthog.com/static/:path*`,
        },
        {
          source: "/ingest/:path*",
          destination: `https://${posthogRegion}.i.posthog.com/:path*`,
        },
      ]
    },
  }
}

const nextConfig: NextConfig = buildNextConfig()

export default process.env.SENTRY_AUTH_TOKEN?.trim()
  ? withSentryConfig(nextConfig, {
      org: process.env.SENTRY_ORG?.trim(),
      project: process.env.SENTRY_PROJECT?.trim(),
      authToken: process.env.SENTRY_AUTH_TOKEN?.trim(),
      silent: !process.env.CI,
    })
  : nextConfig
