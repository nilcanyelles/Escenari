// Crear un grup o una agència, i els enllaços d'invitació, que connecten sols (tot inventat).
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { actAs, freshDb, load } from "./support/app.mjs";

const { joinByLink, joinState, joinGroupAt } = await load("lib/join-band.ts");
const { agencyState } = await load("lib/join-agency.ts");
const { getAgencyInvitations } = await load("lib/agency.ts");
const { getProfile } = await load("lib/current-user.ts");
const { enterGroupAction, respondInvitationAction, createGroupAsMusicianAction, createAgencyAction, inviteAgencyTeamAction } = await load("app/(artist)/actions.ts");
const { createGroupAction } = await load("app/(app)/agencia/actions.ts");
const { enterAgencyAction } = await load("app/j/actions.ts");
const { completeAgencyOnboardingAction } = await load("app/onboarding/actions.ts");
const { groupInitials } = await load("lib/nav.tsx");
const J = JSON.stringify;
let db;
const one = async (sql, args) => (await db.query(sql, args)).rows[0];
const all = async (sql, args) => (await db.query(sql, args)).rows;
const me = async (id) => { actAs(id); return getProfile(); };
const profile = (id, name, extra = {}) => db.query("insert into profiles (clerk_user_id, email, role, name, username, instruments, workspace_id, agency_owner, can_create_groups, view_all_groups) values ($1, $1 || '@prova.test', $2, $3, $1, $4, $5, $6, $7, true)",
  [id, extra.ws ? "manager" : "artist", name, J(extra.does || []), extra.ws || null, !!extra.owner, extra.create !== false]);
const band = async (id) => one("select members, crew from bands where id=$1", [id]);
const links = (id) => all("select clerk_user_id as who, member_name as name from band_members where band_id=$1 order by joined_at, who", [id]);
const invite = (id, name, extra = {}) => db.query("insert into invitations (id, band_id, email, name, token, as_crew, role_label, status) values ($1, 'G', $2, $3, $1, $4, $5, $6)", [id, extra.email || "", name, !!extra.crew, extra.role || "", extra.status || "pendent"]);

beforeEach(async () => {
  globalThis.__testClerk = null;
  if (db) await db.query("truncate workspaces, profiles, bands, band_members, person_profiles, invitations, agency_invitations cascade"); else db = await freshDb();
  await db.query("insert into workspaces (id, name, plan, plan_status) values ('ws', 'Nit Produccions', 'agencia_m', 'active'), ('ws2', 'Altra Agència', 'agencia_m', 'active')");
  const does = (name, ...instruments) => ({ name, role: instruments.join(", "), instruments });
  await db.query("insert into bands (id, name, workspace_id, join_code, join_code_active, rate, members, crew) values ('G', 'Els Trons', 'ws', 'TRONS1', true, 0, $1, $2)",
    [J([does("Aina Roca", "Veu"), does("Pol Vidal", "Guitarra"), { ...does("Marta Puig", "Baix"), email: "marta@correu.test" }]), J([{ name: "Jan Serra", role: "Tècnic de FOH" }, { name: "Pol Vidal", role: "Road mànager" }])]);
  await profile("aina", "  aina ROCA "); await profile("nou", "Roc Camps", { does: ["Bateria"] }); await profile("cap", "Gemma Coll", { ws: "ws", owner: true });
});

