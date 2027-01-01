// Un esdeveniment ocult: només el veuen el gestor, els admins i qui té «Editar
// esdeveniments»; per a la resta del grup no hi és enlloc (tot amb gent i bolos inventats).
import test, { before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { actAs, freshDb, load } from "./support/app.mjs";

const { saveRouteSheetAction, setConcertHiddenAction } = await load("app/(app)/concerts/actions.ts");
const { publishBackupSearchAction, setMyAttendanceAction } = await load("app/(artist)/actions.ts");
const { getArtistConcertsFull, getOpenBackupSearches } = await load("lib/artist-data.ts");
const { requireConcertAccess } = await load("lib/band-access.ts");
const { getMyGroups } = await load("lib/my-groups-data.ts");
const { getProfile } = await load("lib/current-user.ts");
const { currentSearchWho, searchAll } = await load("lib/search.ts");
const { resolveAttendanceLink } = await load("lib/attendance-link.ts");
const { eventFor } = await load("lib/mcp/access.ts");
const { getBandTrips } = await load("lib/trips-data.ts");
const { getEventData } = await load("lib/event-data.ts");
const ics = await load("app/api/ics/[token]/route.ts");
const open = await load("app/api/public-events/[token]/route.ts");

const NOM = { admin: "Prova admin", edita: "Prova edita", tot: "Prova tot", res: "Prova res" };
const PERMS = { admin: { admin: true }, edita: { events: true }, tot: { seeAllEvents: true, finances: true }, res: {} };
const ALL = Object.keys(NOM);
let db;
before(async () => { db = await freshDb(); await db.query("insert into workspaces (id, name, plan, ics_token) values ('ws', 'Agència de prova', 'grup', 'ics_prova')"); });
after(() => db.close());
beforeEach(async () => {
  for (const t of ["backup_requests", "attendance_links", "trips", "concerts", "band_members", "bands", "profiles"]) await db.query(`delete from ${t}`);
  await db.query("insert into bands (id, name, workspace_id, join_code, members, crew) values ('g', 'Grup de prova', 'ws', 'codi', $1, '[]')", [JSON.stringify(ALL.map((k) => ({ name: NOM[k], role: "", instruments: ["Veu"], perms: PERMS[k] })))]);
  for (const k of ALL) {
    await db.query("insert into profiles (clerk_user_id, role, name, username, feed_token) values ($1, 'artist', $2, $1, 'u_' || $1)", [k, NOM[k]]);
    await db.query("insert into band_members (band_id, clerk_user_id, member_name) values ('g', $1, $2)", [k, NOM[k]]);
  }
  await db.query("insert into profiles (clerk_user_id, role, name, username, workspace_id, agency_owner, view_all_groups) values ('gestor', 'manager', 'Gestor Prova', 'gestor', 'ws', true, true)");
  for (const id of ["ocult", "visible"]) await db.query("insert into concerts (id, date, time, venue, city, festa_entitat, band_id, band_name, status, kind, workspace_id, att_token) values ($1, current_date + 5, '21:00', 'Sala', 'Vallprova', 'Festa prova', 'g', 'Grup de prova', 'confirmat', 'bolo', 'ws', 'att' || $1)", [id]);
  await db.query("insert into attendance_links (id, workspace_id, band_id, all_future) values ('tots', 'ws', 'g', true)");
  for (const id of ["ocult", "visible"]) {
    await db.query("insert into trips (id, workspace_id, band_id, date, to_concert_id, published) values ('v' || $1, 'ws', 'g', current_date + 5, $1, true)", [id]);
    await db.query("insert into backup_requests (id, workspace_id, band_id, concert_id, member_name, instruments) values ('br' || $1, 'ws', 'g', $1, 'Prova res', '[]')", [id]);
  }
  actAs("edita");
  await setConcertHiddenAction("ocult", true);
});
const can = async (who, run) => { actAs(who); try { return !!(await run()); } catch { return false; } };
const whoCan = async (run) => { const out = []; for (const k of [...ALL, "gestor"]) if (await can(k, () => run(k))) out.push(k); return out.join(" "); };
const text = async (route, token) => (await route.GET(new Request("http://localhost/x"), { params: Promise.resolve({ token }) })).text();
const EDIT = "admin edita gestor", has = (list) => list.some((x) => x.id === "ocult");

test("només l'amaga i el publica qui pot editar els esdeveniments", async () => {
  assert.equal(await whoCan(async () => { await setConcertHiddenAction("visible", true); return true; }), EDIT);
  actAs("admin");
  await setConcertHiddenAction("ocult", false);
  actAs("res");
  assert.ok(has(await getArtistConcertsFull("res")));
});

test("a la llista, la pantalla, la cerca i el comptador del grup, només qui el pot editar", async () => {
  assert.equal(await whoCan((k) => k !== "gestor" && getArtistConcertsFull(k).then(has)), "admin edita");
  assert.equal(await whoCan((k) => getEventData("ocult", k === "gestor" ? "manager" : "artist")), EDIT);
  assert.equal(await whoCan(async () => has(await searchAll("vallprova", await currentSearchWho()))), EDIT);
  assert.equal(await whoCan(async () => (await getMyGroups(await getProfile()))[0].coming.bolo === 2), EDIT);
  assert.equal((await getArtistConcertsFull("res")).length, 1, "el publicat, sí");
});

test("ni amb una acció directa, ni des del connector de Claude, ni als viatges", async () => {
  assert.equal(await whoCan(() => requireConcertAccess("ocult")), EDIT);
  assert.equal(await whoCan(async () => eventFor(await getProfile(), "ocult")), EDIT);
  assert.equal(await whoCan(async () => { const d = await getBandTrips("g", await requireConcertAccess("visible")); return has(d.concerts) || d.trips.some((t) => t.id === "vocult"); }), EDIT);
  actAs("res");
  await setMyAttendanceAction("ocult", "yes"); await setMyAttendanceAction("visible", "yes");
  const att = Object.fromEntries((await db.query("select id, attendance from concerts")).rows.map((r) => [r.id, r.attendance]));
  assert.deepEqual(att, { ocult: {}, visible: { "Prova res": "yes" } });
  assert.equal((await publishBackupSearchAction("ocult")).ok, false);
});

test("fora de l'app tampoc: calendaris, enllaços de confirmació i borsa de suplències", async () => {
  for (const k of ALL) assert.equal((await text(ics, "u_" + k)).includes("UID:ocult@"), EDIT.includes(k), k);
  const shared = await text(ics, "ics_prova");
  assert.ok(shared.includes("UID:visible@") && !shared.includes("UID:ocult@"));
  assert.equal(JSON.parse(await text(open, "ics_prova")).events.length, 1);
  assert.deepEqual((await resolveAttendanceLink("tots")).concertIds, ["visible"]);
  assert.equal(await resolveAttendanceLink("attocult"), null);
  assert.ok(await resolveAttendanceLink("attvisible"));
  assert.deepEqual((await getOpenBackupSearches("res")).map((x) => x.id), ["brvisible"]);
});

test("desar el full de ruta no el publica ni en canvia la moneda", async () => {
  await db.query(`update concerts set route_sheet = route_sheet || '{"currency":"GBP"}' where id='ocult'`);
  actAs("edita");
  await saveRouteSheetAction("ocult", { lloc: [], contacts: [], schedule: [], hospitalitat: [], tecnic: [], hidden: false, currency: "USD" });
  const rs = (await db.query("select route_sheet from concerts where id='ocult'")).rows[0].route_sheet;
  assert.deepEqual([rs.hidden, rs.currency], [true, "GBP"]);
});
