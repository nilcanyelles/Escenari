// El perfil d'una persona: les xifres, qui el pot obrir i què passa en canviar el nom o el telèfon (tot inventat).
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { actAs, freshDb, load } from "./support/app.mjs";

const A = await load("app/p/profile-actions.ts");
const { updatePersonContactAction } = await load("app/(app)/grups/actions.ts");
const { getPersonProfileData, getGigsDone, profileFor } = await load("lib/person-profile.ts");
let db;
const one = async (sql, args) => (await db.query(sql, args)).rows[0];
const J = JSON.stringify;
const me = async (id) => { const r = await one("select * from profiles where clerk_user_id=$1", [id]); return { clerkUserId: id, role: r.role, workspaceId: r.workspace_id }; };

const PEOPLE = {
  ana: { name: "Ana Prova", role: "Gralla", instruments: ["Gralla"], phone: "600111222", email: "ana@prova.test" },
  biel: { name: "Biel Prova", role: "Baix", instruments: ["Baix"], phone: "600333444", email: "biel@prova.test" },
};
let n;
async function gig(id, band, ws, date, attendance, more = {}) {
  await db.query(`insert into concerts (id, workspace_id, date, time, city, venue, band_id, band_name, status, kind, attendance, convocatoria_excluded) values ($1,$2,$3,'21:00','Vila Secreta','Sala',$4,$4,$5,$6,$7,$8)`,
    [id, ws, date, band, more.status || "confirmat", more.kind || "bolo", J(attendance), J(more.excluded || {})]);
}

beforeEach(async () => {
  if (db) await db.query("truncate workspaces, profiles, bands, band_members, person_profiles, concerts, trips, contacts, backup_requests cascade");
  else db = await freshDb();
  n = 0;
  await db.query("insert into workspaces (id, name, plan) values ('ws', 'Agència de prova', 'grup'), ('ws2', 'Una altra agència', 'grup')");
  const band = (id, ws, members, crew = [], backups = []) => db.query("insert into bands (id, name, workspace_id, join_code, rate, members, crew, backups, created_at) values ($1, $1, $2, $1, 0, $3, $4, $5, now() + ($6 || ' seconds')::interval)", [id, ws, J(members), J(crew), J(backups), String(n++)]);
  await band("g1", "ws", [PEOPLE.ana, PEOPLE.biel], [{ name: "Carme Prova", role: "So", phone: "600555666" }], [{ name: "Dora Prova", instruments: ["Baix"], phone: "600777888", email: "" }]);
  await band("g2", "ws", [{ ...PEOPLE.ana, role: "Veu", instruments: ["Veu"] }], [PEOPLE.biel]);
  await band("g3", "ws2", [{ ...PEOPLE.ana, role: "Piano", instruments: ["Piano"] }, { name: "Biel Prova", role: "Tuba", instruments: ["Tuba"] }, { name: "Gemma Prova", role: "Veu", instruments: ["Veu"] }]);
  for (const [id, name, role, ws] of [["ana", "Ana Prova", "artist", null], ["biel", "Biel Prova", "artist", null], ["gemma", "Gemma Prova", "manager", "ws"], ["altre", "Un Altre", "manager", "ws2"], ["ningu", "Ningú Prova", "artist", null]])
    await db.query("insert into profiles (clerk_user_id, email, role, name, username, workspace_id, agency_owner) values ($1, $1 || '@prova.test', $3, $2, $1, $4, $3='manager')", [id, name, role, ws]);
  await db.query("insert into band_members (band_id, clerk_user_id, member_name) values ('g1','ana','Ana Prova'),('g2','ana','Ana Prova'),('g3','ana','Ana Prova'),('g1','biel','Biel Prova'),('g3','gemma','Gemma Prova')");
  await db.query("insert into person_profiles (id, workspace_id, person_name, clerk_user_id, bio) values ('p_ana','ws','Ana Prova','ana','Canto'),('p_biel','ws','Biel Prova','biel',''),('p_biel2','ws2','Biel Prova',null,'Un altre Biel')");
  await gig("a0", "g1", "ws", "2015-05-01", { "Biel Prova": "yes" }); // la primera del grup, sense l'Ana
  await gig("a1", "g1", "ws", "2019-05-01", { "Ana Prova": "yes", "Biel Prova": "no", "Carme Prova": "yes" });
  await gig("a2", "g1", "ws", "2020-05-01", { "Ana Prova": "yes" }, { status: "cancel·lat" });
  await gig("a3", "g1", "ws", "2020-06-01", { "Ana Prova": "yes" }, { kind: "assaig" });
  await gig("b1", "g2", "ws", "2021-05-01", { "Ana Prova": "yes", "Biel Prova": "yes" });
  await gig("c1", "g3", "ws2", "2017-05-01", { "Ana Prova": "yes", "Biel Prova": "yes" });
  await gig("f1", "g1", "ws", "2099-05-01", { "Ana Prova": "yes" });
  await gig("f2", "g1", "ws", "2099-06-01", { "Ana Prova": "no" });
  await gig("f3", "g1", "ws", "2099-07-01", {});
  await gig("f4", "g1", "ws", "2099-08-01", {}, { excluded: { "Ana Prova": true } });
});

