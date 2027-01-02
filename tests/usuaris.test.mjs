// Cada tipus d'usuari obre totes les pantalles de l'app i tots els enllaços que hi
// troba: cap no dona error, ni porta a cap grup d'altri (tot amb gent i grups inventats).
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { createElement } from "react";
import { prerenderToNodeStream } from "react-dom/static";
import { NextRequest } from "next/server.js";
import { actAs, freshDb, load } from "./support/app.mjs";

const { default: middleware } = await load("middleware.ts"), { inside, moved } = await load("lib/paths.ts");

const APP = new URL("../src/app/", import.meta.url);

// Les pantalles de l'app, amb l'adreça de cada una.
const routes = [];
// La pantalla sencera, també el que es carrega a part; el primer error, si n'hi ha.
async function draw(page) {
  let failed;
  const { prelude } = await prerenderToNodeStream(createElement("div", null, page), { onError: (e) => { failed ??= e; } }).catch((e) => { throw failed ?? e; });
  let html = "";
  for await (const part of prelude) html += part;
  if (failed) throw failed;
  return html;
}
(function walk(dir, path, layouts) {
  const here = readdirSync(new URL(dir, APP), { withFileTypes: true });
  if (dir && existsSync(new URL(dir + "layout.tsx", APP))) layouts = [...layouts, dir + "layout.tsx"];
  for (const f of here) {
    if (f.name === "page.tsx" || f.name === "route.ts") routes.push({ path, file: dir + f.name, layouts });
    if (f.isDirectory() && !/^@|prova-tmp|^api$/.test(f.name)) walk(dir + f.name + "/", /^\(/.test(f.name) ? path : [...path, f.name], layouts);
  }
})("", [], []);
function find(url) {
  const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  const fits = routes.filter(({ path }) => (/^\[\[/.test(path.at(-1) || "") ? parts.length >= path.length - 1 : parts.length === path.length)
    && path.every((p, i) => p.startsWith("[") || p === parts[i]));
  const r = fits.sort((a, b) => a.path.filter((p) => p.startsWith("[")).length - b.path.filter((p) => p.startsWith("[")).length)[0];
  return r && { ...r, params: Object.fromEntries(r.path.flatMap((p, i) => (/^\[\w/.test(p) ? [[p.slice(1, -1), parts[i]]] : /^\[\[/.test(p) ? [[p.slice(5, -2), parts.length > i ? parts.slice(i) : undefined]] : []))) };
}

// Obre una adreça com ho faria el navegador, seguint on porti: primer passa per src/middleware.ts, que
// mou les adreces d'abans i deixa triat el grup d'un enllaç (?grup=).
async function open(address) {
  const was = globalThis.__testCookie;
  try { return await follow(address); } finally { globalThis.__testCookie = was; }
}
async function follow(address) {
  for (let hops = 0; hops < 6; hops++) {
    const url = new URL(address, "http://prova.test");
    const gate = await middleware(new NextRequest(url, { headers: { "sec-fetch-mode": "navigate" } })), to = gate?.headers.get("location");
    if (to) { assert.equal(gate.status, 307); address = to.replace("http://prova.test", ""); continue; }
    const chosen = /escenari_band=([^;]*)/.exec(gate?.headers.get("x-middleware-request-cookie") || "")?.[1];
    assert.ok(!gate?.headers.has("set-cookie"), "un enllaç no canvia el grup triat fins que es veu que és seu");
    if (chosen) globalThis.__testCookie = chosen;
    // L'adreça amb el nom, el servidor la fa sense.
    const rewritten = gate?.headers.get("x-middleware-rewrite"), real = rewritten ? new URL(rewritten) : url;
    assert.equal(real.pathname + real.search, inside(url.pathname) + url.search);
    const route = find(real);
    assert.ok(route, `${address}: no hi ha cap pantalla`);
    globalThis.__testUrl = url;
    if (/^\/(compte|sign-in|sign-up)/.test(url.pathname)) return { at: address, html: "" }; // són de Clerk
    const search = Object.fromEntries(url.searchParams), args = { params: Promise.resolve(route.params), searchParams: Promise.resolve(search) };
    try {
      if (route.file.endsWith("route.ts")) {
        const res = await (await load("app/" + route.file)).GET(Object.assign(new Request(url), { nextUrl: url }), args);
        address = res.headers.get("location"); assert.ok(address, `${url.pathname}: no porta enlloc`);
        continue;
      }
      let page = await (await load("app/" + route.file)).default(args);
      for (const l of [...route.layouts].reverse()) page = await (await load("app/" + l)).default({ children: page, modal: null, params: args.params });
      return { at: url.pathname + url.search, html: await draw(page) };
    } catch (e) {
      const to = /^redirect (.*)/.exec(e.message)?.[1];
      if (!to) { e.message = `${url.pathname}${url.search}: ${e.message}`; throw e; }
      address = to;
    }
  }
  assert.fail(`${address}: dona voltes`);
}

let db;
const NAMES = { solgrup: "Zeta Sola", tocaA: "Alfa Banda", tocaB: "Beta Orquestra", agencia: "Gamma Cobla", alie: "Secreta Aliena" };
const USERS = {
  res: { who: "Sense cap grup ni agència", role: "artist", ws: null, sees: [] },
  agencia: { who: "Amb agència, sense grup propi", role: "manager", ws: "wa", sees: [] },
  un: { who: "Amb un sol grup", role: "artist", ws: null, sees: ["solgrup"] },
  dos: { who: "Dos grups o més, un rol diferent a cadascun", role: "manager", ws: "wd", sees: ["tocaA", "tocaB", "agencia"] },
  music: { who: "Músic sense permisos", role: "artist", ws: null, sees: ["tocaB"] },
};
before(async () => {
  db = await freshDb();
  await db.query("insert into workspaces (id, name, plan) values ('wa', 'Agència Buida', 'grup'), ('wd', 'Agència Plena', 'grup'), ('wx', 'Una altra', 'grup')");
  for (const [id, u] of Object.entries(USERS)) {
    await db.query("insert into profiles (clerk_user_id, email, role, name, username, workspace_id, agency_owner, view_all_groups, assigned_band_ids) values ($1, $1 || '@prova.test', $2, $3, $1, $4, $5, true, '[]')",
      [id, u.role, "Prova " + id, u.ws, !!u.ws]);
  }
  const admin = { admin: true };
  const P = (id, role, perms) => ({ name: "Prova " + id, role, instruments: [role], ...(perms ? { perms } : {}) });
  const band = async (id, ws, members, crew = []) => {
    await db.query("insert into bands (id, name, workspace_id, join_code, join_code_active, members, crew, public_token) values ($1, $2, $3, $4, true, $5, $6, $7)", [id, NAMES[id], ws, id.toUpperCase(), JSON.stringify(members), JSON.stringify(crew), "g_" + id]);
    for (const kind of ["bolo", "assaig"]) {
      await db.query("insert into concerts (id, workspace_id, band_id, band_name, date, kind, status, venue, city, time) values ($1, $2, $3, $4, $5, $6, 'confirmat', 'Sala', 'Olot', '22:00')", [`${id}_${kind}`, ws, id, NAMES[id], kind === "bolo" ? "2099-01-01" : "2099-01-08", kind]);
    }
    await db.query("insert into concerts (id, workspace_id, band_id, band_name, date, kind, status, venue, city, time) values ($1, $2, $3, $4, '2020-01-01', 'bolo', 'confirmat', 'Sala', 'Olot', '22:00')", [`${id}_fet`, ws, id, NAMES[id]]);
    await db.query("insert into songs (id, workspace_id, band_id, title) values ($1, $2, $3, $4)", [id + "_canco", ws, id, "Cançó de " + NAMES[id]]);
    await db.query("insert into riders (id, workspace_id, band_id, name, public_token) values ($1, $2, $3, $4, $1)", [id + "_rider", ws, id, "Rider de " + NAMES[id]]);
  };
  await band("solgrup", "wx", [P("un", "Veu", admin)]);
  await band("tocaA", "wd", [P("dos", "Baix")], []);
  await band("tocaB", "wx", [P("music", "Trompeta", { songs: false, setlists: false, riders: false })], [{ name: "Prova dos", role: "So" }]);
  await band("agencia", "wd", [{ name: "Algú", role: "Veu", instruments: ["Veu"] }]);
  await band("alie", "wx", [{ name: "Ningú Conegut", role: "Veu", instruments: ["Veu"] }]);
  for (const [b, u] of [["solgrup", "un"], ["tocaA", "dos"], ["tocaB", "dos"], ["tocaB", "music"]]) await db.query("insert into band_members (band_id, clerk_user_id, member_name) values ($1, $2, $3)", [b, u, "Prova " + u]);
});
after(() => db.close());

const PUBLIC = /^\/(formulari|confirma|suplencia|contracte|aprova|pdf|persona|invitacio|uneix-te|invitacio-agencia|onboarding|escull-usuari|sign-in|sign-up|compte|\.well-known|sw\.js|ia)(\/|$)/;
for (const [id, u] of Object.entries(USERS)) {
  test(u.who, async () => {
    actAs(id);
    const others = Object.keys(NAMES).filter((b) => !u.sees.includes(b));
    // Totes les pantalles, amb un grup seu, amb un d'altri i sense; i les que anem trobant.
    const start = routes.filter((r) => !r.path.some((p) => p.startsWith("["))).map((r) => "/" + r.path.join("/")).filter((p) => !PUBLIC.test(p));
    const tabs = ["", "equip", "recursos", "cancons", "documents", "cotxes", "contactes", "config", "dades", "permisos", "valors", "diners", "perill", "no-existeix"];
    const inside = ["/documents", "/documents/riders", "/documents/vehicles", "/documents/contactes", "/documents/una-carpeta-que-no-hi-es", "/configuracio", "/configuracio/dades", "/configuracio/permisos", "/configuracio/valors", "/configuracio/diners"];
    const old = ["/artista", "/concerts", "/artista/concerts", "/agenda", "/artista/agenda", "/calendari", "/artista/calendari", "/agencia", "/agencia?tab=grups", "/agencia?tab=membres", "/agencia?tab=contactes", "/agencia?billing=ok", "/contactes", "/artista/contactes", "/artista/perfil", "/artista/biblioteca", "/artista/rutes", "/artista/estadistiques", "/els-meus-grups"];
    const todo = [...start, ...inside, ...old, ...["/grup", "/artista/grup"].flatMap((p) => tabs.map((t) => `${p}?tab=${t}`)),
      ...Object.keys(NAMES).flatMap((b) => [`/inici?grup=${b}`, `/cancons?grup=${b}`, `/grup?grup=${b}`, `/artista/grup?grup=${b}`, `/material/${b}`, `/esdeveniments/${b}_bolo`, `/esdeveniments/un-nom-${b}_bolo/ubicacions`, `/esdeveniments/${b}_bolo/balanc`, `/esdeveniments/${b}_bolo/editar`, `/canco/${b}_canco`, `/cancons/un-nom-${b}_canco`, `/rider/${b}_rider`, `/documents/riders/un-nom-${b}_rider`, `/concerts/${b}_bolo`, `/artista/concerts/${b}_bolo`, `/concerts/${b}_bolo/dia`, `/artista/concerts/${b}_fet/dia`])];
    // Les de qui porta una agència: la resta hi troba que allà no hi ha res, i cap pantalla no els hi porta.
    const agency = u.ws ? [] : ["/inici?grup=tots", "/equip?grup=tots", "/documents/contactes?grup=tots", "/configuracio/pla", "/configuracio/pla?billing=ok", "/facturacio", "/base-de-dades", "/xarxes", "/equip/suplents"];
    const seen = new Set(), bad = [], ends = new Set();
    for (const cookie of [undefined, ...u.sees, "alie"]) {
      globalThis.__testCookie = cookie; seen.clear();
      const queue = [...todo];
      while (queue.length) {
        const address = queue.shift();
        if (seen.has(address)) continue;
        seen.add(address);
        // Una adreça d'abans: la d'ara ja s'obre al seu torn, no cal fer la mateixa pantalla un cop per cada nom que ha tingut.
        const was = new URL(address, "http://prova.test"), now = moved(was.pathname, was.search);
        if (now) { queue.push(now); continue; }
        let got;
        try { got = await open(address); } catch (e) {
          if (/notFound$/.test(e.message) && (address === "/documents/riders/nou" || agency.includes(address) || others.some((b) => address.includes(b)) || (id === "music" && /_rider$/.test(address)))) continue; // el que és d'un altre, o sense permís, no hi és
          bad.push(`[${cookie}] ${e.message}`.slice(0, 300)); continue;
        }
        ends.add(got.at.split("?")[0]);
        for (const b of others) if (got.html.includes(NAMES[b])) bad.push(`[${cookie}] ${address} ensenya ${NAMES[b]}`);
        for (const [, h] of got.html.matchAll(/href="(\/[^"#]*)/g)) {
          const next = h.replace(/&amp;/g, "&");
          if (!/^\/(api|_next)\/|\.\w+$/.test(next) && !PUBLIC.test(next)) { queue.push(next); if (agency.includes(next)) bad.push(`[${cookie}] ${address} porta a ${next}, que no pot veure`); }
        }
      }
    }
    if (process.env.VEU) console.log(id, seen.size, [...ends].sort().join(" "));
    assert.deepEqual([...new Set(bad)], []);
  });
}
