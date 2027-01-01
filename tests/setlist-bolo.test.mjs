// La setlist d'un esdeveniment: triar-la, treure-la i qui ho pot fer, i què surt a
// Informació quan els apartats són buits (tot amb gent i bolos inventats).
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { actAs, freshDb, load } from "./support/app.mjs";

const material = await load("app/(app)/grup/material-actions.ts");
const { default: EventInfo } = await load("components/event/EventInfo.tsx");
const { FORM_PARTS } = await load("lib/event-preview.ts");

const P = (name, perms) => ({ name, role: "", instruments: ["Veu"], ...(perms ? { perms } : {}) });
let db;
before(async () => {
  db = await freshDb();
  await db.query("insert into workspaces (id, name, plan) values ('ws', 'Agència de prova', 'grup')");
  await db.query("insert into bands (id, name, workspace_id, join_code, members, crew) values ('g', 'Grup de prova', 'ws', 'a', $1, '[]'), ('g2', 'Un altre grup', 'ws', 'b', '[]', '[]')",
    [JSON.stringify([P("Prova sí", { setlists: true, events: false }), P("Prova no", { setlists: false })])]);
  for (const [id, name] of [["si", "Prova sí"], ["no", "Prova no"]]) {
    await db.query("insert into profiles (clerk_user_id, role, name, username) values ($1, 'artist', $2, $1)", [id, name]);
    await db.query("insert into band_members (band_id, clerk_user_id, member_name) values ('g', $1, $2)", [id, name]);
  }
  await db.query("insert into setlists (id, workspace_id, band_id, name, songs, public_token) values ('a', 'ws', 'g', 'Curta', '[]', 'ta'), ('b', 'ws', 'g', 'Llarga', '[]', 'tb'), ('altre', 'ws', 'g2', 'D''un altre grup', '[]', 'tc')");
  await db.query("insert into songs (id, workspace_id, band_id, title) values ('s', 'ws', 'g', 'Cançó de prova')");
  await db.query("insert into concerts (id, workspace_id, band_id, band_name, date, setlist_id) values ('c', 'ws', 'g', 'Grup de prova', '2030-01-01', 'a')");
});
after(() => db.close());
const now = async () => (await db.query("select setlist_id from concerts where id='c'")).rows[0].setlist_id;

test("canviar, treure i tornar a posar la setlist no en toca cap", async () => {
  const lists = async () => JSON.stringify((await db.query("select * from setlists order by id")).rows), was = await lists();
  actAs("si");
  for (const id of ["b", null, "a"]) { await material.setConcertMaterialAction("c", "setlist", id); assert.equal(await now(), id); }
  assert.equal(await lists(), was);
});

test("no s'hi pot posar la d'un altre grup, ni ho pot fer qui no en porta les setlists", async () => {
  actAs("si");
  await assert.rejects(material.setConcertMaterialAction("c", "setlist", "altre"), /grup/);
  assert.deepEqual((await material.getSetlistSongsAction("g")).map((s) => s.title), ["Cançó de prova"]);
  await assert.rejects(material.getSetlistSongsAction("g2"));
  actAs("no");
  await assert.rejects(material.setConcertMaterialAction("c", "setlist", "b"));
  await assert.rejects(material.getSetlistSongsAction("g"));
  assert.equal(await now(), "a");
});

const ALL = { form: true, admin: true, events: true, finances: true, setlists: true, riders: true, members: true, contacts: true }, NONE = Object.fromEntries(Object.keys(ALL).map((k) => [k, false]));
const draw = (can, concert = {}, more = {}) => renderToStaticMarkup(createElement(EventInfo, { ctx: {
  data: {
    concert: { id: "c", bandId: "g", kind: "bolo", date: "2030-01-01", ...concert }, band: { id: "g", name: "Grup de prova", members: [], crew: [] }, navApp: "google", today: "2029-12-01", can,
    riders: [], riderAnswer: "", setlist: null, setlists: [], shareLink: null, formations: [], ...more,
  },
  places: [], moments: [], live: null, now: null, attendance: {}, saved: false, fail() {}, done() {}, hint() {}, editors: new Map(), holdDraft() {}, after() {}, landing: "", edit: (at) => ({ href: "#" + at }),
} }));
const SET = { id: "a", name: "Curta", songs: ["Una", "Dues"], token: "ta" };
// Files per defecte que ningú no ha emplenat.
const DEFAULTS = { schedule: [], lloc: [], contacts: [{ role: "Organització", name: "", phone: "" }], tecnic: [], llocNotes: "", hospitalitat: [{ label: "Catering", value: "" }, { label: "Camerinos", value: "" }, { label: "Allotjament", value: "" }] };

test("un bolo buit: tot són bombolles per a qui el pot editar, i res per a qui no", () => {
  for (const routeSheet of [null, DEFAULTS]) {
    const html = draw(ALL, { routeSheet, canAnnounce: "", ticketType: "" });
    for (const what of ["Afegeix hospitalitat", "Afegeix detalls", "Afegeix la setlist"]) assert.match(html, new RegExp(what));
    assert.doesNotMatch(html, /es-box|gs-card/);
    const plain = draw(NONE, { routeSheet });
    assert.doesNotMatch(plain, /Afegeix|es-fill/);
  }
});