test("1. un músic obre el perfil d'un company, de la crew i d'un suplent; ningú de fora", async () => {
  actAs("biel");
  assert.equal((await A.openPersonProfileAction("g1", "Ana Prova")).token, "p_ana");
  for (const name of ["Carme Prova", "Dora Prova"]) {
    const { token } = await A.openPersonProfileAction("g1", name);
    assert.deepEqual(await one("select workspace_id, person_name from person_profiles where id=$1", [token]), { workspace_id: "ws", person_name: name });
  }
  await assert.rejects(A.openPersonProfileAction("g1", "Algú Inventat"), /no és del grup/);
  await assert.rejects(A.openPersonProfileAction("g3", "Ana Prova"), /Sense accés/);
  actAs("ningu"); await assert.rejects(A.openPersonProfileAction("g1", "Ana Prova"), /Sense accés/);
  actAs(null); await assert.rejects(A.openPersonProfileAction("g1", "Ana Prova"));
});

test("2. qui porta una agència i toca en un grup d'una altra hi obre el perfil d'aquella", async () => {
  actAs("gemma");
  assert.equal((await A.openPersonProfileAction("g3", "Biel Prova")).token, "p_biel2");
  assert.equal((await A.openPersonProfileAction("g1", "Biel Prova")).token, "p_biel");
});

test("3. a la crew també se li compten els bolos", async () => {
  actAs("gemma");
  const d = await getPersonProfileData((await A.openPersonProfileAction("g1", "Carme Prova")).token);
  assert.equal(d.totalConcerts, 1);
  assert.deepEqual(d.counts.g1, { done: 1, rehearsals: 0, upcoming: 3 + 1, rehearsalsUpcoming: 0 });
  assert.equal((await getPersonProfileData("p_biel")).counts.g2.done, 1); // crew a g2
});

test("6 i 7. l'any és el del primer bolo que ha fet ella, i «a la vista» no compta on ha dit que no ni d'on l'han tret", async () => {
  const d = await getPersonProfileData("p_ana");
  assert.equal(d.since, "2019");
  assert.deepEqual(d.counts.g1, { done: 1, rehearsals: 1, upcoming: 2, rehearsalsUpcoming: 0 });
});

test("8. al teu perfil hi ha els grups de totes les agències, pel compte i no pel nom", async () => {
  const mine = await getPersonProfileData("p_ana", "ana");
  assert.deepEqual(mine.allBandIds.map((b) => b.id), ["g1", "g2", "g3"]);
  assert.deepEqual([mine.totalConcerts, mine.since], [3, "2017"]);
  assert.deepEqual([mine.share.totalConcerts, mine.share.since, mine.share.bands.map((b) => b.id), mine.share.instruments], [2, "2019", ["g1", "g2"], ["Gralla", "Veu"]]); // el que es comparteix
  // El Biel de l'altra agència és una altra persona, encara que es digui igual.
  assert.deepEqual((await getPersonProfileData("p_biel", "biel")).allBandIds.map((b) => b.id), ["g1", "g2"]);
  // Els altres no veuen res de l'altra agència, ni qui porta la primera.
  for (const who of ["gemma", "biel", "ningu"]) {
    const sent = J((await profileFor("p_ana", await me(who))).data);
    assert.ok(!sent.includes("g3") && !sent.includes("Piano") && !sent.includes("2017"), who);
  }
});