test("l'enllaç d'una persona: amb el seu nom o el seu correu hi entra de dret, i un sol cop", async () => {
  await invite("t1", "Aina Roca");
  const aina = await me("aina");
  assert.deepEqual([(await joinState({ token: "t1" }, aina)).at, (await links("G")).length], ["enter", 0]); // mirar-ho no canvia res
  const res = await enterGroupAction({ token: "t1" });
  assert.deepEqual([res.ok, res.group.id, res.me], [true, "G", { name: "Aina Roca", does: ["Veu"], crew: false, taken: true }]);
  assert.deepEqual(await links("G"), [{ who: "aina", name: "Aina Roca" }]);
  assert.deepEqual([(await one("select status from invitations where id='t1'")).status, (await one("select name from profiles where clerk_user_id='aina'")).name.trim()], ["acceptada", "aina ROCA"]);
  assert.equal((await band("G")).members.length, 3);
  assert.equal((await one("select person_name from person_profiles where clerk_user_id='aina'")).person_name, "Aina Roca");
  assert.deepEqual(await enterGroupAction({ token: "t1" }), { ok: true, group: res.group, me: null }); // ja n'és
  assert.equal((await joinState({ token: "t1" }, await me("nou"))).at, "used");
  assert.deepEqual(await enterGroupAction({ token: "t1" }, "Aina Roca"), { ok: false, error: "Aquesta invitació ja s'ha fet servir." });

  await invite("t2", "Marta Puig"); // el correu, a la fitxa del grup
  await db.query("insert into profiles (clerk_user_id, email, role, name, username) values ('mp', 'Marta@correu.test', 'artist', 'Marteta', 'mp')");
  await me("mp");
  const marta = await enterGroupAction({ token: "t2" });
  assert.deepEqual([marta.ok, marta.me.name], [true, "Marta Puig"]);
});

test("l'enllaç d'algú altre: es pregunta, i sense dir que sí no canvia res", async () => {
  await invite("t1", "Aina Roca");
  await me("nou");
  const asked = await enterGroupAction({ token: "t1" });
  assert.deepEqual([asked.ok, asked.ask.at, asked.ask.person.name], [false, "sure", "Aina Roca"]);
  assert.deepEqual([(await enterGroupAction({ token: "t1" }, null)).ask.at, (await enterGroupAction({ token: "t1" }, "Pol Vidal")).ask.at], ["sure", "sure"]); // ni triant-ne un altre
  assert.deepEqual([await links("G"), (await one("select name from profiles where clerk_user_id='nou'")).name, (await one("select status from invitations where id='t1'")).status], [[], "Roc Camps", "pendent"]);
  assert.equal((await enterGroupAction({ token: "t1" }, "Aina Roca")).ok, true);
  assert.equal((await one("select name from profiles where clerk_user_id='nou'")).name, "Aina Roca");
});

test("qui ja és del grup només l'obre, també amb l'enllaç d'un altre; i qui el porta, igual", async () => {
  await enterGroupAction({ code: "trons1" }, (await me("aina")) && undefined);
  await invite("t2", "Pol Vidal");
  await me("aina");
  assert.deepEqual([(await enterGroupAction({ token: "t2" }, "Pol Vidal")).me, (await enterGroupAction({ code: "TRONS1" }, null)).me], [null, null]);
  await me("cap");
  assert.deepEqual([(await enterGroupAction({ token: "t2" })).me, (await enterGroupAction({ code: "TRONS1" })).me], [null, null]);
  assert.deepEqual([await links("G"), (await band("G")).members.length, (await one("select status from invitations where id='t2'")).status], [[{ who: "aina", name: "Aina Roca" }], 3, "pendent"]);
});

test("l'enllaç del grup: amb el teu nom, de dret; si no, «Quin ets?», i els que ja hi són no es poden triar", async () => {
  await invite("t1", "Aina Roca");
  await me("aina");
  assert.equal((await enterGroupAction({ code: "TRONS1" })).me.name, "Aina Roca");
  assert.equal((await one("select status from invitations where id='t1'")).status, "acceptada"); // el seu enllaç ja no el pot fer servir ningú
  await me("nou");
  const { ask } = await enterGroupAction({ code: "TRONS1" });
  assert.deepEqual(ask.people.map((p) => [p.name, p.crew, p.taken, p.does.join("+")]), [["Pol Vidal", false, false, "Guitarra+Road mànager"], ["Marta Puig", false, false, "Baix"], ["Jan Serra", true, false, "Tècnic de FOH"], ["Aina Roca", false, true, "Veu"]]);
  assert.equal((await enterGroupAction({ code: "TRONS1" }, "Aina Roca")).error.startsWith("Aquest perfil ja és d'un altre compte"), true);
  assert.equal((await enterGroupAction({ code: "TRONS1" }, "Algú Inventat")).ask.at, "who");
  const jan = await enterGroupAction({ code: "TRONS1" }, "Jan Serra");
  assert.deepEqual([jan.me.name, jan.me.crew, (await band("G")).crew.length], ["Jan Serra", true, 2]);
});

