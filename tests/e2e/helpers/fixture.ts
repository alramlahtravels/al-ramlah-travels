import "./next-fetch-interceptor.mjs"
import {
  test as base,
  expect,
  type APIRequestContext,
  type BrowserContext,
  type Page,
} from "@playwright/test"

// Valid 1x1 transparent PNG
export const ONE_BY_ONE_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64"
)

const instrumentedContexts = new WeakSet<BrowserContext>()
const instrumentedPages = new WeakSet<Page>()

export function instrumentPage(page: Page): Page {
  if (instrumentedPages.has(page)) {
    return page
  }
  instrumentedPages.add(page)

  const originalGoto = page.goto.bind(page)
  page.goto = async (url, options) => {
    const response = await originalGoto(url, {
      waitUntil: "domcontentloaded",
      ...options,
    })
    if (!options?.waitUntil || options.waitUntil === "domcontentloaded") {
      await page
        .waitForFunction(
          () => {
            const candidates = document.querySelectorAll(
              "button, a, input, main, form, [id]"
            )
            for (let i = 0; i < candidates.length; i += 1) {
              const el = candidates[i]
              if (Object.keys(el).some((k) => k.startsWith("__react"))) {
                return true
              }
            }
            return candidates.length === 0
          },
          undefined,
          { timeout: 30_000 }
        )
        .catch(() => undefined)
    }
    return response
  }

  return page
}

export async function instrumentBrowserContext(
  context: BrowserContext
): Promise<BrowserContext> {
  if (instrumentedContexts.has(context)) {
    return context
  }
  instrumentedContexts.add(context)

  for (const existingPage of context.pages()) {
    instrumentPage(existingPage)
  }
  context.on("page", (newPage) => {
    instrumentPage(newPage)
  })

  // Prevent Next.js `<Link>` automatic viewport prefetch stampedes (`rootMargin: '200px'`)
  // from saturating Chromium's 6-connection HTTP/1.1 pool and single-worker SSR during E2E journeys.
  await context.addInitScript(() => {
    const NativeIntersectionObserver = window.IntersectionObserver
    if (typeof NativeIntersectionObserver !== "function") return
    const PatchedIO = function (
      this: IntersectionObserver,
      callback: IntersectionObserverCallback,
      options?: IntersectionObserverInit
    ): IntersectionObserver {
      if (options && options.rootMargin === "200px") {
        return {
          root: null,
          rootMargin: "200px",
          scrollMargin: "0px",
          thresholds: [0],
          observe() {},
          unobserve() {},
          disconnect() {},
          takeRecords() {
            return []
          },
        } as unknown as IntersectionObserver
      }
      return new NativeIntersectionObserver(callback, options)
    } as unknown as typeof IntersectionObserver
    PatchedIO.prototype = NativeIntersectionObserver.prototype
    window.IntersectionObserver = PatchedIO
  })

  await context.route(
    /^https?:\/\/(?!127\.0\.0\.1(?::|\/|$)|localhost(?::|\/|$)|\[?::1\]?(?::|\/|$))/i,
    async (route) => {
      const reqUrl = route.request().url()
      // Hermetically fulfill external browser asset/font requests in <1ms so window `load` + React hydration finish immediately
      const resourceType = route.request().resourceType()
      if (
        resourceType === "stylesheet" ||
        reqUrl.toLowerCase().includes("fonts.googleapis.com")
      ) {
        await route.fulfill({
          status: 200,
          contentType: "text/css; charset=utf-8",
          body: "",
        })
        return
      }

      if (resourceType === "document") {
        await route.fulfill({
          status: 200,
          contentType: "text/html; charset=utf-8",
          body: '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Embedded Map</title></head><body></body></html>',
        })
        return
      }

      await route.fulfill({
        status: 200,
        contentType: "image/png",
        body: ONE_BY_ONE_PNG,
      })
    }
  )

  await context.route("**/_next/image*", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "image/png",
      headers: { "cache-control": "public, max-age=31536000, immutable" },
      body: ONE_BY_ONE_PNG,
    })
  })

  return context
}

export const test = base.extend({
  context: async ({ context }, runFixture) => {
    await instrumentBrowserContext(context)
    await runFixture(context)
  },
  browser: async ({ browser }, runFixture) => {
    const origNewContext = browser.newContext.bind(browser)
    const patchedBrowser = new Proxy(browser, {
      get(target, prop, receiver) {
        if (prop === "newContext") {
          return async (...args: Parameters<typeof origNewContext>) => {
            const ctx = await origNewContext(...args)
            return instrumentBrowserContext(ctx)
          }
        }
        const value = Reflect.get(target, prop, receiver)
        return typeof value === "function" ? value.bind(target) : value
      },
    })
    await runFixture(patchedBrowser)
  },
})

export { expect, type APIRequestContext }