test("un nom igual que és d'un altre compte al mateix grup no es barreja", async () => {
  await db.query("insert into band_members (band_id, clerk_user_id, member_name) values ('g2','ningu','Biel Prova')");
  assert.deepEqual((await getPersonProfileData("p_biel")).allBandIds.map((b) => b.id), ["g1"]);
});

test("9. Contactes i el perfil donen la mateixa xifra per a tothom", async () => {
  await db.query("update person_profiles set hidden_bands='[\"g2\"]' where id='p_biel'");
  const done = await getGigsDone("ws");
  actAs("gemma");
  for (const name of ["Ana Prova", "Biel Prova", "Carme Prova"]) {
    const d = await getPersonProfileData((await A.openPersonProfileAction("g1", name)).token);
    assert.equal(done[name], d.totalConcerts, name);
  }
  assert.deepEqual(done, { "Ana Prova": 2, "Biel Prova": 1, "Carme Prova": 1 });
});

test("qui veu què: company, de fora, agència i la persona mateixa", async () => {
  await db.query("update person_profiles set hidden_bands='[\"g2\"]' where id='p_ana'");
  const see = async (who) => (await profileFor("p_ana", who && (await me(who)))).data;
  const mate = await see("biel");
  assert.deepEqual([mate.phone, mate.email], ["600111222", "ana@prova.test"]);
  assert.deepEqual(mate.counts, { g1: { done: 1, rehearsals: 1 } }); // sense el permís de veure tots els esdeveniments
  for (const s of ["g2", "Vila Secreta", "2099", "perms"]) assert.ok(!J(mate).includes(s), s);
  await db.query("update bands set members=$1 where id='g1'", [J([PEOPLE.ana, { ...PEOPLE.biel, perms: { seeAllEvents: true } }])]);
  assert.equal((await see("biel")).counts.g1.upcoming, 2);
  for (const who of [null, "ningu", "altre"]) assert.deepEqual([(await see(who)).phone, (await see(who)).email], ["", ""], String(who));
  for (const who of ["ana", "gemma"]) {
    const d = await see(who);
    assert.equal(d.phone, "600111222"); assert.ok(d.allBandIds.some((b) => b.id === "g2")); assert.ok(!J(d).includes("perms"));
  }
});

test("5. canviar només el telèfon no toca els instruments", async () => {
  actAs("ana");
  const was = (await getPersonProfileData("p_ana", "ana")).instruments;
  assert.deepEqual(was, ["Gralla", "Veu", "Piano"]);
  const ins = async () => Promise.all(["g1", "g2", "g3"].map(async (id) => (await one("select members from bands where id=$1", [id])).members.find((m) => m.name === "Ana Prova")));
  assert.deepEqual(await A.updatePersonAction("p_ana", { name: "Ana Prova", instruments: was, instrumentsWas: was, phone: "699", email: "nou@prova.test" }), { ok: true });
  let [a, b, c] = await ins();
  assert.deepEqual([a.instruments, b.instruments, c.instruments], [["Gralla"], ["Veu"], ["Piano"]]);
  assert.deepEqual([a.phone, b.phone, c.phone], ["699", "699", "600111222"]); // el contacte és de cada agència
  // Afegir-ne un no el posa a cada grup; treure'n un, el treu d'on hi era.
  await A.updatePersonAction("p_ana", { name: "Ana Prova", instruments: ["Gralla", "Veu", "Piano", "Baix"], instrumentsWas: was });
  [a, b] = await ins();
  assert.deepEqual([a.instruments, b.instruments], [["Gralla"], ["Veu"]]);
  assert.ok((await getPersonProfileData("p_ana")).instruments.includes("Baix"));
  await db.query("update bands set members=jsonb_set(members, '{0,instruments}', '[\"Gralla\",\"Veu\"]') where id='g1'");
  await A.updatePersonAction("p_ana", { name: "Ana Prova", instruments: ["Gralla", "Piano"], instrumentsWas: was });
  assert.deepEqual((await ins())[0].instruments, ["Gralla"]);
});

