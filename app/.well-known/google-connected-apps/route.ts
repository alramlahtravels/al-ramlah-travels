export const dynamic = "force-dynamic"

export async function GET(): Promise<Response> {
  const token = process.env.GOOGLE_CONNECTED_APPS_VERIFICATION_TOKEN?.trim()
  if (!token) {
    return new Response("Not Found", {
      status: 404,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      },
    })
  }
  return new Response(JSON.stringify({ verification_tokens: [token] }), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  })
}
