// La nova estructura: quins grups té cadascú, com es distingeixen i quines
// pestanyes hi veu (tot amb gent i grups inventats).
import test, { before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { actAs, freshDb, load } from "./support/app.mjs";

const { getMyGroups, ownGroup, toEventArea, toGroupArea } = await load("lib/my-groups-data.ts");
const { currentGroup, entryGroup, hrefIn, mainTabs, partIn, tabAt } = await load("lib/my-groups.ts");
const { getProfile } = await load("lib/current-user.ts");
const { getBands } = await load("lib/data.ts");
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
  const groups = await mine("gemma"), keys = (id) => mainTabs(groups.find((g) => g.id === id), "manager").map((t) => t.key).join(" ");
  assert.equal(keys("toca"), "inici esdeveniments cancons equip recursos estadistiques");
  assert.equal(keys("fora"), "inici esdeveniments equip estadistiques");
  assert.equal(mainTabs(null, "manager").map((t) => t.key).join(" "), "esdeveniments estadistiques");
  assert.equal(mainTabs(groups.find((g) => g.id === "fora"), "manager")[1].href, "/artista/concerts");
});

test("en canviar de grup es queda a la mateixa pestanya, o va a l'Inici si no hi és", async () => {
  const groups = await mine("gemma"), by = (id) => groups.find((g) => g.id === id);
  assert.equal(hrefIn(by("agencia"), "manager", "cancons"), "/grup?tab=cancons");
  assert.equal(hrefIn(by("fora"), "manager", "cancons"), "/artista/grup");
  assert.equal(hrefIn(by("fora"), "manager", "esdeveniments"), "/artista/concerts");
  assert.equal(hrefIn(null, "manager", "equip"), "/concerts");
  assert.equal(hrefIn(by("toca"), "manager", null), "/grup");
});

test("quina pestanya hi ha oberta", () => {
  const at = { "/grup": "inici", "/artista/concerts": "esdeveniments", "/artista/rutes": "esdeveniments", "/concerts/x": "esdeveniments", "/grup/xarxes": "inici", "/agencia": null, "/grups": null, "/artista/biblioteca": null };
  for (const [path, tab] of Object.entries(at)) assert.equal(tabAt(path, null), tab, path);
  assert.equal(tabAt("/artista/grup", "contactes"), "recursos");
  assert.equal(tabAt("/grup", "permisos"), "inici");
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

test("un enllaç o un grup de l'altra àrea porta a la pantalla que toca, i mai a un grup d'altri", async () => {
  await mine("gemma");
  const p = await getProfile();
  assert.equal(await went(() => toEventArea("b2", "manager")), "/artista/concerts/b2");
  assert.equal(await went(() => toEventArea("b1", "artist")), "/concerts/b1");
  assert.equal(await went(() => toEventArea("b1", "manager")), "");
  assert.equal(await went(() => toEventArea("b3", "manager")), "");
  assert.equal(await went(() => toGroupArea(p, "fora", [{ id: "toca" }], "manager", "/grup")), "/artista/grup");
  assert.equal(await went(() => toGroupArea(p, "toca", [{ id: "toca" }], "artist", "/grup")), "");
  assert.equal(await went(() => toGroupArea(p, "", [], "manager", "/grup")), "");
  assert.equal(await ownGroup("alie"), "");
  assert.equal(await ownGroup("fora"), "fora");
  actAs("music");
  assert.equal(await went(() => toEventArea("b1", "artist")), "");
});