test("«No hi surto»: entra amb el que toca, sense repetir cap nom", async () => {
  await me("nou");
  assert.deepEqual((await enterGroupAction({ code: "TRONS1" }, null)).me, { name: "Roc Camps", does: ["Bateria"], crew: false, taken: true });
  await profile("altre", "Roc Camps", { does: ["Veu"] }); await me("altre");
  assert.equal((await enterGroupAction({ code: "TRONS1" })).ask.at, "who"); // n'hi ha un que es diu igual, però ja té compte
  assert.equal((await enterGroupAction({ code: "TRONS1" }, null)).me.name, "Roc Camps 2");
  assert.equal((await one("select name from profiles where clerk_user_id='altre'")).name, "Roc Camps");
  await profile("tec", "Lia Font"); await me("tec");
  assert.deepEqual((await enterGroupAction({ code: "TRONS1" }, null, ["Tècnic de llums"])).me, { name: "Lia Font", does: ["Tècnic de llums"], crew: true, taken: true });
  const g = await band("G");
  assert.deepEqual([g.members.map((m) => m.name), g.crew.map((m) => m.role)], [["Aina Roca", "Pol Vidal", "Marta Puig", "Roc Camps", "Roc Camps 2"], ["Tècnic de FOH", "Road mànager", "Tècnic de llums"]]);
});

test("dues persones que es diuen igual que tu: es pregunta", async () => {
  await db.query("update bands set members = members || $1::jsonb where id='G'", [J([{ name: "Roc Camps", role: "Baix" }])]);
  await me("nou");
  assert.equal((await joinState({ code: "TRONS1" }, await me("nou"))).at, "enter");
  await db.query("insert into band_members (band_id, clerk_user_id, member_name) values ('G', 'aina', 'Roc Camps')");
  assert.equal((await joinState({ code: "TRONS1" }, await me("nou"))).at, "who");
});

