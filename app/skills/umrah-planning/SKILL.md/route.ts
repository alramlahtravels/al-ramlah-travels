import { buildUmrahPlanningSkillMarkdown } from "@/lib/seo/ai-catalog"
import { DISCOVERY_CACHE_HEADERS } from "@/lib/seo/public-api-schemas"

export async function GET(): Promise<Response> {
  return new Response(buildUmrahPlanningSkillMarkdown(), {
    status: 200,
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      ...DISCOVERY_CACHE_HEADERS,
    },
  })
}
