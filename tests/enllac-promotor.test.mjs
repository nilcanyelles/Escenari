// L'enllaç del formulari del promotor: el destinatari segueix el contacte del
// bolo mentre ningú no el canviï a mà, i «Crear enllaç» en fa un com el de
// sempre. Accions reales contra una base de dades en memòria amb dades inventades.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { actAs, freshDb, load } from "./support/app.mjs";

const { followsContact, recipientOf } = await import("../src/lib/share-recipient.ts");
let db, share, concerts;
const noNet = globalThis.fetch;
before(async () => { db = await freshDb(); share = await load("app/(app)/concerts/share-actions.ts"); concerts = await load("app/(app)/concerts/actions.ts"); });
after(() => db.close());

const ANA = { name: "Ana Inventada", email: "ana@exemple.test", phone: "", company: "" };
const PAU = { name: "Pau Inventat", email: "pau@exemple.test", phone: "", company: "" };
const NONE = { name: "", email: "", phone: "", company: "" };
async function reset(contact = ANA, { plan = "agencia", perms = null } = {}) {
  await db.query("truncate workspaces, bands, concerts, share_links, contacts, profiles, band_members cascade");
  await db.query("insert into workspaces (id, name, plan) values ('ws', 'Agència de prova', $1)", [plan]);
  await db.query("insert into bands (id, name, workspace_id, join_code, members) values ('g', 'Grup de prova', 'ws', 'codi', $1)", [JSON.stringify([{ name: "Membre Prova", role: "", ...(perms ? { perms } : {}) }])]);
  await db.query("insert into profiles (clerk_user_id, role, name, workspace_id) values ('jo', 'manager', 'Gestor Prova', 'ws'), ('altre', 'artist', 'Membre Prova', null)");
  await db.query("insert into band_members (band_id, clerk_user_id, member_name) values ('g', 'altre', 'Membre Prova')");
  await db.query("insert into concerts (id, date, time, workspace_id, band_id, band_name, venue, city, amount, status, kind, contact) values ('b', '2031-05-10', '22:00', 'ws', 'g', 'Grup de prova', 'Sala Inventada', 'Girona', 100, 'confirmat', 'bolo', $1)", [JSON.stringify(contact)]);
  actAs("jo");
}
const link = (id, r = {}, more = {}) => db.query("insert into share_links (id, workspace_id, concert_id, scope, sections, is_default, recipient_name, recipient_email, revoked, expires_at) values ($1,'ws','b','both','[\"info\"]',$2,$3,$4,$5, now() + interval '9 day')", [id, !!more.def, r.name || "", r.email || "", !!more.revoked]);
const saveContact = (contact) => concerts.saveConcertAction({ id: "b", bandId: "g", bandName: "Grup de prova", date: "2031-05-10", time: "22:00", venue: "Sala Inventada", city: "Girona", amount: 100, status: "confirmat", skipDefaults: true, contact });
const who = async () => Object.fromEntries((await db.query("select id, recipient_name n, recipient_email e from share_links order by id")).rows.map((r) => [r.id, [r.n, r.e]]));

test("segueix el contacte si no diu res que no sigui seu", () => {
  assert.equal(followsContact({ name: "", email: "" }, ANA), true);
  assert.equal(followsContact({ name: ANA.name, email: "" }, ANA), true);
  assert.equal(followsContact({ name: ANA.name + " ", email: "ANA@exemple.test" }, ANA), true);
  assert.equal(followsContact(PAU, ANA), false);
  assert.equal(followsContact({ name: "", email: PAU.email }, NONE), false);
  assert.equal(followsContact(null, null), true);
  assert.deepEqual(recipientOf({ recipientName: "", recipientEmail: "" }, ANA), { name: ANA.name, email: ANA.email, follows: true });
  assert.deepEqual(recipientOf({ recipientName: PAU.name, recipientEmail: "" }, ANA), { name: PAU.name, email: "", follows: false });
});

test("en desar un contacte nou, els enllaços que el seguien canvien i els posats a mà no", async () => {
  await reset(ANA);
  await link("a-segueix", ANA); await link("b-buit"); await link("c-ma", { name: "Ajuntament", email: "cultura@exemple.test" }); await link("d-eliminat", ANA, { revoked: true });
  await saveContact(PAU);
  assert.deepEqual(await who(), { "a-segueix": [PAU.name, PAU.email], "b-buit": [PAU.name, PAU.email], "c-ma": ["Ajuntament", "cultura@exemple.test"], "d-eliminat": [ANA.name, ANA.email] });
});

