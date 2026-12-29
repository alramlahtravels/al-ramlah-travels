import { buildMcpServerCard } from "@/lib/seo/ai-catalog"
import { DISCOVERY_CACHE_HEADERS } from "@/lib/seo/public-api-schemas"

export async function GET(): Promise<Response> {
  return new Response(JSON.stringify(buildMcpServerCard(), null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/mcp-server-card+json; charset=utf-8",
      ...DISCOVERY_CACHE_HEADERS,
    },
  })
}
