// La nova estructura: quins grups té cadascú, com es distingeixen i quines
// pestanyes hi veu (tot amb gent i grups inventats).
import test, { before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { actAs, freshDb, load } from "./support/app.mjs";

const { eventArea, getMyGroups, ownGroup, scopeHere } = await load("lib/my-groups-data.ts");
const { allComing, byActivity, currentGroup, entryGroup, hrefIn, mainTabs, partIn, tabAt } = await load("lib/my-groups.ts");
const { getProfile } = await load("lib/current-user.ts");
const { getBands } = await load("lib/data.ts");
const { monthBilling } = await load("lib/month-billing.ts");
const { createAgencyAction } = await load("app/(artist)/actions.ts");
const { default: MaterialPage } = await load("app/(app)/material/[bandId]/page.tsx");
const { GroupPlace } = await load("app/(app)/(grup)/place.tsx");
const { generateMetadata: settingsTitle } = await load("app/(app)/(grup)/configuracio/[[...part]]/page.tsx");
const { default: PlanPage } = await load("app/(app)/configuracio/pla/page.tsx");
const { default: GroupsPage } = await load("app/(app)/grups/page.tsx");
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
  assert.deepEqual(["toca", "tecnica", "agencia"].map((id) => groups.find((g) => g.id === id).does), [[{ name: "Baix", crew: false }], [{ name: "Tècnica de so", crew: true }], []]);
});

test("els grups van pel que tenen per fer: primer els que en tenen més; els cancel·lats i els passats no compten", async () => {
  const add = (id, band, date, status = "confirmat") => db.query("insert into concerts (id, workspace_id, band_id, band_name, date, status) values ($1, 'ws', $2, 'X', $3, $4)", [id, band, date, status]);
  await add("n1", "tecnica", "2099-01-01"); await add("n2", "tecnica", "2099-01-02"); await add("n3", "agencia", "2099-01-01");
  await add("n4", "toca", "2099-01-01", "cancel·lat"); await add("n5", "toca", "2020-01-01");
  const groups = await mine("gemma");
  assert.deepEqual(groups.map((g) => [g.id, allComing(g)]), [["tecnica", 2], ["agencia", 1], ["toca", 0], ["fora", 0]]);
  assert.deepEqual(byActivity([]), []);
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
  assert.deepEqual(partIn(band, "Gemma Prova"), [{ name: "Booking", crew: true }]);
  assert.deepEqual(partIn(band, "Gemma Prova", "Gemma Prova", ["Booking"]), [{ name: "Booking", crew: true }]);
});

test("les pestanyes són les dels permisos de cada grup", async () => {
  const groups = await mine("gemma"), keys = (id) => mainTabs(groups.find((g) => g.id === id)).map((t) => t.key).join(" ");
  assert.equal(keys("toca"), "inici esdeveniments cancons equip recursos estadistiques");
  assert.equal(keys("fora"), "inici esdeveniments equip recursos estadistiques");
  assert.equal(mainTabs(null).map((t) => t.key).join(" "), "esdeveniments estadistiques");
  assert.equal(mainTabs("agencia").map((t) => t.key).join(" "), "inici esdeveniments cancons equip recursos estadistiques");
  assert.deepEqual(mainTabs(groups[0]).map((t) => t.href), ["/inici", "/esdeveniments", "/cancons", "/equip", "/documents", "/estadistiques"]);
});

test("en canviar de grup es queda a la mateixa pestanya, o va a l'Inici si no hi és", async () => {
  const groups = await mine("gemma"), by = (id) => groups.find((g) => g.id === id);
  assert.equal(hrefIn(by("agencia"), "cancons"), "/cancons");
  assert.equal(hrefIn(by("fora"), "cancons"), "/inici");
  assert.equal(hrefIn(by("fora"), "esdeveniments"), "/esdeveniments");
  assert.equal(hrefIn(null, "equip"), "/esdeveniments");
  assert.deepEqual([hrefIn("agencia", "equip"), hrefIn("agencia", null)], ["/equip", "/inici"]);
  assert.equal(hrefIn(by("toca"), null), "/inici");
});

