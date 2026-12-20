// The live document contains provider preferences. Cache only the separately
// built, anonymous workspace and static files. No API or ledger response enters
// Cache Storage, including while the user is signed in.
const prefix = "what-if-shell-";
const build = new URL(self.location.href).searchParams.get("build");
const cacheName = prefix + "v1-" + build;
const shell = "/offline/index.html";
const files = [
  shell,
  "/sample-transactions.csv",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/maskable-512.png",
  "/icons/apple-touch-icon.png",
];
const asset =
  /^\/offline\/assets\/(?:eng\.traineddata|[a-zA-Z0-9_.-]+\.(?:js|css|woff2?|png|svg|webp))$/;
const options = { credentials: "omit", redirect: "error", cache: "no-store" };

async function prepare() {
  const manifest = await fetch("/offline/assets.json", options);
  if (!manifest.ok) throw new Error("Offline bundle unavailable");
  const contents = await manifest.arrayBuffer();
  const hash = await crypto.subtle.digest("SHA-256", contents);
  const revision = Array.from(new Uint8Array(hash), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  const assets = JSON.parse(new TextDecoder().decode(contents));
  if (
    revision !== build ||
    !Array.isArray(assets) ||
    !assets.length ||
    !assets.every((path) => typeof path === "string" && asset.test(path))
  )
    throw new Error("Invalid offline bundle");
  const cache = await caches.open(cacheName);
  // addAll commits the complete set atomically. An interrupted update leaves
  // the previously installed version in control of the workspace.
  await cache.addAll(
    [...new Set([...files, ...assets])].map(
      (path) => new Request(path, options),
    ),
  );
}

self.addEventListener("install", (event) => event.waitUntil(prepare()));

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith(prefix) && key !== cacheName)
          await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate" && url.pathname === "/") {
    event.respondWith(
      fetch(request).catch(
        async () =>
          (await caches.match(shell, { cacheName })) ?? Response.error(),
      ),
    );
    return;
  }
  if (
    !url.search &&
    (files.includes(url.pathname) || asset.test(url.pathname))
  ) {
    event.respondWith(
      caches
        .match(request, { cacheName })
        .then((saved) => saved ?? fetch(request)),
    );
  }
});
