// Punt 3: què desa (i què no pot tocar) el formulari del promotor. L'acció real
// de l'app contra una base de dades en memòria amb dades inventades.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { freshDb, load } from "./support/app.mjs";

let db, f;
before(async () => { db = await freshDb(); f = await load("app/f/actions.ts"); });
after(() => db.close());

const SHEET = {
  lloc: [{ label: "Actuació", value: "" }, { label: "Pàrquing", value: "" }, { label: "Número de vehicles", value: "", plates: "1234ABC" }, { label: "Camerinos", value: "" }],
  contacts: [], tecnic: [{ label: "Contra rider", value: "falta un micro", status: "esperant-canvis" }, { label: "Tarimes", value: "" }],
  schedule: [{ phase: "Arribada", start: "17:00", end: "", notes: "nota interna" }, { phase: "Prova", start: "18:00", end: "", highlight: true }, { phase: "Concert", start: "", end: "" }],
  hospitalitat: [{ label: "Dietes", value: "" }, { label: "Allotjament", value: "", stay: true, parkingPlates: "9999ZZZ" }],
};
async function reset(sections = null, sheet = SHEET, bandDefault = null) {
  await db.query("truncate workspaces, bands, concerts, share_links, contacts cascade");
  await db.query("insert into workspaces (id, name) values ('ws', 'Agència de prova')");
  await db.query("insert into bands (id, name, workspace_id, join_code, members, default_route_sheet) values ('g', 'Grup de prova', 'ws', 'codi', '[]', $1)", [bandDefault && JSON.stringify(bandDefault)]);
  await db.query("insert into concerts (id, date, time, workspace_id, band_id, band_name, venue, city, amount, status, kind, route_sheet) values ('b', '2031-05-10', '22:00', 'ws', 'g', 'Grup de prova', 'Sala Inventada', 'Vilaprova', 1500, 'confirmat', 'bolo', $1)", [sheet && JSON.stringify(sheet)]);
  await db.query("insert into share_links (id, workspace_id, concert_id, scope, sections, expires_at) values ('t', 'ws', 'b', 'both', $1, now() + interval '1 day')", [sections && JSON.stringify(sections)]);
}
const send = async (routeSheet, rest = {}) => { assert.equal((await f.submitShareFormAction("t", { routeSheet, ...rest })).ok, true); return (await db.query("select route_sheet as rs, amount, venue, address, exact_time from concerts where id='b'")).rows[0]; };
const copy = () => structuredClone(SHEET);

test("a Lloc, el promotor hi posa l'adreça i els vehicles, però no toca els noms ni les files", async () => {
  await reset();
  const lloc = copy().lloc;
  lloc[1] = { ...lloc[1], address: "Plaça Nova 1", lat: 41.9, lon: 2.8 };
  lloc[2] = { ...lloc[2], value: "3", plates: "0000XXX" };
  lloc[3] = { label: "Un altre nom", value: "", address: "Carrer Fals 9" };
  const { rs } = await send({ lloc: [...lloc, { label: "Fila nova", value: "", address: "Enlloc" }] });
  assert.deepEqual(rs.lloc.map((it) => it.label), ["Actuació", "Pàrquing", "Número de vehicles", "Camerinos"]);
  assert.equal(rs.lloc[1].address, "Plaça Nova 1");
  assert.equal(rs.lloc[2].value, "3");
  assert.equal(rs.lloc[2].plates, "1234ABC");
  assert.equal(rs.lloc[3].address, undefined);
});

test("als horaris, el que el grup ha ressaltat i comentat no es perd, ni canviant el nom de la fase", async () => {
  await reset();
  const { rs } = await send({ schedule: [{ phase: "Arribada", start: "16:30", end: "" }, { phase: "Prova de so", start: "18:15", end: "19:00" }, { phase: "Concert", start: "", end: "" }, { phase: "Recollida", start: "00:30", end: "", highlight: true }] });
  assert.deepEqual(rs.schedule.map((p) => [p.phase, p.start, !!p.highlight, p.notes || ""]), [
    ["Arribada", "16:30", false, "nota interna"], ["Prova de so", "18:15", true, ""], ["Concert", "", false, ""], ["Recollida", "00:30", false, ""]]);
});

test("a Hospitalitat pot canviar els noms; les matrícules i «es queden a dormir» són del grup", async () => {
  await reset();
  const { rs } = await send({ hospitalitat: [{ label: "Sopar", value: "12 persones", included: true }, { label: "", value: "" }, { label: "Allotjament", value: "Hotel Inventat", included: true, parkingPlates: "" }] });
  assert.deepEqual(rs.hospitalitat.map((it) => it.label), ["Sopar", "Allotjament"]);
  assert.equal(rs.hospitalitat[1].stay, true);
  assert.equal(rs.hospitalitat[1].parkingPlates, "9999ZZZ");
});

test("l'estat i les notes del contrarider són de l'agència", async () => {
  await reset();
  const { rs } = await send({ tecnic: [{ label: "Contra rider", value: "tot bé", status: "aprovat", counterFileName: "doc.pdf" }, { label: "Tarimes", value: "2" }] });
  assert.deepEqual([rs.tecnic[0].value, rs.tecnic[0].status, rs.tecnic[0].counterFileName, rs.tecnic[1].value], ["falta un micro", "esperant-canvis", "doc.pdf", "2"]);
});

test("només canvia el que arriba, i només de les seccions de l'enllaç", async () => {
  await reset(["schedule"]);
  const row = await send({ hospitalitat: [], tecnic: [], lloc: [], schedule: [{ phase: "Concert", start: "", end: "23:30" }], llocNotes: "hola" }, { exactTime: "22:15" });
  assert.equal(row.rs.hospitalitat.length, 2);
  assert.ok(row.rs.tecnic.some((it) => it.label === "Tarimes"));
  assert.equal(row.rs.lloc.length, 4);
  assert.ok(!row.rs.llocNotes);
  assert.deepEqual(row.rs.schedule.map((p) => p.phase), ["Concert"]);
  assert.deepEqual([row.exact_time, row.amount, row.venue], ["22:15", 1500, "Sala Inventada"]);
});

test("sense full de ruta, surten els camps que ha definit el grup", async () => {
  await reset(null, null, { lloc: [{ label: "Actuació", value: "" }, { label: "Plantada", value: "" }] });
  const { rs } = await send({ lloc: [{ label: "Plantada", value: "", address: "Plaça Major" }] });
  assert.deepEqual(rs.lloc.map((it) => [it.label, it.address || ""]), [["Actuació", ""], ["Plantada", "Plaça Major"]]);
});
