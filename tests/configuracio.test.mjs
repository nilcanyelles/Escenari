// La configuració del grup: sortir-ne, qui l'administra, el que es desa i què en
// surt als bolos nous (tot amb gent i grups inventats).
import test, { before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { actAs, freshDb, load } from "./support/app.mjs";

const { leaveBandAction, leaveChoicesAction } = await load("app/(artist)/actions.ts");
const { deleteBandAction, removeBandPersonAction, moveMemberToBackupsAction, saveDefaultRouteSheetSectionAction, setMemberPermAction } = await load("app/(app)/grup/actions.ts");
const { bandContentsAction, saveBandAboutAction, saveBandCurrencyAction, saveBandPctAction, saveBandRateAction } = await load("app/(app)/grup/settings-actions.ts");
const { repeatConcertAction, saveConcertAction, setConcertHiddenAction } = await load("app/(app)/concerts/actions.ts");
const { saveManagerRoleAction } = await load("app/(app)/manager-profile-actions.ts");
const { ensureManagerCrew } = await load("lib/person-profile.ts");
const { currencyOf, isHidden, normalizeRouteSheet } = await load("lib/route-sheet.ts");
const { getArtistBandsFull } = await load("lib/artist-data.ts");
const { getBands } = await load("lib/data.ts");
const { lossOf } = await load("components/GroupSettings.tsx");

let db;
const P = (name, perms) => ({ name, role: "Veu", instruments: ["Veu"], ...(perms ? { perms } : {}) });
const band = async (id) => (await db.query("select * from bands where id=$1", [id])).rows[0];
const names = (list) => list.map((p) => p.name);
const link = (id, user, name) => db.query("insert into band_members (band_id, clerk_user_id, member_name) values ($1, $2, $3)", [id, user, name]);
const setTeam = (id, members, crew = []) => db.query("update bands set members=$1, crew=$2 where id=$3", [JSON.stringify(members), JSON.stringify(crew), id]);

before(async () => {
  db = await freshDb();
  await db.query("insert into workspaces (id, name, plan) values ('ws', 'Agència de prova', 'grup'), ('sol', 'Sense agència', 'grup')");
});
after(() => db.close());
beforeEach(async () => {
  for (const t of ["concerts", "band_members", "bands", "person_profiles", "profiles"]) await db.query(`delete from ${t}`);
  await db.query("insert into bands (id, name, workspace_id, join_code, rate, members, crew) values ('ag', 'Alfa', 'ws', 'A', 500, '[]', '[]'), ('propi', 'Beta', 'sol', 'B', 0, '[]', '[]')");
  const profile = (id, name, role, ws, owner = false, sees = true, ids = []) => db.query(
    "insert into profiles (clerk_user_id, email, role, name, username, workspace_id, agency_owner, view_all_groups, assigned_band_ids) values ($1, $1 || '@prova.test', $3, $2, $1, $4, $5, $6, $7)",
    [id, name, role, ws, owner, sees, JSON.stringify(ids)]);
  await profile("gestora", "Gemma Prova", "manager", "ws", true);
  await profile("ajudant", "Aran Prova", "manager", "ws", false, false, []);
  await profile("ana", "Ana Prova", "artist", null);
  await profile("biel", "Biel Prova", "artist", null);
});

test("l'únic admin no pot sortir del grup; quan n'hi ha un altre amb compte, sí", async () => {
  await setTeam("propi", [P("Ana Prova", { admin: true }), P("Biel Prova"), P("Sense Compte", { admin: true })]);
  await link("propi", "ana", "Ana Prova"); await link("propi", "biel", "Biel Prova");
  actAs("ana");
  const no = await leaveBandAction("propi");
  assert.equal(no.ok, false);
  assert.match(no.error, /únic admin/);
  assert.equal((await band("propi")).members.length, 3);
  assert.equal((await db.query("select 1 from band_members where clerk_user_id='ana'")).rows.length, 1);
  await setMemberPermAction("propi", "Biel Prova", "admin", true);
  assert.deepEqual(await leaveBandAction("propi"), { ok: true, stillManages: false });
  assert.deepEqual(names((await band("propi")).members), ["Biel Prova", "Sense Compte"]);
  actAs("biel");
  assert.equal((await leaveBandAction("propi")).ok, false);
});

test("qui no és admin surt sempre, i qui no és del grup no hi pot fer res", async () => {
  await setTeam("propi", [P("Ana Prova", { admin: true }), P("Biel Prova")], [{ name: "Biel Prova", role: "So" }]);
  await link("propi", "ana", "Ana Prova"); await link("propi", "biel", "Biel Prova");
  actAs("biel");
  assert.equal((await leaveBandAction("propi")).ok, true);
  const b = await band("propi"); // era músic i crew: surt de tots dos llocs
  assert.deepEqual([names(b.members), names(b.crew)], [["Ana Prova"], []]);
  assert.equal((await leaveBandAction("propi")).ok, false);
  assert.equal((await leaveBandAction("ag")).ok, false);
  assert.equal((await leaveBandAction("no-hi-es")).ok, false);
});

test("un admin d'un grup amb agència pot sortir: el grup continua tenint qui el porta", async () => {
  await setTeam("ag", [P("Ana Prova", { admin: true })]);
  await link("ag", "ana", "Ana Prova");
  actAs("ana");
  assert.equal((await leaveBandAction("ag")).ok, true);
  // Un gestor que no veu aquest grup no compta.
  await setTeam("ag", [P("Ana Prova", { admin: true })]);
  await link("ag", "ana", "Ana Prova");
  await db.query("delete from profiles where clerk_user_id='gestora'");
  assert.equal((await leaveBandAction("ag")).ok, false);
  await db.query(`update profiles set assigned_band_ids='["ag"]' where clerk_user_id='ajudant'`);
  assert.equal((await leaveBandAction("ag")).ok, true);
});

test("qui gestiona surt de l'equip, no s'hi torna a posar sol i continua gestionant", async () => {
  await setTeam("ag", [P("Gemma Prova")], [{ name: "Gemma Prova", role: "Mànager" }]);
  await link("ag", "gestora", "Gemma Prova");
  actAs("gestora");
  assert.deepEqual(await leaveBandAction("ag"), { ok: true, stillManages: true });
  await ensureManagerCrew("ws", { clerkUserId: "gestora", name: "Gemma Prova", email: "" });
  const b = await band("ag");
  assert.deepEqual([b.members, b.crew], [[], []]);
  assert.equal((await getBands("ws")).length, 1);
  assert.equal((await saveBandRateAction("ag", 700)).ok, true);
  // Sense el compte vinculat (només de mànager), també.
  await setTeam("ag", [], [{ name: "Gemma Prova", role: "Mànager" }]);
  assert.equal((await leaveBandAction("ag")).ok, true);
  assert.equal((await leaveBandAction("ag")).ok, false);
});

test("un admin que marxa tria successor, i les dues coses es fan alhora", async () => {
  const team = () => setTeam("propi", [P("Ana Prova", { admin: true }), P("Biel Prova", { songs: false }), P("Sense Compte")], [{ name: "Biel Prova", role: "So" }]);
  await team();
  await link("propi", "ana", "Ana Prova"); await link("propi", "biel", "Biel Prova");
  actAs("ana");
  assert.deepEqual(await leaveChoicesAction("propi"), { ask: true, stuck: false, people: [{ name: "Biel Prova", account: true, admin: false }, { name: "Sense Compte", account: false, admin: false }] });
  for (const who of ["Sense Compte", "Ningú Prova", "Ana Prova"]) { // ni sense compte, ni de fora, ni un mateix
    assert.equal((await leaveBandAction("propi", who)).ok, false, who);
    assert.equal((await band("propi")).members.length, 3);
  }
  assert.deepEqual(await leaveBandAction("propi", "Biel Prova"), { ok: true, stillManages: false });
  const b = await band("propi");
  assert.deepEqual(names(b.members), ["Biel Prova", "Sense Compte"]);
  assert.deepEqual([b.members[0].perms, b.crew[0].perms.admin, b.members[1].perms], [{ songs: false, admin: true }, true, undefined]);
  // Si el successor ha marxat mentre es confirmava, no es fa res.
  await team(); await link("propi", "ana", "Ana Prova"); await db.query("delete from band_members where clerk_user_id='biel'");
  actAs("ana");
  const late = await leaveBandAction("propi", "Biel Prova");
  assert.equal(late.ok, false); assert.match(late.error, /Tria algú altre/);
  assert.equal((await band("propi")).members.length, 3);
  // Ningú més no té compte: no pot sortir.
  const stuck = await leaveChoicesAction("propi");
  assert.deepEqual([stuck.ask, stuck.stuck], [false, true]);
});

test("qui no és admin no pot fer admin ningú en marxar, i a qui porta l'agència no se li demana", async () => {
  await setTeam("propi", [P("Ana Prova", { admin: true }), P("Biel Prova"), P("Cesc Prova")]);
  await link("propi", "ana", "Ana Prova"); await link("propi", "biel", "Biel Prova");
  await db.query("insert into profiles (clerk_user_id, role, name, username) values ('cesc', 'artist', 'Cesc Prova', 'cesc')");
  await link("propi", "cesc", "Cesc Prova");
  actAs("biel");
  assert.equal((await leaveChoicesAction("propi")).ask, false);
  assert.equal((await leaveBandAction("propi", "Cesc Prova")).ok, true);
  assert.equal((await band("propi")).members[1].perms, undefined);
  // A l'agència: el gestor no tria, i a la llista d'un músic admin no hi surt qui la porta sense compte al grup.
  await setTeam("ag", [P("Gemma Prova", { admin: true }), P("Ana Prova", { admin: true })], [{ name: "Gemma Prova", role: "Mànager" }]);
  await link("ag", "ana", "Ana Prova");
  actAs("gestora");
  assert.deepEqual(await leaveChoicesAction("ag"), { ask: false, stuck: false, people: [] });
  actAs("ana");
  assert.deepEqual(await leaveChoicesAction("ag"), { ask: false, stuck: false, people: [] });
  assert.deepEqual(await leaveChoicesAction("no-hi-es"), { ask: false, stuck: false, people: [] });
});

test("treure l'últim admin tampoc es pot, ni passant-lo a suplent", async () => {
  await setTeam("propi", [P("Ana Prova", { admin: true }), P("Biel Prova", { removeMembers: true })]);
  await link("propi", "ana", "Ana Prova"); await link("propi", "biel", "Biel Prova");
  actAs("biel");
  assert.match((await removeBandPersonAction("propi", "member", "Ana Prova")).error, /únic admin/);
  assert.match((await moveMemberToBackupsAction("propi", "Ana Prova")).error, /únic admin/);
  assert.equal((await band("propi")).members.length, 2);
  actAs("ana");
  assert.equal((await removeBandPersonAction("propi", "member", "Biel Prova")).error, undefined);
  assert.deepEqual(names((await band("propi")).members), ["Ana Prova"]);
});

test("qui és músic i crew: es treu d'una cosa i conserva el compte i els permisos; de tot, se'n va", async () => {
  const two = async () => {
    await db.query("delete from band_members");
    await setTeam("propi", [P("Ana Prova", { admin: true }), P("Biel Prova", { removeMembers: true })], [{ name: "Ana Prova", role: "Tècnic de so", phone: "600" }, { name: "Cesc Prova", role: "Llums" }]);
    await link("propi", "ana", "Ana Prova"); await link("propi", "biel", "Biel Prova");
    actAs("biel");
  };
  const has = async () => { const b = await band("propi"), ana = [...b.members, ...b.crew].filter((p) => p.name === "Ana Prova"); return [names(b.members).join(), names(b.crew).join(), ana.map((p) => !!p.perms?.admin).join(), (await db.query("select 1 from band_members where member_name='Ana Prova'")).rows.length]; };
  await two();
  assert.equal((await removeBandPersonAction("propi", "member", "ana prova")).error, undefined);
  assert.deepEqual(await has(), ["Biel Prova", "Ana Prova,Cesc Prova", "true", 1], "continua a la crew, i encara és admin");
  await two();
  assert.equal((await removeBandPersonAction("propi", "crew", "Ana Prova")).error, undefined);
  assert.deepEqual(await has(), ["Ana Prova,Biel Prova", "Cesc Prova", "true", 1]);
  await two();
  const moved = await moveMemberToBackupsAction("propi", "Ana Prova");
  assert.deepEqual([moved.error, moved.backups.map((b) => [b.name, b.instruments.join()]).join(), ...(await has())], [undefined, "Ana Prova,Veu", "Biel Prova", "Ana Prova,Cesc Prova", "true", 1]);
  await two();
  assert.match((await removeBandPersonAction("propi", "all", "Ana Prova")).error, /únic admin/, "de tot, no: és l'únic admin");
  assert.equal((await has())[3], 1);
  await setTeam("propi", [P("Ana Prova"), P("Biel Prova", { admin: true })], [{ name: "Ana Prova", role: "So" }, { name: "Cesc Prova", role: "Llums" }]);
  assert.equal((await removeBandPersonAction("propi", "all", "Ana Prova")).error, undefined);
  assert.deepEqual(await has(), ["Biel Prova", "Cesc Prova", "", 0]);
  assert.deepEqual((await moveMemberToBackupsAction("propi", "Cesc Prova")).backups.map((b) => b.name + ":" + b.role).pop(), "Cesc Prova:Llums", "la crew també");
});

test("cada dada la canvia qui ja podia: descripció i caixet, qui gestiona; la comissió, també un admin", async () => {
  await setTeam("ag", [P("Ana Prova", { admin: true }), P("Biel Prova", { events: true })]);
  await link("ag", "ana", "Ana Prova"); await link("ag", "biel", "Biel Prova");
  actAs("ana");
  assert.equal((await saveBandAboutAction("ag", { bio: "x", activeSince: "" })).ok, false);
  assert.equal((await saveBandRateAction("ag", 1)).ok, false);
  assert.equal((await saveBandPctAction("ag", 12.5)).ok, true);
  actAs("biel");
  for (const f of [() => saveBandAboutAction("ag", { bio: "x", activeSince: "" }), () => saveBandRateAction("ag", 1), () => saveBandPctAction("ag", 1), () => saveDefaultRouteSheetSectionAction("ag", "lloc", [])]) await assert.rejects(f);
  assert.equal(await bandContentsAction("ag").catch(() => null), null);
  assert.equal((await getArtistBandsFull("biel"))[0].agencyPct, undefined); // sense «Dades econòmiques» no hi arriba
  assert.equal((await getArtistBandsFull("ana"))[0].agencyPct, 12.5);
  actAs("gestora");
  assert.equal((await saveBandAboutAction("ag", { bio: " Hola ", activeSince: "20" })).ok, false);
  assert.equal((await saveBandAboutAction("ag", { bio: " Hola ", activeSince: "2015" })).ok, true);
  for (const bad of [-1, 101, NaN]) assert.equal((await saveBandPctAction("ag", bad)).ok, false);
  const b = await band("ag");
  assert.deepEqual([b.bio, b.active_since, b.rate, b.agency_pct], ["Hola", "2015", 500, 12.5]);
});

const newGig = (extra = {}) => saveConcertAction({ bandId: "ag", bandName: "Alfa", date: "2031-05-01", time: "22:00", venue: "", city: "Olot", status: "confirmat", amount: 100, ...extra });
const pctOf = async () => (await db.query("select agency_pct from concerts order by date, id")).rows.map((r) => r.agency_pct);

test("els bolos nous surten amb la comissió del grup; els que ja hi ha, no canvien", async () => {
  actAs("gestora");
  const first = await newGig();
  assert.deepEqual(await pctOf(), [20]);
  await saveBandPctAction("ag", 15);
  assert.deepEqual(await pctOf(), [20]);
  await newGig({ date: "2031-05-02" });
  assert.deepEqual(await pctOf(), [20, 15]);
  await newGig({ id: first.id, city: "Berga" }); // desar-ne un d'abans no hi toca res
  assert.deepEqual(await pctOf(), [20, 15]);
  await repeatConcertAction(first.id, "setmanal", "2031-05-08");
  assert.deepEqual(await pctOf(), [20, 15, 15]);
});

test("sense la migració 0081 tot continua igual, amb el 20 %", async () => {
  await db.query("begin");
  try {
    await db.query("alter table bands drop column agency_pct");
    actAs("gestora");
    await newGig();
    assert.deepEqual(await pctOf(), [20]);
    assert.equal((await saveBandPctAction("ag", 10)).ok, false);
    assert.equal((await getBands("ws"))[0].agencyPct, undefined);
  } finally { await db.query("rollback"); }
});

test("els camps propis del grup: els que ha tret no tornen, i buidar-los torna als d'Escenari", async () => {
  actAs("gestora");
  await saveDefaultRouteSheetSectionAction("ag", "hospitalitat", [{ label: "Camerino", value: "" }, { label: "Barra", value: "" }]);
  const def = (await getBands("ws"))[0].defaultRouteSheet;
  const fresh = normalizeRouteSheet(null, {}, def);
  assert.deepEqual(fresh.hospitalitat.map((x) => x.label), ["Camerino", "Barra"]);
  assert.deepEqual(normalizeRouteSheet(fresh, {}, def).hospitalitat.map((x) => x.label), ["Camerino", "Barra"]);
  await saveDefaultRouteSheetSectionAction("ag", "hospitalitat", []);
  const back = normalizeRouteSheet(null, {}, (await getBands("ws"))[0].defaultRouteSheet);
  assert.deepEqual(back.hospitalitat.map((x) => x.label), ["Dietes", "Catering", "Camerino", "Allotjament"]);
});

test("un apartat es pot deixar sense cap camp, i els de sèrie hi tornen si es demanen", async () => {
  actAs("gestora");
  const def = async () => (await getBands("ws"))[0].defaultRouteSheet, fresh = async () => normalizeRouteSheet(null, {}, await def());
  for (const k of ["lloc", "schedule", "hospitalitat", "tecnic"]) {
    await saveDefaultRouteSheetSectionAction("ag", k, [], true);
    const now = await fresh();
    assert.deepEqual(now[k], [], k);
    assert.deepEqual(normalizeRouteSheet(now, {}, await def())[k], [], `${k}, ja desat en un bolo`);
  }
  await saveDefaultRouteSheetSectionAction("ag", "tecnic", [{ label: "Tarimes", value: "" }]);
  await saveDefaultRouteSheetSectionAction("ag", "hospitalitat", []);
  const now = await fresh();
  assert.deepEqual(now.tecnic.map((x) => x.label), ["Tarimes"]);
  assert.equal(now.hospitalitat.length, 4);
  assert.deepEqual(now.schedule, []);
});

test("la moneda del grup la porten els bolos nous, i els que ja hi ha es queden igual", async () => {
  actAs("gestora");
  const id = async (d) => (await newGig({ date: d })).id, of = async (x) => (await db.query("select route_sheet from concerts where id=$1", [x])).rows[0].route_sheet;
  const old = await id("2031-06-01");
  assert.equal((await saveBandCurrencyAction("ag", "XXX")).ok, false);
  assert.equal((await saveBandCurrencyAction("ag", "GBP")).ok, true);
  const made = await id("2031-06-02");
  assert.equal(currencyOf({ routeSheet: await of(old) }), "EUR");
  assert.equal(currencyOf({ routeSheet: await of(made) }), "GBP");
  // Desar els camps no la perd, i les còpies d'un bolo continuen en la seva.
  await saveDefaultRouteSheetSectionAction("ag", "tecnic", [], true);
  assert.equal(currencyOf({ routeSheet: (await getBands("ws"))[0].defaultRouteSheet }), "GBP");
  await setConcertHiddenAction(old, true);
  await db.query("delete from concerts where id=$1", [made]);
  assert.equal((await repeatConcertAction(old, "setmanal", "2031-06-09")).created, 1);
  const copy = (await db.query("select route_sheet from concerts where id<>$1", [old])).rows[0].route_sheet;
  assert.deepEqual([currencyOf({ routeSheet: copy }), isHidden({ routeSheet: copy })], ["EUR", true]);
});

test("abans d'eliminar el grup es diu què es perdrà", async () => {
  actAs("gestora");
  await newGig(); await newGig({ date: "2031-05-03" });
  await db.query("insert into songs (id, band_id, title) values ('s1', 'ag', 'Una')").catch(() => {});
  const c = await bandContentsAction("ag");
  assert.equal(c.events, 2);
  assert.equal(await bandContentsAction("propi"), null); // d'una altra agència
  assert.deepEqual(lossOf({ events: 2, invoices: 0, songs: 1, setlists: 0, riders: 3 }), ["2 esdeveniments", "1 cançó", "3 riders"]);
  actAs("ajudant");
  assert.equal(await bandContentsAction("ag"), null);
});

test("un admin del grup que no ho és de l'agència no pot eliminar el grup, encara que no tingui cap factura", async () => {
  await setTeam("ag", [P("Ana Prova", { admin: true })]);
  await link("ag", "ana", "Ana Prova");
  await db.query("update profiles set assigned_band_ids='[\"ag\"]' where clerk_user_id='ajudant'");
  for (const who of ["ana", "ajudant"]) { // un músic admin, i qui gestiona el grup sense manar a l'agència
    actAs(who);
    const res = await deleteBandAction("ag", "Alfa").catch(() => ({ ok: false }));
    assert.equal(res.ok, false, who);
    assert.ok(await band("ag"), who);
  }
  actAs("gestora");
  assert.equal((await deleteBandAction("propi", "Beta")).ok, false); // d'una altra agència
  assert.ok(await band("propi"));
});

test("el rol de qui gestiona canvia on surt per defecte, però no on ja té un altre càrrec", async () => {
  await setTeam("ag", [], [{ name: "Gemma Prova", role: "Mànager", phone: "600" }, { name: "Biel Prova", role: "Mànager" }]);
  await db.query("insert into bands (id, name, workspace_id, join_code, members, crew) values ('ag2', 'Gamma', 'ws', 'C', '[]', $1)", [JSON.stringify([{ name: "Gemma Prova", role: "So" }])]);
  await setTeam("propi", [], [{ name: "Gemma Prova", role: "Mànager" }]);
  actAs("gestora");
  assert.deepEqual(await saveManagerRoleAction(" Booking "), { ok: true });
  assert.deepEqual((await band("ag")).crew, [{ name: "Gemma Prova", role: "Booking", phone: "600" }, { name: "Biel Prova", role: "Mànager" }]);
  assert.equal((await band("ag2")).crew[0].role, "So");
  assert.equal((await band("propi")).crew[0].role, "Mànager"); // d'una altra agència
  actAs("ana");
  await assert.rejects(() => saveManagerRoleAction("Directora"));
});
