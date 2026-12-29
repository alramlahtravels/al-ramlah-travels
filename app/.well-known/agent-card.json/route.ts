import { buildA2aAgentCard } from "@/lib/seo/ai-catalog"
import { DISCOVERY_CACHE_HEADERS } from "@/lib/seo/public-api-schemas"

export async function GET(): Promise<Response> {
  return new Response(JSON.stringify(buildA2aAgentCard(), null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/a2a-agent-card+json; charset=utf-8",
      ...DISCOVERY_CACHE_HEADERS,
    },
  })
}