test("canviat a mà no es torna a moure; deixant-lo buit torna a seguir el contacte", async () => {
  await reset(ANA); await link("a", ANA);
  await share.updateShareLinkRecipientAction("a", "Una altra", "altra@exemple.test");
  await saveContact(PAU);
  assert.deepEqual(await who(), { a: ["Una altra", "altra@exemple.test"] });
  await share.updateShareLinkRecipientAction("a", "", "");
  await saveContact(ANA);
  assert.deepEqual(await who(), { a: [ANA.name, ANA.email] });
});

test("desar sense dir res del contacte no toca cap enllaç", async () => {
  await reset(ANA); await link("a", ANA);
  await saveContact(undefined);
  assert.deepEqual(await who(), { a: [ANA.name, ANA.email] });
});

test("el correu va al contacte d'ara, i només si és l'adreça que s'ha confirmat", async () => {
  await reset(PAU); await link("a"); // un enllaç d'abans, sense destinatari
  const sent = [];
  process.env.RESEND_API_KEY = "clau-de-prova";
  globalThis.fetch = async (url, init) => { sent.push(JSON.parse(init.body)); return new Response("{}", { status: 200 }); };
  try {
    const no = await share.sendShareLinkEmailAction("a", ANA.email);
    assert.equal(no.ok, false); assert.match(no.error, /ara és pau@exemple\.test/); assert.equal(sent.length, 0);
    assert.deepEqual(await share.sendShareLinkEmailAction("a", "PAU@exemple.test"), { ok: true });
    assert.deepEqual(sent.map((m) => m.to), [[PAU.email]]);
    assert.match(sent[0].html, /Hola Pau Inventat,/);
    assert.ok((await db.query("select email_sent_at from share_links where id='a'")).rows[0].email_sent_at);
    await reset(NONE); await link("a");
    assert.match((await share.sendShareLinkEmailAction("a", "")).error, /no té cap correu/);
    assert.equal(sent.length, 1);
  } finally { globalThis.fetch = noNet; delete process.env.RESEND_API_KEY; }
});

test("«Crear enllaç» en fa un de tot el formulari, amb el contacte i un codi fins al bolo", async () => {
  await reset(ANA); await link("vell", ANA, { def: true, revoked: true });
  assert.deepEqual(await share.createDefaultShareLinkAction("b"), {});
  assert.deepEqual(await share.createDefaultShareLinkAction("b"), {}); // dos clics: només un
  const { rows } = await db.query("select *, (expires_at - code_expires_at) = interval '7 days' as setmana from share_links where not revoked");
  assert.equal(rows.length, 1);
  const [l] = rows;
  assert.deepEqual([l.scope, l.sections.length, l.is_default, l.recipient_name, l.recipient_email, l.setmana], ["both", 6, true, ANA.name, ANA.email, true]);
  assert.match(l.access_code, /^[A-Z2-9]{6}$/);
  const days = Math.ceil((new Date("2031-05-10T23:59:59") - Date.now()) / 86400000);
  assert.ok(Math.abs((new Date(l.code_expires_at) - Date.now()) / 86400000 - days) < 0.1);
});

test("«Crear enllaç» respecta el límit del pla gratuït i els permisos", async () => {
  await reset(ANA, { plan: "free" });
  const cap = (await (await load("lib/billing.ts")).activeLinksForConcert("ws", "b")).cap;
  assert.ok(cap > 0);
  await db.query("insert into concerts (id, date, time, workspace_id, band_id, band_name, status, kind) values ('b2', '2031-05-11', '22:00', 'ws', 'g', 'Grup de prova', 'confirmat', 'bolo')");
  for (let i = 0; i < cap; i++) await db.query("insert into share_links (id, workspace_id, concert_id, scope, sections, expires_at) values ($1,'ws','b2','both','[]', now() + interval '9 day')", ["x" + i]);
  assert.match((await share.createDefaultShareLinkAction("b")).error, /límit/);
  assert.equal((await db.query("select 1 from share_links where concert_id='b'")).rows.length, 0);
  await reset(ANA);
  actAs("altre");
  await assert.rejects(share.createDefaultShareLinkAction("b"), /permís/);
  await reset(ANA, { perms: { events: true } });
  actAs("altre");
  assert.deepEqual(await share.createDefaultShareLinkAction("b"), {});
  const id = (await db.query("select id from share_links")).rows[0].id;
  await assert.rejects(share.updateShareLinkRecipientAction(id, "x", "x@exemple.test"), /permís/);
  await assert.rejects(share.sendShareLinkEmailAction(id, ANA.email), /permís/);
  await assert.rejects(share.revokeShareLinkAction(id), /permís/);
});