test("quina pestanya hi ha oberta", () => {
  const at = { "/inici": "inici", "/esdeveniments": "esdeveniments", "/rutes": "esdeveniments", "/esdeveniments/x": "esdeveniments", "/xarxes": "inici", "/cancons": "cancons", "/equip": "equip", "/equip/suplents": "equip", "/estadistiques": "estadistiques",
    "/documents": "recursos", "/documents/riders": "recursos", "/documents/vehicles": "recursos", "/documents/contactes": "recursos", "/documents/fotos-11aa22": "recursos", "/documents/contactes/tots": "recursos",
    "/configuracio": "inici", "/configuracio/permisos": "inici", "/configuracio/pla": "inici", "/grups": "inici", "/perfil": null, "/biblioteca": null };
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
  // Amb agència, «Tots els grups» és un lloc més, encara que només hi hagi un grup o cap.
  assert.equal(currentGroup(groups.slice(0, 1), "", true), "");
  assert.equal(currentGroup(groups.slice(0, 1), "toca", true), "toca");
  assert.equal(entryGroup(groups, "", "toca", true), "agencia");
  assert.equal(entryGroup(groups, "fora", "toca", true).id, "fora");
  assert.equal(entryGroup(groups, undefined, "", true).id, "toca", "qui no ha triat mai res hi entra com sempre");
  assert.equal(entryGroup([], undefined, "", true), "agencia");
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
  assert.deepEqual([await area("b1"), await here("toca"), await here("agencia")], ["artist", " manager", "agencia manager"]);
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
  // Una adreça amb ?grup=: el d'altri no hi és; un de seu, s'obre. Sense cap grup triat, l'agència.
  const place = (grup) => went(() => GroupPlace({ search: Promise.resolve({ grup, ajuda: "x" }) }));
  assert.deepEqual([await place("alie"), await place("fora"), await place(undefined), await place("tots")], ["notFound", "", "", ""]);
  // Qui no en té no en veu res, ni amb l'adreça: ni «Tots els grups», ni els Grups, ni el pla.
  await db.query("insert into band_members (band_id, clerk_user_id, member_name) values ('fora', 'music', 'Algú')");
  actAs("music");
  assert.deepEqual([await place("tots"), await place(undefined), await place("fora")], ["notFound", "/esdeveniments?ajuda=x", ""]);
  assert.deepEqual([await went(() => GroupsPage()), await went(() => PlanPage({ searchParams: Promise.resolve({}) }))], ["/inici", "notFound"]);
});

test("una adreça de l'agència amb un grup triat hi passa, i la tornada de Stripe no es perd", async () => {
  actAs("gemma");
  const at = async (cookie, run) => { globalThis.__testCookie = cookie; try { return await run(); } finally { globalThis.__testCookie = undefined; } };
  const plan = (q) => PlanPage({ searchParams: Promise.resolve(q) }), parts = (el) => [].concat(el.props.children ?? el);
  const on = parts(await at("toca", () => plan({ billing: "ok" })));
  assert.deepEqual([on.length, on[0].props], [1, { id: "" }], "amb un grup triat, només el canvi a l'agència");
  const [, view] = parts(await at(undefined, () => plan({ billing: "ok" })));
  assert.deepEqual([view.props.notice, view.props.owner, view.props.name], ["ok", true, "Agència de prova"]);
  const groups = parts(await at("toca", () => GroupsPage()));
  assert.deepEqual([groups.length, groups[0].props], [1, { id: "" }]);
  const [, list] = parts(await GroupsPage());
  assert.deepEqual(list.props.groups.map((g) => g.id), ["toca", "agencia", "tecnica"], "el de fora no és de l'agència");
});

test("a l'agència, cadascú només hi veu els grups que porta", async () => {
  const view = async (name) => (await (await load(`app/(app)/agencia/${name}.tsx`)).default()).props;
  await db.query("insert into contacts (id, workspace_id, name) values ('k1', 'ws', 'Algú de Beta') on conflict do nothing");
  await db.query("update profiles set assigned_band_ids='[\"agencia\",\"toca\"]' where clerk_user_id='nomes'");
  await db.query("insert into profiles (clerk_user_id, role, name, username, workspace_id, agency_owner, view_all_groups, assigned_band_ids) values ('dos', 'manager', 'Duna Prova', 'dos', 'ws', false, false, '[\"toca\",\"tecnica\"]')");
  const ids = (l) => l.map((x) => x.id).sort();
  actAs("gemma");
  const home = await view("Home"), docs = await view("Docs"), team = await view("Team");
  assert.deepEqual([ids(home.groups), ids(home.bands), ids(home.concerts)], [["agencia", "tecnica", "toca"], ["agencia", "tecnica", "toca"], ["b1"]], "res dels grups de fora");
  assert.deepEqual([ids(docs.bands), Object.keys(docs.drives).sort(), docs.canCreate], [["agencia", "tecnica", "toca"], ["agencia", "tecnica", "toca"], home.canCreate]);
  assert.deepEqual([team.owner, team.members.map((m) => [m.clerkUserId, m.assignedBandIds, m.others])], [true, [["gemma", [], false], ["nomes", ["agencia", "toca"], false], ["dos", ["toca", "tecnica"], false]]]);
  actAs("nomes");
  const h = await view("Home"), d = await view("Docs"), t = await view("Team"), c = await view("Contacts");
  assert.deepEqual([ids(h.groups), ids(h.bands), ids(h.concerts)], [["agencia", "toca"], ["agencia", "toca"], ["b1"]]);
  assert.deepEqual([ids(d.bands), Object.keys(d.drives).sort(), Object.keys(d.riders || {}).filter((id) => id === "tecnica")], [["agencia", "toca"], ["agencia", "toca"], []]);
  assert.deepEqual([ids(c.bands), Object.keys(c.of).sort()], [["agencia", "toca"], ["agencia", "toca"]]);
  assert.deepEqual(t.members.find((m) => m.clerkUserId === "dos"), { ...t.members.find((m) => m.clerkUserId === "dos"), assignedBandIds: ["toca"], others: true }, "que n'hi ha més, sense dir quins");
  assert.equal(t.owner, false);
  // Un músic no hi entra de cap manera.
  actAs("music");
  for (const name of ["Home", "Docs", "Team", "Contacts", "Settings"]) assert.match(await went(() => view(name)), /^(\/|notFound)/, name);
});

