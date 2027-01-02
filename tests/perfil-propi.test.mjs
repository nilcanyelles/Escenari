// El teu perfil: amb grups, sense cap, què surt a la imatge i què passa en entrar al primer grup (tot inventat).
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { actAs, freshDb, load } from "./support/app.mjs";

const { ownCard } = await load("lib/own-card.ts");
const { personCard } = await load("lib/person-card.ts");
const { getProfile } = await load("lib/current-user.ts");
const { openOwnCardAction, saveSoloProfileAction, setNavAppAction } = await load("app/p/own-actions.ts");
const { enterGroupAction, createGroupAsMusicianAction, createAgencyAction } = await load("app/(artist)/actions.ts");
const J = JSON.stringify;
let db;
const one = async (sql, args) => (await db.query(sql, args)).rows[0];
const mine = async (id, band) => { actAs(id); return ownCard(await getProfile(), band); };

beforeEach(async () => {
  if (db) await db.query("truncate workspaces, profiles, bands, band_members, person_profiles, concerts cascade"); else db = await freshDb();
  await db.query("insert into workspaces (id, name, plan) values ('ws', 'Una', 'grup'), ('ws2', 'Altra', 'grup')");
  const band = (id, ws, members, crew = []) => db.query("insert into bands (id, name, workspace_id, join_code, join_code_active, rate, members, crew) values ($1, $1, $2, $1, true, 0, $3, $4)", [id, ws, J(members), J(crew)]);
  const ana = { name: "Ana Prova", role: "Gralla", instruments: ["Gralla"], phone: "600111222" };
  await band("G1", "ws", [ana], [{ name: "Gemma Prova", role: "Mànager" }]);
  await band("G2", "ws", [{ ...ana, instruments: ["Veu"] }]);
  await band("G3", "ws2", [{ ...ana, instruments: ["Piano"] }]);
  for (const [id, name, role, ws] of [["ana", "Ana Prova", "artist", null], ["gemma", "Gemma Prova", "manager", "ws"], ["nou", "Nou Prova", "artist", null], ["sola", "Sola Prova", "manager", "ws2"]])
    await db.query("insert into profiles (clerk_user_id, email, role, name, username, workspace_id, agency_owner) values ($1, $1 || '@prova.test', $3, $2, $1, $4, $3='manager')", [id, name, role, ws]);
  await db.query("insert into band_members (band_id, clerk_user_id, member_name, joined_at) values ('G1','ana','Ana Prova','2020-01-01'),('G2','ana','Ana Prova','2021-01-01'),('G3','ana','Ana Prova','2022-01-01')");
  await db.query("insert into person_profiles (id, workspace_id, person_name, clerk_user_id, bio, hidden_bands, role_label) values ('p_ana','ws','Ana Prova','ana','Canto','[\"G2\"]',''),('p_ana2','ws2','Ana Prova','ana','A l''altra','[]',''),('p_sola','ws2','Sola Prova','sola','','[]','Booking')");
  for (const [id, b, ws] of [["a", "G1", "ws"], ["b", "G2", "ws"], ["c", "G3", "ws2"]])
    await db.query("insert into concerts (id, workspace_id, date, time, city, venue, band_id, band_name, status, kind, attendance) values ($1,$2,'2020-05-01','21:00','Vila','Sala',$3,$3,'confirmat','bolo',$4)", [id, ws, b, J({ "Ana Prova": "yes" })]);
});

test("amb grups: tots els teus, i a la imatge només el que veu algú de fora", async () => {
  const c = await mine("ana");
  assert.equal(c.token, "p_ana"); assert.equal(c.mine && c.edits, true); assert.equal(c.managerRole, undefined);
  assert.deepEqual(c.groups.map((g) => [g.id, g.hidden]).sort(), [["G1", false], ["G2", true], ["G3", false]]);
  assert.equal(c.done, 2);
  const out = await personCard("p_ana", null);
  assert.deepEqual(c.share.groups.map((g) => g.id), ["G1"]);
  assert.deepEqual([c.share.done, c.share.rehearsals, c.share.since, c.share.does], [out.done, out.rehearsals, out.since, out.does]);
  assert.equal(out.share, null); assert.equal(out.full, null);
  assert.equal((await mine("ana", "G3")).token, "p_ana2"); // el grup triat mana
});

