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
const html = (today, concerts, more = {}) => renderToStaticMarkup(createElement(AppRouterContext.Provider, { value: { refresh() {}, push() {}, prefetch() {} } },
  createElement(GroupEvents, { concerts, trips: {}, me: "", today, clock: 1, ...more })));
const days = (h) => [...h.split("gr-weeks-days")[1].matchAll(/<b>(\d+)<\/b>/g)].map((m) => +m[1]);
const title = (h) => h.match(/<h3>(.*?)<\/h3>/)[1].replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'");

test("cinc setmanes des del dilluns d'aquesta, també quan canvia l'any", () => {
  const h = html("2026-12-29", []); // un dimarts
  const d = days(h);
  assert.equal(d.length, 35);
  assert.deepEqual([d[0], d[1], d[4], d[34]], [28, 29, 1, 31]);
  assert.match(h, /<h2>Propers esdeveniments<\/h2>/);
});

test("a sota de cada dia, una rodoneta per esdeveniment, sense pintar el dia", () => {
  const h = html("2026-12-29", [ev("a", "2027-01-02"), ev("b", "2027-01-02"), ev("c", "2027-01-02", "assaig"), ev("d", "2027-01-05", "assaig"), ev("e", "2027-01-05", "bolo", "cancel·lat")]);
  const dots = (d) => (h.match(new RegExp(`<a class="gr-day[^>]*dia=${d}.*?</a>|<a [^>]*dia=${d}.*?</a>`))[0].match(/<u /g) || []).length;
  assert.deepEqual([dots("2027-01-02"), dots("2027-01-05")], [3, 1]);
  assert.doesNotMatch(h, /<a [^>]*class="gr-day[^>]*style=/);
});

test("a sobre, només els bolos del mes que ve que no estan cancel·lats", () => {
  const list = [ev("a", "2027-01-02"), ev("b", "2027-01-30"), ev("c", "2027-01-05", "assaig"), ev("d", "2027-01-09", "bolo", "cancel·lat"), ev("e", "2026-12-31"), ev("f", "2027-02-01")];
  assert.equal(title(html("2026-12-29", list)), "2 bolos al proper mes");
  assert.equal(title(html("2026-12-29", list.slice(0, 1))), "1 bolo al proper mes");
  assert.equal(title(html("2026-12-29", [])), "Cap bolo al proper mes");
});

test("«per confirmar» surt si en falten, i porta al primer", () => {
  const band = { id: "g", members: [{ name: "Ana", role: "", instruments: [] }], crew: [] }, list = [ev("b", "2101-02-02"), ev("a", "2101-01-02"), { ...ev("c", "2101-01-01"), attendance: { Ana: "yes" } }];
  const h = html("2100-12-29", list, { band, member: "Ana" });
  assert.match(h, /href="\/esdeveniments\?dia=2101-01-02"[^>]*class="gr-ev-ask"|class="gr-ev-ask"[^>]*href="\/esdeveniments\?dia=2101-01-02"/);
  assert.match(h, /2 per confirmar/);
  assert.match(h, /per confirmar<\/a><\/section>$/); // damunt la vora de la bombolla, fora de la graella
  assert.match(h, /class="gr-ev asks"/);
  assert.doesNotMatch(html("2100-12-29", list, { band }), /per confirmar/);
  assert.doesNotMatch(html("2100-12-29", list.slice(2), { band, member: "Ana" }), /per confirmar/);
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
  assert.deepEqual(opens(list), ["/esdeveniments/girona-2-gener-2027-a", "/esdeveniments/assaig-girona-5-gener-2027-b", "/esdeveniments/reunio-girona-30-gener-2027-c"]);
  assert.deepEqual(opens(list.slice(0, 1)), ["/esdeveniments/girona-1-febrer-2027-e"]);
  assert.deepEqual(opens([]), []);
});

test("el recompte: una xifra per a cada mena d'esdeveniment que hi hagi", () => {
  const counts = (l) => html("2026-12-29", l).match(/class="gr-ev-counts">(.*?)<\/p>/)[1].replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  const list = [ev("a", "2027-01-02"), ev("b", "2027-01-05", "assaig"), ev("c", "2027-01-06", "reunio"), ev("d", "2027-01-07", "premsa")];
  assert.equal(counts([ev("z", "2027-01-01", "altre"), ...list]), "1 bolo 1 assaig 1 reunió 1 premsa 1 altre");
  assert.equal(counts(list.slice(0, 1)), "1 bolo");
});

test("tocar el calendari obre el Calendari; la resta de la fitxa, la Llista", () => {
  const h = html("2026-12-29", [ev("a", "2027-01-02")]).replace(/&amp;/g, "&"), links = [...h.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
  assert.equal(links[0], "/esdeveniments");
  assert.equal(links.filter((l) => l === "/esdeveniments?vista=calendari").length, 2); // la setmana del mòbil i les cinc de l'ordinador
  assert.equal(links.filter((l) => l === "/esdeveniments?vista=calendari&dia=2027-01-02").length, 2);
});

test("al mòbil, els set dies que venen, d'avui endavant, també quan no hi ha res", () => {
  const week = (l) => html("2026-12-29", l).split('class="gr-week"')[1].split('class="gr-weeks"')[0].split('class="gr-ev-row"')[0];
  for (const l of [[], [ev("a", "2027-01-02")]]) assert.deepEqual([...week(l).matchAll(/<b>(\d+)<\/b>/g)].map((m) => +m[1]), [29, 30, 31, 1, 2, 3, 4]);
  assert.match(week([]), /<small[^>]*>dt\.<\/small><b>29/);
});

const { howManyFit } = await load("lib/fit-line.ts");
const { timesAttended } = await load("lib/callup.ts");
test("la línia d'Equip: tots si hi caben; si no, un lloc per al «+X»", () => {
  assert.equal(howManyFit(5, 32 + 29 * 9, 32, 29), 5);
  assert.equal(howManyFit(10, 32 + 29 * 9, 32, 29), 10);
  assert.equal(howManyFit(11, 32 + 29 * 9, 32, 29), 9);
  assert.equal(howManyFit(4, 10, 32, 29), 0);
});

test("l'ordre d'Equip: a quants esdeveniments passats ha anat cadascú, de qualsevol mena, sense els cancel·lats", () => {
  const e = (date, attendance, x = {}) => ({ date, attendance, ...x });
  assert.deepEqual(timesAttended([e("2026-01-01", { "Ana Prova": "yes", Biel: "no" }), e("2026-02-01", { "ana prova": "yes", Biel: "yes" }, { kind: "assaig" }), e("2026-03-01", { Biel: "yes" }, { status: "cancel·lat" }), e("2027-01-01", { Biel: "yes" }), e("2026-04-01", null)], "2026-12-30"), { "ana prova": 2, biel: 1 });
});
