import { expect, test } from "@playwright/test";

// Development never installs a worker. Set this to a loopback production server
// to also exercise a full disconnect and return to the provider-backed app.
const production = process.env.WHAT_IF_PWA_URL;
if (production) {
  if (
    !/^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?\/?$/.test(
      production,
    )
  )
    throw new Error("Set WHAT_IF_PWA_URL to a local web server.");
  test.use({
    baseURL: production,
    storageState: {
      cookies: [],
      origins: [
        {
          origin: new URL(production).origin,
          localStorage: [{ name: "daykeel.start-view.v1", value: "plan" }],
        },
      ],
    },
  });
}

test("installation metadata and launcher artwork", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Daykeel — Cash flow planner");
  await expect(
    page.locator('meta[name="apple-mobile-web-app-title"]'),
  ).toHaveAttribute("content", "Daykeel");
  await expect(page.locator('meta[property="og:image:width"]')).toHaveAttribute(
    "content",
    "1200",
  );
  await expect(
    page.locator('meta[property="og:image:height"]'),
  ).toHaveAttribute("content", "630");
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    "href",
    "/manifest.webmanifest",
  );
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
    "href",
    "/icons/apple-touch-icon.png",
  );
  // Without a declared tab icon, browsers request the missing /favicon.ico.
  const tabIcon = page.locator('link[rel="icon"]');
  await expect(tabIcon).toHaveCount(1);
  await expect(tabIcon).toHaveAttribute("href", "/icon.svg");
  const svg = await request.get("/icon.svg");
  expect(svg.ok()).toBe(true);
  expect(svg.headers()["content-type"]).toContain("image/svg+xml");
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute(
    "content",
    /viewport-fit=cover/,
  );
  const response = await request.get("/manifest.webmanifest");
  expect(response.ok()).toBe(true);
  const manifest = await response.json();
  expect(manifest).toMatchObject({
    short_name: "Daykeel",
    display: "standalone",
    id: "/",
    scope: "/",
    start_url: "/",
  });
  expect(manifest.icons).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ purpose: "any", sizes: "192x192" }),
      expect.objectContaining({ purpose: "any", sizes: "512x512" }),
      expect.objectContaining({ purpose: "maskable", sizes: "512x512" }),
    ]),
  );
  for (const { src, sizes } of [
    ...manifest.icons,
    { src: "/icons/apple-touch-icon.png", sizes: "180x180" },
  ]) {
    expect(src).toMatch(/^\/icons\/[a-z0-9-]+\.png$/);
    const icon = await request.get(src);
    expect(icon.headers()["content-type"]).toContain("image/png");
    const data = await icon.body();
    expect(data.readUInt32BE(16) + "x" + data.readUInt32BE(20)).toBe(sizes);
  }
  if (!production) {
    await expect(page.locator("article.finance")).toHaveAttribute(
      "data-layout-phase",
      "ready",
    );
    expect(
      await page.evaluate(
        async () => (await navigator.serviceWorker.getRegistrations()).length,
      ),
    ).toBe(0);
  }
});

test("offline shell keeps local edits without caching the live page or API", async ({
  page,
  context,
  request,
}) => {
  test.skip(!production, "Requires WHAT_IF_PWA_URL on a production build");
  await page.goto("/");
  await page.waitForFunction(
    () => Boolean(navigator.serviceWorker.controller),
    undefined,
    { timeout: 12_000 },
  );
  const invoice = page.getByRole("slider", { name: "Invoice date" });
  await expect(invoice).toHaveAttribute("aria-valuenow", "5");
  await invoice.press("ArrowRight");
  await expect(invoice).toHaveAttribute("aria-valuenow", "6");
  const assets = await (await request.get("/offline/assets.json")).json();
  const cached = await page.evaluate(async () => {
    const paths: string[] = [];
    for (const name of await caches.keys()) {
      const store = await caches.open(name);
      for (const file of await store.keys())
        paths.push(new URL(file.url).pathname);
    }
    return paths.sort();
  });
  expect(cached).toEqual(
    [
      ...assets,
      "/offline/index.html",
      "/manifest.webmanifest",
      "/icons/icon-192.png",
      "/icons/icon-512.png",
      "/icons/apple-touch-icon.png",
      "/icons/maskable-512.png",
      "/sample-transactions.csv",
    ].sort(),
  );
  expect(cached.some((path) => path === "/" || path.startsWith("/api/"))).toBe(
    false,
  );
  await context.setOffline(true);
  try {
    const fallback = await page.reload();
    expect(fallback?.fromServiceWorker()).toBe(true);
    await expect(page.locator("html")).toHaveAttribute(
      "data-platform",
      "offline",
    );
    await expect(invoice).toHaveAttribute("aria-valuenow", "6");
    for (let i = 6; i < 19; i++) await invoice.press("ArrowRight");
    await expect(page.locator(".verdict")).toContainText("−$300");
    const offline = await page.evaluate(async () => {
      const sample = await fetch("/sample-transactions.csv");
      const api = await fetch("/api/providers").catch(() => null);
      return { sample: sample.ok, api: api?.ok ?? false };
    });
    expect(offline).toEqual({ sample: true, api: false });
    // The first scan must work even if the worker and language model have
    // never been used online in this browser.
    await page
      .locator("[data-sidebar='menu-button']")
      .filter({ hasText: "Today" })
      .first()
      .click();
    await page
      .getByRole("button", { name: "Snap & Plan", exact: true })
      .click();
    await page.getByRole("button", { name: "Try sample receipt" }).click();
    await expect(page.getByLabel("Price", { exact: true })).toHaveValue(
      "249.95",
      { timeout: 15_000 },
    );
  } finally {
    await context.setOffline(false);
  }
  await page.reload();
  await expect(page.locator("html")).not.toHaveAttribute(
    "data-platform",
    "offline",
  );
  await expect(invoice).toHaveAttribute("aria-valuenow", "19");
  await expect(page.locator(".verdict")).toContainText("−$300");
});
