// La nova estructura: quins grups té cadascú, com es distingeixen i quines
// pestanyes hi veu (tot amb gent i grups inventats).
import test, { before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { actAs, freshDb, load } from "./support/app.mjs";

const { eventArea, getMyGroups, ownGroup, scopeHere } = await load("lib/my-groups-data.ts");
const { currentGroup, entryGroup, hrefIn, mainTabs, partIn, tabAt } = await load("lib/my-groups.ts");
const { getProfile } = await load("lib/current-user.ts");
const { getBands } = await load("lib/data.ts");
const { monthBilling } = await load("lib/month-billing.ts");
const { createAgencyAction } = await load("app/(artist)/actions.ts");
const { default: MaterialPage } = await load("app/(app)/material/[bandId]/page.tsx");
const { GroupPlace } = await load("app/(app)/(grup)/place.tsx");
const { getArtistBands } = await load("lib/artist-data.ts");

let db;
before(async () => {
  db = await freshDb();
  await db.query("insert into workspaces (id, name, plan) values ('ws', 'Agència de prova', 'grup'), ('ws2', 'Una altra', 'grup')");
});
after(() => db.close());
beforeEach(async () => {
  for (const t of ["concerts", "band_members", "bands", "person_profiles", "profiles"]) await db.query(`delete from ${t}`);
  const band = (id, name, ws, members, crew) => db.query("insert into bands (id, name, workspace_id, join_code, members, crew) values ($1, $2, $3, $1, $4, $5)", [id, name, ws, JSON.stringify(members), JSON.stringify(crew)]);
  await band("toca", "Alfa", "ws", [{ name: "Gemma Prova", role: "Baix", instruments: ["Baix"] }], [{ name: "Gemma Prova", role: "Mànager" }]);
  await band("agencia", "Beta", "ws", [{ name: "Altri", role: "Veu" }], [{ name: "Gemma Prova", role: "Mànager" }]);
  await band("tecnica", "Gamma", "ws", [], [{ name: "Gemma Prova", role: "Tècnica de so" }]);
  await band("fora", "Delta", "ws2", [{ name: "Gemma", role: "Trompeta", instruments: ["Trompeta"], perms: { songs: false, setlists: false, riders: false } }], []);
  await band("alie", "Èpsilon", "ws2", [{ name: "Algú", role: "" }], []);
  await db.query(`insert into profiles (clerk_user_id, role, name, username, workspace_id, agency_owner, view_all_groups, assigned_band_ids) values
    ('gemma', 'manager', 'Gemma Prova', 'gemma', 'ws', true, true, '[]'), ('nomes', 'manager', 'Només Beta', 'nomes', 'ws', false, false, '["agencia"]'), ('music', 'artist', 'Algú', 'music', null, false, true, '[]'), ('ningu', 'artist', 'Ningú', 'ningu', null, false, true, '[]')`);
  await db.query("insert into band_members (band_id, clerk_user_id, member_name) values ('fora', 'gemma', 'Gemma'), ('alie', 'music', 'Algú')");
  await db.query("insert into concerts (id, workspace_id, band_id, band_name, date) values ('b1', 'ws', 'toca', 'Alfa', '2027-01-01'), ('b2', 'ws2', 'fora', 'Delta', '2027-01-01'), ('b3', 'ws2', 'alie', 'Èpsilon', '2027-01-01')");
});
const mine = async (who) => { actAs(who); return getMyGroups(await getProfile()); };
const went = async (run) => { try { await run(); return ""; } catch (e) { return e.message.replace("redirect ", ""); } };

test("els grups de l'agència i els de fora, junts, i es distingeix on es toca", async () => {
  const groups = await mine("gemma");
  assert.deepEqual(groups.map((g) => [g.id, g.area, g.mine]), [["toca", "manager", true], ["agencia", "manager", false], ["fora", "artist", true], ["tecnica", "manager", true]]);
  assert.equal(groups.find((g) => g.id === "toca").role, "Baix");
  assert.equal(groups.find((g) => g.id === "tecnica").role, "Tècnica de so");
});

test("ningú no veu cap grup que abans no veiés", async () => {
  for (const who of ["gemma", "nomes", "music", "ningu"]) {
    const groups = (await mine(who)).map((g) => g.id).sort(), p = await getProfile();
    const before = new Set([...(p.role === "manager" ? await getBands("ws") : []), ...(await getArtistBands(who))].map((b) => b.id));
    assert.deepEqual(groups, [...before].sort(), who);
  }
  assert.deepEqual((await mine("nomes")).map((g) => g.id), ["agencia"]);
  assert.deepEqual(await mine("ningu"), []);
});

test("ser-hi com a mànager automàtic no és formar-ne part; vinculat, sí", () => {
  const band = { members: [], crew: [{ name: "Gemma Prova", role: "Booking" }] };
  assert.equal(partIn(band, "gemma prova", "", ["Booking"]), null);
  assert.deepEqual(partIn(band, "Gemma Prova"), { role: "Booking" });
  assert.deepEqual(partIn(band, "Gemma Prova", "Gemma Prova", ["Booking"]), { role: "Booking" });
});

test("les pestanyes són les dels permisos de cada grup", async () => {
  const groups = await mine("gemma"), keys = (id) => mainTabs(groups.find((g) => g.id === id)).map((t) => t.key).join(" ");
  assert.equal(keys("toca"), "inici esdeveniments cancons equip recursos estadistiques");
  assert.equal(keys("fora"), "inici esdeveniments equip recursos estadistiques");
  assert.equal(mainTabs(null).map((t) => t.key).join(" "), "esdeveniments estadistiques");
  assert.deepEqual(mainTabs(groups[0]).map((t) => t.href), ["/inici", "/esdeveniments", "/cancons", "/equip", "/documents", "/estadistiques"]);
});

test("en canviar de grup es queda a la mateixa pestanya, o va a l'Inici si no hi és", async () => {
  const groups = await mine("gemma"), by = (id) => groups.find((g) => g.id === id);
  assert.equal(hrefIn(by("agencia"), "cancons"), "/cancons");
  assert.equal(hrefIn(by("fora"), "cancons"), "/inici");
  assert.equal(hrefIn(by("fora"), "esdeveniments"), "/esdeveniments");
  assert.equal(hrefIn(null, "equip"), "/esdeveniments");
  assert.equal(hrefIn(by("toca"), null), "/inici");
});

test("quina pestanya hi ha oberta", () => {
  const at = { "/inici": "inici", "/esdeveniments": "esdeveniments", "/rutes": "esdeveniments", "/esdeveniments/x": "esdeveniments", "/xarxes": "inici", "/cancons": "cancons", "/equip": "equip", "/equip/suplents": "equip", "/estadistiques": "estadistiques",
    "/documents": "recursos", "/documents/riders": "recursos", "/documents/vehicles": "recursos", "/documents/contactes": "recursos", "/documents/fotos-11aa22": "recursos", "/documents/contactes/tots": "recursos",
    "/configuracio": "inici", "/configuracio/permisos": "inici", "/agencia": null, "/perfil": null, "/biblioteca": null };
  for (const [path, tab] of Object.entries(at)) assert.equal(tabAt(path), tab, path);
});

test("s'entra a l'últim grup i, si ja no hi és, al primer on es toca", async () => {
  const groups = await mine("gemma");
  assert.equal(entryGroup(groups, "fora", "toca").id, "fora");
  assert.equal(entryGroup(groups, "", "agencia").id, "agencia");
  assert.equal(entryGroup(groups, "esborrat", "tambe").id, "toca");
  assert.equal(entryGroup([], "x", "y"), null);
  assert.equal(currentGroup(groups, "alie"), "");
  assert.equal(currentGroup(groups.slice(0, 1), ""), "toca");
});

test("cada cosa té una sola adreça, i la versió que toca la decideix el grup, mai la de gestor d'un grup d'altri", async () => {
  await mine("gemma");
  const area = async (id) => eventArea(await getProfile(), id), here = async (cookie) => { globalThis.__testCookie = cookie; try { const { bandId, area } = await scopeHere(await getProfile()); return bandId + " " + area; } finally { globalThis.__testCookie = undefined; } };
  assert.deepEqual(await Promise.all(["b1", "b2", "b3"].map(area)), ["manager", "artist", "artist"]);
  assert.deepEqual([await here("toca"), await here("fora"), await here("alie"), await here("")], ["toca manager", "fora artist", " manager", " manager"]);
  assert.equal(await ownGroup("alie"), "");
  assert.equal(await ownGroup("fora"), "fora");
  actAs("music");
  assert.equal(await area("b1"), "artist");
  assert.equal(await here(""), "alie artist");
  // Qui només veu alguns grups de l'agència: dels altres, mai la pantalla de gestor.
  actAs("nomes");
  assert.deepEqual([await area("b1"), await here("toca")], ["artist", "agencia manager"]);
});

test("un músic crea la seva agència sense perdre cap grup, i només una", async () => {
  await db.query("insert into files (id, name, mime, size) values ('foto', 'foto', 'image/png', 1) on conflict do nothing");
  await db.query("update profiles set photo_file_id='foto' where clerk_user_id='music'");
  assert.deepEqual((await mine("music")).map((g) => [g.id, g.area]), [["alie", "artist"]]);
  assert.equal((await createAgencyAction({ name: "  " })).ok, false);
  assert.deepEqual(await createAgencyAction({ name: "Agència nova", role: "Booking", logo: "javascript:x" }), { ok: true, invites: [] });
  const p = (await db.query("select role, workspace_id, agency_owner, agency_role from profiles where clerk_user_id='music'")).rows[0];
  assert.deepEqual([p.role, p.agency_owner, p.agency_role], ["manager", true, "Booking"]);
  assert.ok(!["ws", "ws2", "ws_legacy"].includes(p.workspace_id));
  const ws = (await db.query("select name, logo from workspaces where id=$1", [p.workspace_id])).rows[0];
  assert.deepEqual(ws, { name: "Agència nova", logo: "" });
  assert.equal((await db.query("select photo_file_id from person_profiles where workspace_id=$1 and clerk_user_id='music'", [p.workspace_id])).rows[0].photo_file_id, "foto");
  assert.equal((await db.query("select count(*)::int as n from band_members where clerk_user_id='music'")).rows[0].n, 1);
  // Ni la segona vegada ni qui ja en té una: no es crea res.
  const before = (await db.query("select count(*)::int as n from workspaces")).rows[0].n;
  assert.equal((await createAgencyAction({ name: "Una altra" })).ok, false);
  actAs("nomes");
  assert.equal((await createAgencyAction({ name: "Una altra" })).ok, false);
  assert.equal((await db.query("select workspace_id, agency_owner from profiles where clerk_user_id='nomes'")).rows[0].agency_owner, false);
  assert.equal((await db.query("select count(*)::int as n from workspaces")).rows[0].n, before);
});

test("els enllaços antics porten a les pestanyes, i mai a un grup d'altri", async () => {
  const material = (id) => went(() => MaterialPage({ params: Promise.resolve({ bandId: id }) }));
  actAs("gemma");
  assert.equal(await material("toca"), "/cancons?grup=toca");
  assert.equal(await material("fora"), "/inici?grup=fora");
  assert.equal(await material("alie"), "notFound");
  // Una adreça amb ?grup=: el d'altri no hi és; un de seu, s'obre. Sense cap grup triat, als esdeveniments.
  const place = (grup) => went(() => GroupPlace({ search: Promise.resolve({ grup }) }));
  assert.deepEqual([await place("alie"), await place("fora"), await place(undefined)], ["notFound", "", "/esdeveniments"]);
});

test("la facturació del mes: les factures fetes i, dels altres bolos, l'import amb IVA", () => {
  const c = (id, date, status, amount) => ({ id, date, status, amount });
  const concerts = [c("a", "2027-01-05", "confirmat", 1000), c("b", "2027-01-20", "reservat", 200), c("x", "2027-01-21", "cancel·lat", 900), c("f", "2027-01-22", "confirmat", 500), c("d", "2027-02-01", "confirmat", 700)];
  assert.equal(monthBilling(concerts, [{ concertId: "f", amount: 550 }, { concertId: "d", amount: 800 }, { concertId: "esborrat", amount: 99 }], "2027-01"), 1210 + 242 + 550);
  assert.equal(monthBilling([], [], "2027-01"), 0);
});

// ---- «Tots els grups» (bloc 4) ----

const { default: EventsPage } = await load("app/(app)/esdeveniments/page.tsx");
// La pàgina tria la versió (gestor o músic), i la versió en porta les dades.
const open = async () => { const view = await EventsPage({ searchParams: Promise.resolve({ full: "1" }) }), { props } = await view.type(view.props); return { ...props, version: view.type.name }; };
const ids = (list) => list.map((x) => x.id).sort();

test("«Tots els grups» d'un gestor porta també els de fora, amb el que hi pot veure i fer com a músic", async () => {
  await db.query("update concerts set amount=900");
  await db.query(`insert into concerts (id, workspace_id, band_id, band_name, date, kind, invited) values ('b4', 'ws2', 'fora', 'Delta', '2027-01-02', 'assaig', '["Un altre"]')`);
  actAs("gemma");
  const p = await open();
  assert.equal(p.selectedBandId, "");
  assert.deepEqual(ids(p.bands), ["agencia", "fora", "tecnica", "toca"]);
  assert.deepEqual(ids(p.concerts), ["b1", "b2"]); // ni els d'altri (b3) ni on no està convocada (b4)
  assert.equal(p.concerts.find((c) => c.id === "b1").amount, 900);
  assert.ok(!p.concerts.find((c) => c.id === "b2").amount);
  assert.deepEqual(p.rights.toca, { area: "manager", events: true, admin: true });
  assert.deepEqual(p.rights.fora, { area: "artist", events: false, admin: false });
  assert.equal(p.rights.alie, undefined);
  assert.equal(p.myNames.fora, "Gemma");
});

test("«Tots els grups» és una sola pantalla: la que toca a cadascú", async () => {
  actAs("gemma");
  assert.equal((await open()).version, "ManagerEvents");
  actAs("nomes"); // un sol grup, de l'agència
  assert.equal((await open()).selectedBandId, "agencia");
  actAs("music");
  const p = await open();
  assert.equal(p.version, "MemberEvents");
  assert.deepEqual([p.selectedBandId, ids(p.concerts)], ["alie", ["b3"]]);
  // Un gestor d'agència amb un sol grup, i de fora: hi entra com a músic.
  await db.query("delete from bands where workspace_id='ws'");
  actAs("gemma");
  const q = await open();
  assert.deepEqual([q.version, q.selectedBandId], ["MemberEvents", "fora"]);
});

test("a cada grup, els permisos que hi té: crear, i els bolos només si n'és admin", async () => {
  const perms = (p) => JSON.stringify([{ name: "Algú", role: "Veu", perms: p }]);
  await db.query("update bands set members=$1 where id='alie'", [perms({ events: true })]);
  await db.query("update bands set members=$1 where id='fora'", [perms({ admin: true })]);
  await db.query("insert into band_members (band_id, clerk_user_id, member_name) values ('fora', 'music', 'Algú')");
  actAs("music");
  const { rights, bands, selectedBandId } = await open();
  assert.equal(selectedBandId, "");
  assert.deepEqual(ids(bands), ["alie", "fora"]);
  assert.deepEqual([rights.alie.events, rights.alie.admin, rights.fora.events, rights.fora.admin], [true, false, true, true]);
});

test("lliscant de costat es va a la pestanya del costat, només des de la portada de cadascuna", async () => {
  const { rootTab, countComing, sumComing } = await load("lib/my-groups.ts");
  const [g] = (await mine("gemma")).filter((x) => x.id === "toca"), tabs = mainTabs(g), at = (path) => rootTab(tabs, path)?.key;
  assert.deepEqual(tabs.filter((t) => !t.soon).map((t) => t.key).slice(0, 3), ["inici", "esdeveniments", "cancons"]);
  for (const [path, tab] of [["/inici", "inici"], ["/esdeveniments", "esdeveniments"], ["/cancons", "cancons"], ["/documents", "recursos"]]) assert.equal(at(path), tab);
  for (const path of ["/configuracio/dades", "/documents/riders", "/documents/fotos-11aa22", "/perfil", "/esdeveniments/x", "/equip/suplents"]) assert.equal(at(path), undefined, path);
  assert.deepEqual(countComing([{ date: "2099-01-01", time: "" }, { kind: "assaig", date: "2099-01-01", time: "" }, { kind: "assaig", date: "2020-01-01", time: "" }]), { bolo: 1, assaig: 1 });
  assert.deepEqual(sumComing([{ coming: { bolo: 1 } }, { coming: { bolo: 2, premsa: 1 } }, {}]), { bolo: 3, premsa: 1 });
});

test("al menú de grups, un músic només hi compta els esdeveniments on està convocat", async () => {
  await db.query(`insert into concerts (id, workspace_id, band_id, band_name, date, kind, invited, convocatoria_excluded, status) values
    ('c1', 'ws2', 'alie', 'E', '2099-01-01', 'bolo', '[]', '{}', 'confirmat'), ('c2', 'ws2', 'alie', 'E', '2099-01-02', 'bolo', '[]', '{"Algú": true}', 'confirmat'),
    ('c3', 'ws2', 'alie', 'E', '2099-01-03', 'assaig', '["Altri"]', '{}', 'confirmat'), ('c4', 'ws2', 'alie', 'E', '2099-01-04', 'assaig', '["Algú"]', '{}', 'confirmat'),
    ('c5', 'ws2', 'alie', 'E', '2099-01-05', 'premsa', '[]', '{}', 'cancel·lat'), ('c6', 'ws', 'agencia', 'B', '2099-01-05', 'reunio', '["Altri"]', '{}', 'confirmat')`);
  await db.query("update bands set members = '[{\"name\":\"Algú\",\"role\":\"\",\"perms\":{\"seeAllEvents\":false}}]' where id='alie'");
  await db.query("delete from concerts where id='b3'");
  assert.deepEqual((await mine("music"))[0].coming, { bolo: 1, assaig: 1 });
  assert.equal((await mine("nomes"))[0].coming.reunio, 1); // qui el gestiona els hi veu tots
});

test("la finestra de funcions de crew les porta totes, una sola vegada", async () => {
  const { CREW_FAMILIES, CREW_ROLES } = await load("lib/crewRoles.tsx");
  assert.deepEqual(CREW_FAMILIES.flatMap((f) => f.items).sort(), CREW_ROLES.map((r) => r.name).sort());
});

test("un esdeveniment que es repeteix: els dies que es creen són els que s'anuncien", async () => {
  const { repeatDates } = await load("lib/repeat.ts");
  assert.deepEqual(repeatDates("2026-12-30", { freq: "cap", count: 4 }), ["2026-12-30"]);
  assert.deepEqual(repeatDates("2026-12-30", { freq: "setmanal", count: 3 }), ["2026-12-30", "2027-01-06", "2027-01-13"]);
  assert.deepEqual(repeatDates("2026-12-30", { freq: "quinzenal", count: 2 }), ["2026-12-30", "2027-01-13"]);
  assert.deepEqual(repeatDates("2026-12-30", { freq: "mensual", count: 2 }), ["2026-12-30", "2027-01-30"]);
  assert.equal(repeatDates("2026-12-30", { freq: "setmanal", count: 99 }).length, 30);
});
