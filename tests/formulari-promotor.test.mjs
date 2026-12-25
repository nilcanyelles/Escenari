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

// ---- Què compta com a respost (vegeu share-answers.ts) ----
const link = async () => (await db.query("select answers, submitted_at from share_links where id='t'")).rows[0];
const answered = async () => (await link()).answers.map((a) => a.section + ": " + a.label).sort();
// El que veu de veres el formulari en obrir-se, per tornar-ho a enviar igual.
const seen = async () => {
  const { assemblePublicShareData } = await load("lib/public-share-data.ts");
  return structuredClone((await assemblePublicShareData((await db.query("select * from share_links where id='t'")).rows[0])).routeSheet);
};

test("el que ja era a la fitxa no compta com a respost, ni obrint-lo ni tornant-ho a enviar igual", async () => {
  const full = copy();
  full.lloc[1].address = "Plaça del grup 2"; full.lloc[2].value = "2";
  full.hospitalitat[0] = { label: "Dietes", value: "12 menús", included: true, dietes: true, meals: [{ id: "a", value: "La Fonda Inventada", meal: "sopar" }] };
  full.tecnic[1].value = "4";
  await reset(null, full);
  await f.markLinkOpenedAction("t");
  await send(await seen());
  const { answers, submitted_at } = await link();
  assert.deepEqual([answers, submitted_at], [[], null]);
});

test("només compten els camps que el promotor omple o canvia, un per un", async () => {
  const full = copy();
  full.lloc[1].address = "Plaça del grup 2";
  await reset(null, full);
  const rs = await seen();
  rs.lloc[2].value = "3";
  rs.schedule[1].end = "19:00";
  rs.hospitalitat[1].value = "Hotel Inventat";
  await send({ lloc: rs.lloc, schedule: rs.schedule, hospitalitat: rs.hospitalitat, llocNotes: "Entrada pel darrere" }, { address: "Carrer Inventat 1" });
  assert.deepEqual(await answered(), ["hospitalitat: Allotjament", "info: Adreça", "lloc: Número de vehicles", "schedule: Prova", "tecnic: Detalls"]);
  assert.ok((await link()).submitted_at);
});

test("el que hi posa el grup entremig no es compta al promotor", async () => {
  await reset();
  await send({ llocNotes: "Entrada pel darrere" });
  await db.query("update concerts set exact_time='22:30', festa_entitat='Festa Major', route_sheet=jsonb_set(route_sheet, '{tecnic,1,value}', '\"6\"') where id='b'");
  await send({ llocNotes: "Entrada per la plaça" });
  assert.deepEqual(await answered(), ["tecnic: Detalls"]);
});

test("un camp que el promotor torna a deixar buit deixa de comptar", async () => {
  await reset();
  await send({ llocNotes: "Entrada pel darrere" }, { exactTime: "22:15" });
  assert.deepEqual(await answered(), ["info: Hora exacta", "tecnic: Detalls"]);
  await send({ llocNotes: "" });
  assert.deepEqual(await answered(), ["info: Hora exacta"]);
  assert.ok((await link()).submitted_at);
  await send({}, { exactTime: "" });
  const { answers, submitted_at } = await link();
  assert.deepEqual([answers, submitted_at], [[], null]);
});

test("esborrar o canviar de lloc el que hi havia no és cap resposta", async () => {
  await reset(null, { ...copy(), llocNotes: "Nota del grup" });
  const rs = await seen();
  await send({ llocNotes: "", schedule: [rs.schedule[2], rs.schedule[0]] });
  assert.deepEqual(await answered(), []);
});

test("si l'enllaç no dona Informació general, l'adreça i l'hora compten on el promotor les omple", async () => {
  await reset(["lloc", "schedule"]);
  await send({}, { address: "Carrer Inventat 1", exactTime: "22:15" });
  assert.deepEqual(await answered(), ["lloc: Actuació", "schedule: Concert"]);
});

test("el seguiment agrupa les respostes per seccions, i no hi surt cap que no en tingui", async () => {
  const { answersBySection, cleanAnswers } = await load("lib/share-answers.ts");
  const at = "2031-01-01T00:00:00.000Z";
  assert.deepEqual(answersBySection([{ section: "tecnic", label: "Tarimes", at }, { section: "info", label: "Adreça", at }, { section: "tecnic", label: "Detalls", at }]),
    [{ key: "info", labels: ["Adreça"] }, { key: "tecnic", labels: ["Tarimes", "Detalls"] }]);
  assert.deepEqual([cleanAnswers(undefined), cleanAnswers([{ section: "diners", label: "Import", at }, null])], [[], []]);
});
