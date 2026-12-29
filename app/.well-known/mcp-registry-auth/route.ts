export const dynamic = "force-dynamic"

export async function GET(): Promise<Response> {
  const record = process.env.MCP_REGISTRY_AUTH_RECORD?.trim()
  if (!record) {
    return new Response("Not Found", {
      status: 404,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      },
    })
  }
  return new Response(record, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  })
}