test("amb una sola dada, o un «No» expressat, l'apartat ja surt", () => {
  const care = (rows) => ({ routeSheet: { ...DEFAULTS, hospitalitat: rows } });
  assert.match(draw(NONE, care([{ label: "Catering", value: "Aigua", included: true }])), /Hospitalitat<[^]*Aigua/);
  assert.match(draw(NONE, care([{ label: "Camerinos", value: "", included: false }])), /Hospitalitat<[^]*Camerinos/);
  assert.match(draw(NONE, { canAnnounce: "no" }), /No es pot anunciar/);
  assert.match(draw(NONE, { ticketType: "gratuit" }), /Entrada gratuïta/);
});

test("la setlist: el nom, quantes cançons i els dos botons; només la tria qui en porta les setlists", () => {
  const see = draw(NONE, {}, { setlist: SET }), choose = draw({ ...NONE, setlists: true }, {}, { setlist: SET, setlists: [{ id: "a", name: "Curta" }] });
  for (const html of [see, choose]) {
    assert.match(html, /Curta[^]*2 cançons/);
    assert.match(html, /Obre el PDF de Curta[^]*aria-label="Mode escenari/);
    assert.doesNotMatch(html, /Una|Dues|i \d+ més|>Mode escenari/);
  }
  // Sense fletxa: tocar-la mostra les cançons i, amb dos tocs, qui pot la canvia.
  for (const html of [see, choose]) { assert.match(html, /mostra les cançons/); assert.doesNotMatch(html, /cd-dropdown-trigger/); }
  assert.doesNotMatch(see, /cd-dropdown|data-edit|canvi(a|ar) de setlist/i);
  assert.match(choose, /data-edit="setlist"[^]*data-through=""[^]*Canvia de setlist/);
  // En un assaig, també; en una reunió, no se n'ofereix cap.
  assert.match(draw(ALL, { kind: "assaig" }), /Afegeix què s/);
  assert.doesNotMatch(draw(ALL, { kind: "reunio" }), /setlist|s&#x27;assaja/i);
});

test("cada bombolla porta a una part que existeix al formulari", () => {
  const html = draw(ALL, {});
  for (const [, at] of html.matchAll(/href="#([^"]+)"/g)) assert.ok(FORM_PARTS[at], at);
});

test("els apartats buits van tots junts al final, i en omplir-se tornen al seu ordre", () => {
  const order = (html) => [...html.matchAll(/<h2>.*?<\/svg>([^<]+)|class="es-fill[^>]*>.*?<\/svg>([^<]+)|aria-label="(Setlist)"/g)].map((m) => m[1] || m[2] && "+" + m[2] || m[3]);
  const sheet = (more) => ({ routeSheet: { ...DEFAULTS, ...more } }), contacts = [{ role: "So", name: "Persona inventada", phone: "" }];
  const some = order(draw(ALL, { ...sheet({ llocNotes: "Nota" }), canAnnounce: "no" }, { setlist: SET }));
  assert.deepEqual(some, ["Setlist", "Detalls", "+Afegeix els horaris", "+Afegeix contactes", "+Afegeix hospitalitat", "+Tria el rider", "+Afegeix els detalls tècnics"]);
  const more = order(draw(ALL, { ...sheet({ llocNotes: "Nota", contacts }), canAnnounce: "no" }, { setlist: SET }));
  assert.deepEqual(more.slice(0, 3), ["Contactes", "Setlist", "Detalls"]);
});

test("a Detalls, primer si es pot anunciar i l'entrada, i després el text", () => {
  const both = draw(ALL, { canAnnounce: "no", ticketType: "gratuit", routeSheet: { ...DEFAULTS, llocNotes: "Nota inventada" } });
  assert.match(both, /Detalls<[^]*No es pot anunciar[^]*Entrada gratuïta[^]*Nota inventada/);
  // Tocant dos cops l'anunci s'obre el formulari; el text, s'escriu allà mateix.
  assert.match(both, /data-edit="info\/anunci"[^]*data-edit="detalls"/);
  assert.doesNotMatch(draw(NONE, { canAnnounce: "no", routeSheet: { ...DEFAULTS, llocNotes: "Nota inventada" } }), /data-edit|es-key/);
  assert.doesNotMatch(both, /Afegeix detalls|Afegir detalls|Afegir anunci|es-tile/);
  const one = draw(ALL, { ticketType: "gratuit" });
  assert.match(one, /Detalls<[^]*Entrada gratuïta[^]*Afegir detalls/);
  assert.doesNotMatch(one, /Afegeix detalls/);
  const text = draw(ALL, { canAnnounce: "", ticketType: "", routeSheet: { ...DEFAULTS, llocNotes: "Nota inventada" } });
  assert.match(text, /Detalls<[^]*Nota inventada[^]*href="#info\/anunci"[^]*Afegir anunci i entrada/);
  assert.doesNotMatch(draw(NONE, { ticketType: "gratuit" }), /Afegi[rx]/);
});