test("dues persones trien el mateix perfil alhora: la segona rep un avís", async () => {
  const [a, b] = [await me("nou"), await me("aina")];
  const res = await Promise.all([joinByLink({ code: "TRONS1" }, a, "Pol Vidal"), joinByLink({ code: "TRONS1" }, { ...b, name: "Una Altra" }, "Pol Vidal")]);
  assert.deepEqual(res.map((r) => r.ok).sort(), [false, true]);
  assert.match(res.find((r) => !r.ok).error, /ja és d'un altre compte/);
  assert.equal((await links("G")).length, 1);
});

test("un enllaç que no val, desactivat o fet servir", async () => {
  const nou = await me("nou");
  assert.deepEqual([(await joinState({ token: "res" }, nou)).at, (await joinState({ token: "" }, nou)).at, (await joinState({ code: "" }, nou)).at, await joinGroupAt({ code: "RES" })], ["gone", "gone", "gone", null]);
  await db.query("update bands set join_code_active=false where id='G'");
  assert.deepEqual([(await joinState({ code: "TRONS1" }, nou)).at, (await enterGroupAction({ code: "TRONS1" }, null)).error], ["gone", "Aquest enllaç ja no val."]);
  await invite("t9", "Aina Roca", { status: "rebutjada" });
  const at = await joinGroupAt({ token: "t9" });
  assert.deepEqual([at.open, at.name, at.does, at.place.name], [false, "Aina Roca", ["Veu"], "Els Trons"]);
  actAs(null);
  await assert.rejects(enterGroupAction({ code: "TRONS1" }));
});

test("una invitació amb el correu del compte: acceptar-la obre el grup, i rebutjar-la no deixa res", async () => {
  await invite("i1", "Pol Vidal", { email: "NOU@prova.test" });
  await me("aina");
  assert.equal((await respondInvitationAction("i1", true)).ok, false); // és d'un altre correu
  await me("nou");
  assert.deepEqual(await respondInvitationAction("i1", true), { ok: true, bandId: "G" });
  assert.deepEqual(await links("G"), [{ who: "nou", name: "Pol Vidal" }]);
  await invite("i2", "Marta Puig", { email: "aina@prova.test" });
  await me("aina");
  assert.equal((await respondInvitationAction("i2", false)).ok, true);
  assert.deepEqual([(await links("G")).length, (await one("select status from invitations where id='i2'")).status], [1, "rebutjada"]);
});

const input = (name, people = [], extra = {}) => ({ name, logo: "", color1: "", color2: "", tags: [], city: "", people, ...extra });
const person = (name, kind = "musician", instruments = [], role = "") => ({ name, kind, instruments, role, email: "" });

test("crear un grup: només amb el nom, i amb logo, músics i crew; els enllaços que en surten connecten sols", async () => {
  await me("nou");
  const solo = await createGroupAsMusicianAction(input("Sol"), ["Veu"]);
  assert.deepEqual([(await band(solo.bandId)).members.map((m) => [m.name, m.instruments]), solo.invites], [[["Roc Camps", ["Veu"]]], []]);
  assert.match(solo.url, /\/uneix-te\/[A-Z0-9]+$/);
  const logo = "data:image/png;base64,AAAA";
  const res = await createGroupAsMusicianAction(input("Gran", [person("Aina Roca", "musician", ["Veu"]), person(" aina  roca "), person("roc camps"), person("Jan Serra", "crew", [], "Backliner"), person("  ")], { logo, logoAspect: "2:1", color1: "#111111", color2: "#222222" }), ["Bateria"]);
  const g = await one("select * from bands where id=$1", [res.bandId]);
  assert.deepEqual([g.members.map((m) => m.name), g.crew.map((m) => [m.name, m.role]), g.logo, g.logo_aspect, g.color1], [["Roc Camps", "Aina Roca"], [["Jan Serra", "Backliner"]], logo, "2:1", "#111111"]);
  assert.deepEqual(res.invites.map((i) => [i.name, i.asCrew]), [["Aina Roca", false], ["Jan Serra", true]]);
  await me("aina");
  assert.equal((await enterGroupAction({ token: res.invites[0].url.split("/").pop() })).me.name, "Aina Roca");
  assert.equal((await enterGroupAction({ code: solo.url.split("/").pop() }, null)).me.name.trim(), "aina ROCA");
});

test("qui toca i també és de la crew: a les dues llistes i amb un sol enllaç; qui el crea, també", async () => {
  await me("nou");
  const res = await createGroupAsMusicianAction(input("Dobles", [person("Aina Roca", "musician", ["Veu"], "Booking, Mànager"), person("Jan Serra", "crew", [], "Backliner")]), ["Bateria"], ["Tècnic de FOH"]);
  const g = await band(res.bandId);
  assert.deepEqual([g.members.map((m) => [m.name, m.role]), g.crew.map((m) => [m.name, m.role])], [[["Roc Camps", "Bateria"], ["Aina Roca", "Veu"]], [["Roc Camps", "Tècnic de FOH"], ["Aina Roca", "Booking, Mànager"], ["Jan Serra", "Backliner"]]]);
  assert.deepEqual(res.invites.map((i) => i.name), ["Aina Roca", "Jan Serra"]);
  await me("aina");
  assert.deepEqual((await enterGroupAction({ token: res.invites[0].url.split("/").pop() })).me.does, ["Veu", "Booking", "Mànager"]);
  // Només amb una funció, sense tocar-hi: hi mana igual.
  await profile("roc2", "Roc Segon"); await me("roc2");
  const only = await createGroupAsMusicianAction(input("Només crew"), [], ["Mànager"]), c = await band(only.bandId);
  assert.deepEqual([c.members, c.crew.map((m) => [m.name, m.role, m.perms]), (await links(only.bandId)).length], [[], [["Roc Segon", "Mànager", { admin: true }]], 1]);
});

test("des de l'agència: amb la funció que ja hi té, no en forma part; amb un instrument o una altra, sí", async () => {
  await db.query("update profiles set agency_role='Booking' where clerk_user_id='cap'");
  await me("cap");
  const make = async (name, self) => { const { bandId } = await createGroupAction(input(name), self), g = await band(bandId); await new Promise((r) => setTimeout(r, 3)); return [g.members.map((m) => m.role), g.crew.map((m) => m.role), (await links(bandId)).length]; };
  assert.deepEqual(await make("U", { instruments: [], roles: ["Booking"] }), [[], ["Booking"], 0]);
  assert.deepEqual(await make("Dos", { instruments: [], roles: [] }), [[], [], 0]);
  assert.deepEqual(await make("Tres", { instruments: ["Veu"], roles: ["Booking"] }), [["Veu"], ["Booking"], 1]);
  assert.deepEqual(await make("Quatre", { instruments: [], roles: ["Booking", "Tècnic de FOH"] }), [[], ["Booking, Tècnic de FOH"], 1]);
  assert.deepEqual(await make("Com abans", { instruments: ["Veu"] }), [["Veu"], [], 1]);
});

test("si falla a mig crear-lo, no en queda res", async () => {
  await me("nou");
  const before = await one("select (select count(*) from workspaces) w, (select count(*) from bands) b, (select count(*) from invitations) i");
  const { connect } = globalThis._pgPool;
  globalThis._pgPool.connect = async () => { const c = await connect(); return { ...c, query: (sql, p) => (/insert into invitations/.test(sql) ? Promise.reject(new Error("prova")) : c.query(sql, p)) }; };
  await assert.rejects(createGroupAsMusicianAction(input("A mitges", [person("Aina Roca")]), ["Veu"]));
  globalThis._pgPool.connect = connect;
  assert.deepEqual(await one("select (select count(*) from workspaces) w, (select count(*) from bands) b, (select count(*) from invitations) i"), before);
});

test("dins d'una agència: qui pot crear-ne, sense tocar-hi ell si no ho diu", async () => {
  await me("cap");
  const res = await createGroupAction(input("De l'agència", [person("Aina Roca", "musician", ["Veu"])]), null);
  assert.deepEqual([(await one("select workspace_id from bands where id=$1", [res.bandId])).workspace_id, await links(res.bandId)], ["ws", []]);
  await profile("sense", "Sense Permís", { ws: "ws", create: false }); await me("sense");
  await assert.rejects(createGroupAction(input("No"), null));
});

test("crear una agència amb l'equip: un enllaç per persona, i ningú no hi entra com a admin", async () => {
  await me("nou");
  await enterGroupAction({ code: "TRONS1" }, null);
  const res = await createAgencyAction({ name: "Bona Nit", role: "Booking", team: [{ name: "Jordi Serra", role: "Comunicació" }, { name: "  ", role: "" }, { name: "Mar Pi", role: "" }] });
  assert.deepEqual([res.ok, res.failed, res.invites.map((i) => [i.name, i.role])], [true, undefined, [["Jordi Serra", "Comunicació"], ["Mar Pi", ""]]]);
  const p = await one("select * from profiles where clerk_user_id='nou'");
  assert.deepEqual([p.role, p.agency_role, p.agency_owner, await links("G")], ["manager", "Booking", true, [{ who: "nou", name: "Roc Camps" }]]);
  assert.deepEqual(await createAgencyAction({ name: "Una altra" }), { ok: false, error: "Ja tens una agència." });
  const more = await inviteAgencyTeamAction([{ name: "Pep Mas", role: "Administració" }]);
  assert.deepEqual(more.map((i) => i.name), ["Pep Mas"]);

  const token = res.invites[0].url.split("/").pop();
  await profile("jordi", "Jordi Serra", { does: ["Gralla"] }); await me("jordi");
  await db.query("insert into band_members (band_id, clerk_user_id, member_name) values ('G', 'jordi', 'Jan Serra')");
  const entered = await enterAgencyAction(token);
  assert.deepEqual([entered.ok, entered.me], [true, { name: "Jordi Serra", role: "Comunicació" }]);
  const j = await one("select * from profiles where clerk_user_id='jordi'");
  assert.deepEqual([j.role, j.workspace_id, j.agency_role, j.agency_owner, j.can_create_groups, j.view_all_groups, j.instruments], ["manager", p.workspace_id, "Comunicació", false, true, true, ["Gralla"]]);
  assert.equal((await links("G")).some((l) => l.who === "jordi"), true); // els seus grups hi segueixen
  assert.deepEqual((await enterAgencyAction(token)).me, null); // ja hi és: no canvia res
  await assert.rejects(inviteAgencyTeamAction([{ name: "No", role: "" }]));
});

test("convidar algú a l'agència amb els grups que portarà: entra amb això i prou", async () => {
  await me("cap");
  const [link] = await inviteAgencyTeamAction([{ name: "Lia Font", role: "Booking" }], { canCreateGroups: false, viewAllGroups: false, assignedBandIds: ["G"] });
  await profile("lia", "Lia Font"); await me("lia");
  assert.equal((await enterAgencyAction(link.url.split("/").pop())).ok, true);
  const l = await one("select * from profiles where clerk_user_id='lia'");
  assert.deepEqual([l.role, l.agency_owner, l.can_create_groups, l.view_all_groups, l.assigned_band_ids], ["manager", false, false, false, ["G"]]);
  await assert.rejects(inviteAgencyTeamAction([{ name: "No", role: "" }], { viewAllGroups: true }), "qui no és admin no convida ningú");
  await assert.rejects(inviteAgencyTeamAction([{ name: "No", role: "" }], { agencyOwner: true }), "ni encara menys un admin");
});

test("convidar un admin: hi entra podent-ho tot, i només si ho ha dit un admin amb el seu botó", async () => {
  await me("cap");
  const [boss] = await inviteAgencyTeamAction([{ name: "Lia Font", role: "Mànager, Booking" }], { agencyOwner: true, canCreateGroups: false, viewAllGroups: false, assignedBandIds: ["G"] });
  // Fer veure que l'admin és un dels grups no val.
  const [sly] = await inviteAgencyTeamAction([{ name: "Pau Mir", role: "" }], { canCreateGroups: false, viewAllGroups: false, assignedBandIds: ["*admin", "G"] });
  assert.deepEqual((await getAgencyInvitations("ws", true)).map((i) => [i.name, i.agencyOwner, i.assignedBandIds, i.url]).sort(), [["Lia Font", true, [], boss.url], ["Pau Mir", false, ["G"], sly.url]]);
  // Qui no mana a l'agència no en rep l'enllaç, ni cap tros que hi porti.
  const seen = await getAgencyInvitations("ws", false);
  assert.deepEqual(seen.map((i) => [i.name, i.agencyOwner, i.url]).sort(), [["Lia Font", true, ""], ["Pau Mir", false, sly.url]]);
  assert.equal(JSON.stringify(seen).includes(boss.url.split("/").pop()), false);
  const enter = async (id, name, link) => { await profile(id, name); await me(id); await enterAgencyAction(link.url.split("/").pop()); const p = await one("select * from profiles where clerk_user_id=$1", [id]); return [p.agency_role, p.agency_owner, p.can_create_groups, p.view_all_groups, p.assigned_band_ids]; };
  assert.deepEqual(await enter("lia", "Lia Font", boss), ["Mànager, Booking", true, true, true, []]);
  assert.deepEqual(await enter("pau", "Pau Mir", sly), ["Mànager", false, false, false, ["G"]]);
  actAs("verge"); globalThis.__testClerk = { firstName: "Nora", lastName: "Gil", primaryEmailAddress: { emailAddress: "nora@prova.test" } };
  await me("cap"); const [third] = await inviteAgencyTeamAction([{ name: "Nora Gil", role: "" }], { agencyOwner: true, canCreateGroups: true, viewAllGroups: true, assignedBandIds: [] });
  actAs("verge"); await enterAgencyAction(third.url.split("/").pop());
  assert.equal((await one("select agency_owner from profiles where clerk_user_id='verge'")).agency_owner, true);
});

test("si només fallen les invitacions, l'agència ja hi és i es tornen a provar soles", async () => {
  await me("nou");
  const { connect } = globalThis._pgPool;
  globalThis._pgPool.connect = async () => { const c = await connect(); return { ...c, query: (sql, p) => (/insert into agency_invitations/.test(sql) ? Promise.reject(new Error("prova")) : c.query(sql, p)) }; };
  const team = [{ name: "Jordi Serra", role: "Booking" }, { name: "Mar Pi", role: "" }];
  const res = await createAgencyAction({ name: "Bona Nit", team });
  globalThis._pgPool.connect = connect;
  assert.deepEqual([res.ok, res.failed, res.invites, (await one("select count(*)::int n from agency_invitations")).n], [true, true, [], 0]);
  assert.equal((await inviteAgencyTeamAction(team)).length, 2);
  assert.equal((await one("select count(*)::int n from workspaces where name='Bona Nit'")).n, 1);
});

test("l'enllaç d'una agència: d'un altre, d'una altra agència, fet servir, anul·lat i d'un compte nou", async () => {
  const add = (id, name, extra = {}) => db.query("insert into agency_invitations (id, workspace_id, email, name, role_label, can_create_groups, status) values ($1, 'ws', $2, $3, 'Producció', $4, $5)", [id, extra.email || "", name, extra.create !== false, extra.status || "pendent"]);
  await add("a1", "Jordi Serra", { create: false }); await add("a2", "Mar Pi", { status: "revocada" }); await add("a3", ""); await add("a4", "Mar Pi", { status: "acceptada" });
  await me("nou");
  const asked = await enterAgencyAction("a1");
  assert.deepEqual([asked.ask.at, asked.ask.name, asked.ask.role], ["sure", "Jordi Serra", "Producció"]);
  assert.equal((await one("select role from profiles where clerk_user_id='nou'")).role, "artist");
  assert.deepEqual([(await enterAgencyAction("a2")).error, (await enterAgencyAction("res")).error, (await enterAgencyAction("a4")).error], ["Aquest enllaç ja no val.", "Aquest enllaç ja no val.", "Aquesta invitació ja s'ha fet servir."]);
  await profile("fora", "Jordi Serra", { ws: "ws2", owner: true }); await me("fora");
  assert.match((await enterAgencyAction("a1")).error, /^Ja ets d.Altra Agència\./);
  assert.equal((await one("select workspace_id from profiles where clerk_user_id='fora'")).workspace_id, "ws2");
  // Sense perfil: en surt un amb el nom i el càrrec de la invitació.
  actAs("verge"); globalThis.__testClerk = { firstName: "Jordi", lastName: "Serra", primaryEmailAddress: { emailAddress: "jordi@prova.test" } };
  assert.equal((await enterAgencyAction("a1")).me.role, "Producció");
  const v = await one("select * from profiles where clerk_user_id='verge'");
  assert.deepEqual([v.name, v.email, v.role, v.agency_role, v.can_create_groups, v.agency_owner], ["Jordi Serra", "jordi@prova.test", "manager", "Producció", false, false]);
  // Ni la invitació ni el compte no diuen com es diu: es pregunta.
  actAs("anonim"); globalThis.__testClerk = { primaryEmailAddress: { emailAddress: "x@prova.test" } };
  assert.equal((await enterAgencyAction("a3")).ask.at, "name");
  assert.equal((await enterAgencyAction("a3", "Neus Gil")).me.name, "Neus Gil");
  assert.equal((await agencyState("a3", null)).at, "used");
});

test("donar-se d'alta com a agència: amb l'equip, i els seus enllaços", async () => {
  actAs("alta"); globalThis.__testClerk = { primaryEmailAddress: { emailAddress: "alta@prova.test" } };
  process.env.LEGACY_OWNER_EMAIL = "ningu@prova.test";
  const res = await completeAgencyOnboardingAction({ agencyName: "Nova", agencyLogo: "", managerName: "Alta Prova", managerUsername: "altaprova", managerPhoto: "", managerRole: "Mànager", team: [{ name: "Mar Pi", role: "Booking" }] });
  assert.deepEqual([res.ok, res.invites.map((i) => i.name), res.failed], [true, ["Mar Pi"], undefined]);
  assert.deepEqual([(await one("select agency_owner from profiles where clerk_user_id='alta'")).agency_owner, (await agencyState(res.invites[0].url.split("/").pop(), null)).name], [true, "Mar Pi"]);
});

// ---- Les pantalles ----

const html = (el) => renderToStaticMarkup(el).replace(/<svg[\s\S]*?<\/svg>/g, "");
test("les pantalles: primer pas, qui ets i els enllaços que no valen", async () => {
  const { default: CreateGroup } = await load("components/steps/CreateGroup.tsx"), { default: CreateAgency } = await load("components/steps/CreateAgency.tsx");
  const { JoinGroupFlow, JoinAgencyFlow } = await load("components/steps/JoinFlow.tsx"), { default: JoinGuest } = await load("components/steps/JoinGuest.tsx");
  const first = html(h(CreateGroup, { self: { name: "Aina Roca", instruments: ["Veu"] }, hint: true, offerAgency: true }));
  for (const text of ["Com es diu el grup?", "Pas 1 de 3", "grup-nou-nom", "Crea una agència", "obre l&#x27;enllaç que t&#x27;han passat", "Continua"]) assert.ok(first.includes(text), text);
  assert.match(first, /<button[^>]*disabled=""[^>]*>Continua/);
  assert.doesNotMatch(first, /codi/i);
  assert.equal(first.match(/aria-pressed/g).length, 12); // totes les parelles de colors
  const ag = html(h(CreateAgency, { me: "Aina Roca" }));
  for (const text of ["Com es diu l&#x27;agència?", "Els grups", "Factures", "Contactes"]) assert.ok(ag.includes(text), text);
  const group = { id: "G", name: "Els Trons", logo: "", color1: "", color2: "" }, p = (name, taken) => ({ name, does: ["Veu"], crew: false, taken });
  const show = (state, me = "Roc Camps") => html(h(JoinGroupFlow, { link: { code: "X" }, state, me }));
  assert.ok(show({ at: "gone" }).includes("Aquest enllaç ja no val"));
  assert.ok(show({ at: "used", group }).includes("ja s&#x27;ha fet servir"));
  const sure = show({ at: "sure", group, person: p("Aina Roca") });
  assert.ok(sure.includes("Ets Aina Roca?") && sure.includes("No soc jo") && sure.includes("i no Roc Camps"));
  const who = show({ at: "who", group, people: [p("Pol Vidal"), p("Aina Roca", true)] });
  assert.ok(who.includes("Quin ets?") && who.includes("No hi surto"));
  assert.match(who, /<div class="stp-row still off">.*Aina Roca.*Ja hi és/);
  assert.ok(html(h(JoinAgencyFlow, { token: "t", state: { at: "other", agency: { id: "ws", name: "Nit", logo: "" }, own: "Altra" } })).includes("Ja ets d&#x27;Altra"));
  const guest = html(h(JoinGuest, { at: { place: { name: "Els Trons", logo: "" }, name: "Aina Roca", does: ["Veu"], crew: false, open: true }, back: "/uneix-te/X" }));
  assert.ok(guest.includes("Els Trons et convida") && guest.includes("redirect_url=%2Funeix-te%2FX"));
  assert.ok(html(h(JoinGuest, { at: null, back: "" })).includes("ja no val"));
});

test("les inicials d'un grup, sense articles", () => {
  assert.deepEqual(["Nit de Gralles", "Els Trons de Vilaclara", "La", "", "L'Última", "Òliba"].map(groupInitials), ["NG", "TV", "L", "?", "Ú", "Ò"]);
});