test("al teu perfil pots canviar què toques i amagar un grup d'una altra agència; qui porta la primera, no", async () => {
  actAs("ana");
  assert.deepEqual(await A.updateBandInstrumentsAction("p_ana", "g3", ["Acordió"]), { ok: true });
  await A.updateProfileInfoAction("p_ana", { hiddenBands: ["g2", "g3"] });
  assert.deepEqual((await one("select hidden_bands from person_profiles where id='p_ana'")).hidden_bands, ["g2"]);
  assert.deepEqual((await one("select hidden_bands from person_profiles where workspace_id='ws2' and clerk_user_id='ana'")).hidden_bands, ["g3"]);
  assert.deepEqual((await getPersonProfileData("p_ana", "ana")).bands.map((b) => b.id), ["g1"]);
  await A.updateProfileInfoAction("p_ana", { hiddenBands: [] });
  assert.deepEqual((await getPersonProfileData("p_ana", "ana")).bands.map((b) => b.id), ["g1", "g2", "g3"]);
  actAs("gemma");
  assert.equal((await A.updateBandInstrumentsAction("p_ana", "g3", ["Tuba"])).ok, false);
});

const TRIP = { id: "x", mode: "cotxe", driver: "Ana Prova", seating: ["Biel Prova", "", "Ana Prova", ""], stops: [{ id: "s", people: ["Ana Prova"] }], proposedBy: "Ana Prova" };
const full = async () => {
  await db.query(`update concerts set substitutes='{"Biel Prova":"Ana Prova"}', substitute_confirmed='{"Ana Prova":true}', no_substitute='{"Ana Prova":true}', convocatoria_excluded='{"Ana Prova":false}',
    formation_assignments='{"s1":"Ana Prova","s2":"Biel Prova"}', person_roles='{"Ana Prova":["Gralla"]}', payouts='{"Ana Prova":120.5,"Agència":30}', invited='["Ana Prova","Biel Prova"]' where id='a1'`);
  await db.query("update bands set default_payout_split='{\"Ana Prova\":60}', vehicles='[{\"type\":\"Cotxe\",\"owner\":\"Ana Prova\"}]' where id='g1'");
  await db.query("insert into trips (id, workspace_id, band_id, date, transports, assignments) values ('t1','ws','g1','2019-05-01',$1,'{\"Ana Prova\":\"x\",\"Biel Prova\":\"x\"}')", [J([TRIP, { id: "taxi", driver: "Ana Prova", external: true }])]);
  await db.query("insert into transactions (id, workspace_id, kind, category, amount, tdate, concert_id, member) values ('tr1','ws','despesa','Altres',10,'2019-05-01','a1','Ana Prova')");
  await db.query("insert into expense_claims (id, workspace_id, concert_id, clerk_user_id, member, concept, amount) values ('e1','ws','a1','ana','Ana Prova','Benzina',10)");
  await db.query("insert into backup_requests (id, workspace_id, band_id, concert_id, member_name) values ('r1','ws','g1','f2','Ana Prova')");
  await db.query("insert into contacts (id, workspace_id, name, notes) values ('ct1','ws','Ana Prova','Les meves notes')");
};
const everything = async () => {
  let out = "";
  for (const t of ["bands", "concerts", "trips", "band_members", "person_profiles", "transactions", "expense_claims", "backup_requests", "contacts", "profiles"]) out += t + J((await db.query(`select to_jsonb(x) - 'updated_at' as r from ${t} x order by to_jsonb(x)->>'id', to_jsonb(x)->>'band_id', to_jsonb(x)->>'clerk_user_id'`)).rows) + "\n";
  return out;
};