test("qui només porta alguns grups de l'agència no arriba als altres ni amb l'adreça, ni a mirar ni a tocar", async () => {
  const { requireBandAccess } = await load("lib/band-access.ts"), base = await load("app/(app)/base-de-dades/actions.ts"), { profileFor } = await load("lib/person-profile.ts"), { saveConcertAction, importConcertRowsAction } = await load("app/(app)/concerts/actions.ts");
  const { saveRiderAction } = await load("app/(app)/grup/material-actions.ts"), { GET } = await load("app/api/file/[id]/route.ts");
  const page = async (path, params, searchParams = {}) => went(async () => { await (await load(`app/${path}/page.tsx`)).default({ params: Promise.resolve(params), searchParams: Promise.resolve(searchParams) }); });
  for (const t of ["riders", "setlists", "songs", "files", "transactions"]) await db.query("delete from " + t);
  for (const b of ["toca", "agencia"]) {
    await db.query("insert into riders (id, workspace_id, band_id, name, public_token) values ($1, 'ws', $2, 'Rider', $1)", [b + "_rider", b]);
    await db.query("insert into songs (id, workspace_id, band_id, title) values ($1, 'ws', $2, 'Cançó')", [b + "_canco", b]);
    await db.query("insert into setlists (id, workspace_id, band_id, name, songs, public_token) values ($1, 'ws', $2, 'Setlist', '[]', $1)", ["sl" + b, b]);
    await db.query("insert into concerts (id, workspace_id, band_id, band_name, date, city) values ($1, 'ws', $2, $2, $3, 'Olot')", ["cc" + b, b, b === "toca" ? "2099-03-01" : "2099-03-02"]);
    await db.query("insert into files (id, workspace_id, band_id, name, mime, size) values ($1, 'ws', $2, 'f', 'application/pdf', 1), ($3, 'ws', null, 'tiquet', 'application/pdf', 1)", ["fl" + b, b, "rb" + b]);
    await db.query("insert into transactions (id, workspace_id, kind, category, amount, tdate, concert_id, receipt_file_id) values ($1, 'ws', 'despesa', 'Dietes', 10, '2099-03-01', $2, $3)", ["tx" + b, "cc" + b, "rb" + b]);
  }
  const reach = async (b) => ({
    rider: await page("rider/[riderId]", { riderId: b + "_rider" }), song: await page("canco/[songId]", { songId: b + "_canco" }), set: await page("mode-escenari/[setlistId]", { setlistId: "sl" + b }), stage: await page("mode-escenari/song/[songId]", { songId: b + "_canco" }),
    files: await Promise.all(["fl", "rb"].map(async (k) => (await GET(new Request("http://x/api/file/" + k + b), { params: Promise.resolve({ id: k + b }) }).catch(() => ({ status: 200 }))).status)), // el fitxer no té res a dins: si hi arriba, peta
    save: await went(() => saveRiderAction({ id: b + "_rider", bandId: b, name: "Canviat", content: {} })), access: await went(() => requireBandAccess(b)),
  });
  const all = { rider: "", song: "", set: "", stage: "", files: [200, 200], save: "", access: "" };
  actAs("gemma");
  assert.deepEqual(await reach("toca"), all);
  actAs("nomes");
  assert.deepEqual(await reach("agencia"), all);
  const no = await reach("toca");
  assert.deepEqual([no.rider, no.song, no.set, no.stage, no.files], ["notFound", "notFound", "notFound", "notFound", [403, 403]]);
  assert.ok(no.save && no.access, "ni desar-hi");
  // Les accions que no pregunten pel grup.
  await base.updateConcertFieldAction("cctoca", "city", "Vic"); await base.updateBandFieldAction("toca", "name", "Un altre nom"); await base.cycleConcertStatusAction("cctoca");
  await base.updateConcertFieldAction("ccagencia", "city", "Vic");
  const city = async (id) => (await db.query("select city, status from concerts where id=$1", [id])).rows[0];
  assert.deepEqual([(await city("cctoca")).city, (await city("ccagencia")).city, (await db.query("select name from bands where id='toca'")).rows[0].name], ["Olot", "Vic", "Alfa"]);
  const was = (await db.query("select count(*)::int as n from concerts")).rows[0].n;
  await assert.rejects(saveConcertAction({ bandName: "Alfa", date: "2099-04-01", city: "Olot", venue: "", amount: 0 }));
  assert.match((await importConcertRowsAction([{ date: "2099-04-01", band: "Alfa", status: "confirmat" }])).errors[0], /no portes cap grup/);
  assert.equal((await db.query("select count(*)::int as n from concerts")).rows[0].n, was);
  // El perfil d'algú: els bolos i les cançons dels altres grups no hi surten.
  await db.query("insert into person_profiles (id, workspace_id, person_name, clerk_user_id) values ('pp', 'ws', 'Gemma Prova', null)");
  const seen = async (who) => { actAs(who); return (await profileFor("pp", await getProfile())).data; };
  const full = await seen("gemma"), some = await seen("nomes");
  assert.ok(full.concerts.some((c) => c.bandId === "toca") && full.songs.length, "qui els porta tots, com sempre");
  assert.deepEqual([some.concerts.filter((c) => c.bandId === "toca"), some.songs.filter((s) => s.bandId === "toca"), some.busyDays["2099-03-01"]], [[], [], full.busyDays["2099-03-01"] && "Ocupat"]);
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

test("«Tots els grups» d'un gestor són els de l'agència; els de fora es veuen entrant-hi", async () => {
  await db.query("update concerts set amount=900");
  await db.query(`insert into concerts (id, workspace_id, band_id, band_name, date, kind, invited) values ('b4', 'ws2', 'fora', 'Delta', '2027-01-02', 'assaig', '["Un altre"]')`);
  actAs("gemma");
  const p = await open();
  assert.equal(p.selectedBandId, "");
  assert.deepEqual(ids(p.bands), ["agencia", "tecnica", "toca"]);
  assert.deepEqual(ids(p.concerts), ["b1"]);
  assert.equal(p.concerts[0].amount, 900);
  assert.deepEqual(p.rights.toca, { area: "manager", events: true, admin: true });
  assert.equal(p.rights.alie, undefined);
  globalThis.__testCookie = "fora";
  const o = await open().finally(() => { globalThis.__testCookie = undefined; });
  assert.deepEqual([o.version, o.selectedBandId, ids(o.concerts)], ["MemberEvents", "fora", ["b2"]], "com a músic, i sense on no està convocada (b4)");
  assert.ok(!o.concerts[0].amount);
});

test("«Tots els grups» és una sola pantalla: la que toca a cadascú", async () => {
  actAs("gemma");
  assert.equal((await open()).version, "ManagerEvents");
  actAs("nomes"); // un sol grup, de l'agència: «Tots els grups» és l'agència
  const n = await open();
  assert.deepEqual([n.version, n.selectedBandId, ids(n.bands)], ["ManagerEvents", "", ["agencia"]]);
  actAs("music");
  const p = await open();
  assert.equal(p.version, "MemberEvents");
  assert.deepEqual([p.selectedBandId, ids(p.concerts)], ["alie", ["b3"]]);
  // Una agència sense cap grup, de qui toca en un de fora: és buida, i el de fora hi és si es tria.
  await db.query("delete from bands where workspace_id='ws'");
  actAs("gemma");
  const q = await open();
  assert.deepEqual([q.version, q.selectedBandId, ids(q.bands)], ["ManagerEvents", "", []]);
});

test("la finestra diu de qui és la configuració: de l'agència o del grup", async () => {
  await mine("gemma");
  const title = async (cookie, part) => { globalThis.__testCookie = cookie; try { return (await settingsTitle({ params: Promise.resolve({ part }) })).title; } finally { globalThis.__testCookie = undefined; } };
  assert.equal(await title(""), "Configuració de l'agència");
  assert.equal(await title("", ["dades"]), "Nom i logo");
  assert.equal(await title("toca"), "Configuració del grup");
  assert.equal(await title("toca", ["dades"]), "Dades del grup");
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
