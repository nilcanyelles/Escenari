// Sense cobertura, l'app ensenya la pàgina /sense-cobertura (els esdeveniments
// que s'han obert en aquest aparell) en comptes de l'error del navegador. Amb
// cobertura no canvia res: tot continua anant a buscar-se al servidor.
//
// Cada publicació té el seu número: en canviar, el navegador es torna a baixar
// la pàgina i els seus fitxers. Per desactivar-ho del tot, publicar aquí un
// codi que només faci «self.registration.unregister()».
// En obrir l'app, dona a l'instant la pantalla d'obertura (src/lib/splash.ts), també sense cobertura.
import { splashHtml } from "@/lib/splash";
import { paths } from "@/lib/paths";

export const dynamic = "force-static";
const VERSION = process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_GIT_COMMIT_SHA || String(Date.now());

const CODE = `
const CACHE = "escenari-${VERSION}", PAGE = "${paths.offline}", SPLASH = ${JSON.stringify(splashHtml()).replace(/</g, "\\u003c")};
async function save() {
  const page = await fetch(PAGE, { credentials: "omit", cache: "no-store" });
  if (!page.ok || page.redirected) throw new Error("La pàgina no hi és");
  const html = await page.clone().text(), files = new Set();
  for (const m of html.matchAll(/static\\/(?:chunks|css|media)\\/[^"'\\\\\\s?<]+/g)) files.add("/_next/" + m[0]);
  const cache = await caches.open(CACHE);
  await Promise.all([...files].map(async (f) => { const r = await fetch(f); if (r.ok) await cache.put(f, r); }));
  await cache.put(PAGE, page);
}
async function visit(e) {
  try { return (await e.preloadResponse) || (await fetch(e.request)); }
  catch (err) { const page = await caches.match(PAGE); if (page) return page; throw err; }
}
self.addEventListener("install", (e) => { e.waitUntil(save().then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("escenari-") && k !== CACHE) await caches.delete(k);
    await self.registration.navigationPreload?.enable();
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || u.pathname.startsWith("/api/")) return;
  if (e.request.mode === "navigate" && u.pathname === "${paths.entry}" && !u.search && !e.request.referrer) {
    e.waitUntil(Promise.resolve(e.preloadResponse).catch(() => {}));
    e.respondWith(new Response(SPLASH, { headers: { "Content-Type": "text/html; charset=utf-8" } }));
  } else if (e.request.mode === "navigate") e.respondWith(visit(e));
  else if (u.pathname.startsWith("/_next/static/")) e.respondWith(fetch(e.request).catch(async (err) => { const f = await caches.match(u.pathname); if (f) return f; throw err; }));
});
`;

export function GET() {
  return new Response(CODE, { headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-cache" } });
}