test("el que s'obre des del menú és la teva fitxa, i sense sessió no n'hi ha cap", async () => {
  const c = await mine("gemma");
  assert.deepEqual(await openOwnCardAction(), c);
  actAs(null);
  await assert.rejects(openOwnCardAction());
});

test("qui porta una agència hi té la mateixa fitxa, amb el seu rol", async () => {
  const c = await mine("gemma");
  assert.deepEqual([c.managerRole, c.groups.map((g) => g.id), c.mine], ["Mànager", ["G1"], true]);
  const s = await mine("sola");
  assert.deepEqual([s.token, s.groups, s.managerRole, s.share], ["", [], "Booking", null]);
});

test("sense cap grup: es desa al compte i, en entrar al primer, ho té tot a la fitxa nova", async () => {
  assert.deepEqual([(await mine("nou")).groups, (await mine("nou")).edits], [[], true]);
  assert.deepEqual(await saveSoloProfileAction({ name: "Nou Camí", bio: "Hola", igHandle: "@nou.toca", phone: "600999888", instruments: ["Baix"] }), { ok: true });
  await db.query("insert into files (id, name, mime, size) values ('fl1', 'foto', 'image/jpeg', 1) on conflict do nothing");
  await db.query("update profiles set photo_file_id='fl1' where clerk_user_id='nou'");
  const c = await mine("nou");
  assert.deepEqual([c.name, c.bio, c.ig, c.phone, c.photo, c.does], ["Nou Camí", "Hola", "nou.toca", "600999888", "fl1", [{ name: "Baix", crew: false }]]);
  assert.equal((await enterGroupAction({ code: "g1" }, null)).ok, true);
  const after = await mine("nou");
  assert.ok(after.token);
  assert.deepEqual([after.name, after.bio, after.ig, after.phone, after.photo, after.groups.map((g) => g.id)], ["Nou Camí", "Hola", "nou.toca", "600999888", "fl1", ["G1"]]);
  assert.equal((await saveSoloProfileAction({ name: "X", bio: "", igHandle: "", phone: "", instruments: [] })).ok, false); // ja és en un grup
  // El que s'esborra després no torna.
  await db.query("update person_profiles set bio='' where clerk_user_id='nou'");
  assert.equal((await mine("nou")).bio, "");
});

test("també en crear el teu primer grup o una agència", async () => {
  actAs("nou");
  await saveSoloProfileAction({ name: "Nou Prova", bio: "Hola", igHandle: "nou", phone: "600999888", instruments: ["Baix"] });
  await createGroupAsMusicianAction({ name: "El meu", logo: "", color1: "", color2: "", tags: [], city: "", people: [] }, []);
  const c = await mine("nou");
  assert.deepEqual([c.bio, c.phone, c.groups.length], ["Hola", "600999888", 1]);
  assert.deepEqual(await createAgencyAction({ name: "Agència nova", role: "Booking" }), { ok: true, invites: [] });
  assert.deepEqual((({ bio, role_label }) => ({ bio, role_label }))(await one("select pp.* from person_profiles pp join profiles p on p.workspace_id=pp.workspace_id where p.clerk_user_id='nou' and pp.clerk_user_id='nou'")), { bio: "Hola", role_label: "Booking" });
});

test("mai la fitxa d'un altre compte amb el mateix nom, ni res d'algú sense sessió", async () => {
  await db.query("update person_profiles set clerk_user_id='ana', person_name='Gemma Prova' where id='p_ana'");
  const c = await mine("gemma");
  assert.deepEqual([c.token, c.bio], ["", ""]);
  actAs(null);
  assert.equal((await saveSoloProfileAction({ name: "X", bio: "", igHandle: "", phone: "", instruments: [] })).ok, false);
  assert.equal((await setNavAppAction("waze")).ok, false);
  actAs("ana");
  assert.equal((await setNavAppAction("dolent")).ok, false);
  assert.equal((await setNavAppAction("waze")).ok, true);
  assert.equal((await one("select nav_app from profiles where clerk_user_id='ana'")).nav_app, "waze");
});