test("4. canviar-se el nom no perd res: xifres, suplents, places, repartiment i viatges", async () => {
  await full();
  actAs("ana");
  const before = await everything(), stats = await getPersonProfileData("p_ana", "ana");
  const rename = (name) => A.updatePersonAction("p_ana", { name, instruments: stats.instruments, instrumentsWas: stats.instruments });
  assert.deepEqual(await rename("Anna Nova"), { ok: true });

  const after = await getPersonProfileData("p_ana", "ana");
  assert.equal(after.name, "Anna Nova");
  assert.deepEqual([after.counts, after.totalConcerts, after.since], [stats.counts, stats.totalConcerts, stats.since]);
  assert.deepEqual(await getGigsDone("ws"), { "Anna Nova": 2, "Biel Prova": 2, "Carme Prova": 1 });
  // El nom vell només queda on és un taxista que no és del grup.
  const left = (await everything()).split("Ana Prova").length - 1;
  assert.equal(left, 1);
  const c = await one("select * from concerts where id='a1'");
  assert.deepEqual([c.attendance["Anna Nova"], c.substitutes, c.formation_assignments, c.payouts, c.invited], ["yes", { "Biel Prova": "Anna Nova" }, { s1: "Anna Nova", s2: "Biel Prova" }, { "Anna Nova": 120.5, "Agència": 30 }, ["Anna Nova", "Biel Prova"]]);
  assert.deepEqual((await one("select transports from trips where id='t1'")).transports[0].seating, ["Biel Prova", "", "Anna Nova", ""]);
  // I tornar al nom d'abans ho deixa tot exactament igual.
  assert.deepEqual(await rename("Ana Prova"), { ok: true });
  assert.equal(await everything(), before);
});

test("canviar només un accent o les majúscules també ho mou tot", async () => {
  await full();
  actAs("ana");
  assert.deepEqual(await A.updatePersonAction("p_ana", { name: "Àna PROVA", instruments: [], instrumentsWas: [] }), { ok: true });
  assert.equal((await one("select attendance from concerts where id='a1'")).attendance["Àna PROVA"], "yes");
  assert.equal((await getPersonProfileData("p_ana")).totalConcerts, 2);
});

test("si el nom nou xoca amb algú, no es canvia res enlloc", async () => {
  await full();
  actAs("ana");
  const before = await everything(), rename = (name) => A.updatePersonAction("p_ana", { name, instruments: [], instrumentsWas: [], phone: "1" });
  assert.match((await rename("Biel Prova")).error, /Ja hi ha algú/);
  assert.match((await rename("Carme Prova")).error, /Ja hi ha algú/);
  assert.equal(await everything(), before);
  // Una resposta diferent d'algú que ja no hi és.
  await db.query("update concerts set attendance = attendance || '{\"Antiga Prova\":\"no\"}' where id='a1'");
  const with2 = await everything();
  assert.match((await rename("Antiga Prova")).error, /respostes desades/);
  // Un perfil amb dades d'algú altre.
  await db.query("insert into person_profiles (id, workspace_id, person_name, bio) values ('p_x','ws','Eva Prova','Hola')");
  assert.match((await rename("Eva Prova")).error, /un altre perfil/);
  await db.query("delete from person_profiles where id='p_x'");
  assert.equal(await everything(), with2);
});

test("qui porta l'agència canvia el nom de qui no té compte, i des de Contactes tampoc no es perd res", async () => {
  actAs("gemma");
  const { token } = await A.openPersonProfileAction("g1", "Carme Prova");
  assert.deepEqual(await A.updatePersonAction(token, { name: "Carme Nova", instruments: [], instrumentsWas: [] }), { ok: true });
  assert.equal((await getPersonProfileData(token)).totalConcerts, 1);
  assert.deepEqual(await updatePersonContactAction({ name: "Carme Nova", newName: "Carme Final", phone: "5", email: "" }), { ok: true });
  const d = await getPersonProfileData(token);
  assert.deepEqual([d.name, d.totalConcerts, d.phone], ["Carme Final", 1, "5"]);
  assert.match((await updatePersonContactAction({ name: "Carme Final", newName: "Biel Prova", phone: "", email: "" })).error, /Ja hi ha algú/);
  // Algú amb compte: el seu perfil només l'edita ell, i si se li canvia el nom des de Contactes, el compte hi continua lligat.
  assert.equal((await A.updatePersonAction("p_ana", { name: "Una Altra", instruments: [], instrumentsWas: [] })).ok, false);
  assert.deepEqual(await updatePersonContactAction({ name: "Ana Prova", newName: "Anna Agència", phone: "600111222", email: "" }), { ok: true });
  assert.equal((await getPersonProfileData("p_ana")).totalConcerts, 2);
  assert.equal((await getPersonProfileData("p_ana", "ana")).totalConcerts, 3);
  actAs("biel"); await assert.rejects(A.updatePersonAction("p_ana", { name: "X", instruments: [], instrumentsWas: [] }), /Sense permís/);
});

