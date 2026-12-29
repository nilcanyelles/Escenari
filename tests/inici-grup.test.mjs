// L'Inici del grup: el calendari petit i quants bolos hi ha el mes que ve (bolos inventats).
import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime.js";
import { load } from "./support/app.mjs";

const { default: GroupEvents } = await load("components/GroupEvents.tsx");
const { default: FullPageText } = await load("components/FullPageText.tsx");
const ev = (id, date, kind = "bolo", status = "confirmat") => ({ id, date, kind, status, time: "22:00", exactTime: "", venue: "Sala Inventada", city: "Girona", address: "", bandId: "g", bandName: "Prova", festaEntitat: "", tags: [] });
const html = (today, concerts) => renderToStaticMarkup(createElement(AppRouterContext.Provider, { value: { refresh() {}, push() {}, prefetch() {} } },
  createElement(GroupEvents, { concerts, trips: {}, me: "", today, base: "", clock: 1 })));
const days = (h) => [...h.split("gr-weeks-days")[1].matchAll(/<b>(\d+)<\/b>/g)].map((m) => +m[1]);
const title = (h) => h.match(/<h3>(.*?)<\/h3>/)[1].replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'");

test("cinc setmanes des del dilluns d'aquesta, també quan canvia l'any", () => {
  const h = html("2026-12-29", []); // un dimarts
  const d = days(h);
  assert.equal(d.length, 35);
  assert.deepEqual([d[0], d[1], d[4], d[34]], [28, 29, 1, 31]);
  assert.match(h, /<h2>Propers esdeveniments<\/h2>/);
});

test("a sobre, només els bolos del mes que ve que no estan cancel·lats", () => {
  const list = [ev("a", "2027-01-02"), ev("b", "2027-01-30"), ev("c", "2027-01-05", "assaig"), ev("d", "2027-01-09", "bolo", "cancel·lat"), ev("e", "2026-12-31"), ev("f", "2027-02-01")];
  assert.equal(title(html("2026-12-29", list)), "2 bolos al proper mes");
  assert.equal(title(html("2026-12-29", list.slice(0, 1))), "1 bolo al proper mes");
  assert.equal(title(html("2026-12-29", [])), "Cap bolo al proper mes");
});

test("el text de Detalls es veu sencer al formulari i s'obre amb un botó", () => {
  const h = renderToStaticMarkup(createElement(FullPageText, { title: "Detalls", placeholder: "Res", value: "Una\nDues", onChange() {} }));
  assert.match(h, /^<button[^>]*type="button"/);
  assert.match(h, /<span>Una\nDues<\/span>/);
});

test("el primer que ve: nom, població i data, sense el lloc ni l'hora", () => {
  const text = (c) => html("2026-12-29", [{ ...ev("a", "2027-01-02"), ...c }]).match(/gr-ev-next"[^>]*>(.*?)<div class="gr-weeks"/)[1].replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
  assert.equal(text({ festaEntitat: "Festa Major" }), "|2 gen 2027|D&#x27;aquí a 4 dies|Festa Major|Girona|");
  assert.equal(text({}), "|2 gen 2027|D&#x27;aquí a 4 dies|Girona|");
  assert.equal(text({ kind: "assaig", city: "" }), "|2 gen 2027|D&#x27;aquí a 4 dies|Assaig|");
});

test("de costat, els tres primers que venen, per ordre i sense cancel·lats ni passats; cadascun obre el seu", () => {
  const list = [ev("e", "2027-02-01"), ev("b", "2027-01-05", "assaig"), ev("x", "2027-01-03", "bolo", "cancel·lat"), ev("a", "2027-01-02"), ev("p", "2026-01-02"), ev("c", "2027-01-30", "reunio")];
  const opens = (l) => [...html("2026-12-29", l).matchAll(/<a [^>]*class="gr-ev-next"[^>]*>/g)].map((m) => m[0].match(/href="([^"]*)"/)[1]);
  assert.deepEqual(opens(list), ["/concerts/a", "/concerts/b", "/concerts/c"]);
  assert.deepEqual(opens(list.slice(0, 1)), ["/concerts/e"]);
  assert.deepEqual(opens([]), []);
});

test("al mòbil, els que venen surten plegats sota el recompte, amb una fletxeta per desplegar-los", () => {
  const h = html("2026-12-29", [ev("a", "2027-01-02"), ev("b", "2027-01-05", "assaig")]);
  assert.match(h, /gr-ev-counts.*aria-expanded="false" aria-controls="gr-ev-next" aria-label="Mostra els propers esdeveniments".*id="gr-ev-next" class="gr-ev-fold"/);
  assert.doesNotMatch(html("2026-12-29", []), /aria-expanded/);
});