test("la fitxa des d'Equip: el grup d'on ve va primer, amb el que hi fa més al davant i sense res de suplències", async () => {
  await db.query("update bands set members=$1 where id='g1'", [J([{ ...PEOPLE.ana, instruments: ["Gralla", "Flabiol"] }, PEOPLE.biel])]);
  await db.query("insert into concerts (id, workspace_id, date, time, city, venue, band_id, band_name, status, kind, attendance, person_roles) values ('r1','ws',current_date - 30,'21:00','V','S','g1','g1','confirmat','bolo',$1,$2)", [J({ "Ana Prova": "yes" }), J({ "Ana Prova": ["Flabiol"] })]);
  actAs("biel");
  const c = await A.openPersonCardAction("g2", { name: "Ana Prova" }).catch((e) => e);
  assert.match(String(c), /Sense accés/); // el Biel no té el compte a g2
  const card = await A.openPersonCardAction("g1", { name: "Ana Prova" });
  assert.equal(card.groups[0].id, "g1");
  assert.deepEqual(card.groups[0].instruments, ["Flabiol", "Gralla"]);
  assert.equal(card.does[0].name, "Flabiol");
  assert.deepEqual(card.groups.map((g) => [g.id, g.open]), [["g1", "/artista/grup"], ["g2", null]]);
  assert.deepEqual([card.full, card.edits, card.editsGroups], [null, false, false]);
  const dora = await A.openPersonCardAction("g1", { name: "Dora Prova" }); // suplent
  assert.deepEqual([dora.phone, dora.does, dora.groups], ["600777888", [{ name: "Baix", crew: false }], []]);
  assert.ok(!J(dora).includes("sub"));
});

test("els grups amagats surten a part, sense sumar, i només a la persona i a qui porta l'agència", async () => {
  await db.query("update person_profiles set hidden_bands='[\"g2\"]' where id='p_ana'");
  for (const [who, sees] of [["ana", true], ["gemma", true], ["biel", false]]) {
    actAs(who);
    const card = await A.openPersonCardAction(who === "ana" ? "g1" : "g1", { token: "p_ana" });
    assert.equal(card.groups.some((g) => g.id === "g2" && g.hidden && g.done === 1), sees, who);
    assert.equal(J(card).includes("g2"), sees, who);
    assert.equal(card.done, who === "ana" ? 2 : 1); // ana: g1 i g3, de l'altra agència
  }
});

test("qui porta l'agència obre la fitxa de qui s'ha apuntat a una cerca; un músic, no", async () => {
  await db.query("insert into backup_requests (id, workspace_id, band_id, concert_id, member_name, note, status) values ('br','ws','g1','f1','Ana Prova','','oberta')");
  await db.query("insert into backup_applications (request_id, clerk_user_id) values ('br','ningu')");
  actAs("biel"); await assert.rejects(A.openApplicantCardAction("br", "ningu"));
  actAs("gemma");
  assert.equal((await A.openApplicantCardAction("br", "ningu")).name, "Ningú Prova");
  await assert.rejects(A.openApplicantCardAction("br", "ana"), /ja no hi és/);
});

test("editar un suplent sense compte canvia la llista de suplents: nom, telèfon i instruments", async () => {
  actAs("gemma");
  const { token, full } = await A.openPersonCardAction("g1", { name: "Dora Prova" });
  assert.deepEqual([full.phone, full.instruments], ["600777888", ["Baix"]]);
  assert.ok((await A.updatePersonAction(token, { name: "Dora Nova", instruments: ["Baix", "Veu"], instrumentsWas: ["Baix"], phone: "611", email: "" })).ok);
  assert.deepEqual((await one("select backups from bands where id='g1'")).backups, [{ name: "Dora Nova", instruments: ["Baix", "Veu"], phone: "611", email: "" }]);
  assert.equal((await A.openPersonCardAction("g1", { name: "Dora Nova" })).token, token);
});
