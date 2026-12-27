// Els diners del bolo: què n'arriba a cadascú (a la pàgina i al connector de
// Claude) i qui hi pot apuntar despeses. Tot amb gent i imports inventats.
import test, { before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { actAs, freshDb, load } from "./support/app.mjs";

const { getArtistBandsFull, getArtistConcertsFull } = await load("lib/artist-data.ts");
const { default: EventPage } = await load("components/event/EventPage.tsx");
const { default: ArtistForm } = await load("app/(artist)/artista/concerts/[id]/ArtistConcertDetailContent.tsx");
const { infoCompletion } = await load("components/ConcertDetailView.tsx");
const { createRouteSheetContactAction } = await load("app/(app)/contactes/actions.ts");
const { default: LlistaPage } = await load("app/(artist)/artista/concerts/page.tsx");
const { default: AgendaPage } = await load("app/(artist)/artista/agenda/page.tsx");
const { default: GrupPage } = await load("app/(artist)/artista/grup/page.tsx");
const { default: ContactesPage } = await load("app/(artist)/artista/contactes/page.tsx");
const { default: MaterialPage } = await load("app/(artist)/material/[bandId]/page.tsx");
const { eventLine, eventFor } = await load("lib/mcp/access.ts");
const { getProfile } = await load("lib/current-user.ts");
const finance = await load("app/(app)/estadistiques/finance-actions.ts");
const concerts = await load("app/(app)/concerts/actions.ts");

// Imports que no es poden confondre amb cap altra xifra de la pàgina.
const CAIXET = 73331, PREDETERMINAT = 61117, AGENCIA = 14447, DESPESA = 1973;
const COBRA = { admin: 5011, economiques: 5021, res: 5031, edita: 5041, contactes: 5051, tecnic: 5061, tecnica: 5071 };
const PERMS = {
  admin: { admin: true }, economiques: { finances: true }, res: undefined, edita: { events: true, seeAllEvents: true }, contactes: { contacts: true },
  tecnic: undefined, tecnica: { finances: true },
};
const SEES = ["admin", "economiques", "tecnica"]; // qui té «Dades econòmiques» (o és admin)
const ALL = Object.keys(PERMS), CREW = ["tecnic", "tecnica"];
const nom = (id) => "Prova " + id;
const person = (id) => ({ name: nom(id), role: "", instruments: [], ...(PERMS[id] ? { perms: PERMS[id] } : {}) });

let db;
before(async () => {
  db = await freshDb();
  await db.query("insert into workspaces (id, name, plan) values ('ws', 'Agència de prova', 'grup'), ('ws2', 'Una altra', 'grup')");
});
after(() => db.close());
beforeEach(async () => {
  for (const t of ["transactions", "contacts", "concerts", "band_members", "bands", "profiles"]) await db.query(`delete from ${t}`);
  // L'opció antiga del grup (show_fees), encesa: ja no ha d'ensenyar res a ningú.
  await db.query("insert into bands (id, name, workspace_id, join_code, rate, show_fees, members, crew) values ('g', 'Grup de prova', 'ws', 'codi', $3, true, $1, $2), ('g2', 'Un altre grup', 'ws', 'codi2', $3, true, '[]', '[]')",
    [JSON.stringify(ALL.filter((id) => !CREW.includes(id)).map(person)), JSON.stringify(CREW.map(person)), PREDETERMINAT]);
  for (const id of ALL) {
    await db.query("insert into profiles (clerk_user_id, role, name, username) values ($1, 'artist', $2, $1)", [id, nom(id)]);
    await db.query("insert into band_members (band_id, clerk_user_id, member_name) values ('g', $1, $2)", [id, nom(id)]);
  }
  await db.query(`insert into profiles (clerk_user_id, role, name, username, workspace_id, agency_owner) values
    ('gestor', 'manager', 'Gestor Prova', 'gestor', 'ws', true), ('gestor2', 'manager', 'Gestor de fora', 'gestor2', 'ws2', true), ('fora', 'artist', 'Algú de fora', 'fora', null, false)`);
  const payouts = { "Agència": AGENCIA, ...Object.fromEntries(ALL.map((id) => [nom(id), COBRA[id]])) };
  await db.query(`insert into concerts (id, workspace_id, band_id, band_name, date, time, venue, city, status, kind, amount, payouts, agency_pct, contract, contract_token, client_invoice_file_id)
    values ('c', 'ws', 'g', 'Grup de prova', '2030-06-01', '22:00', 'Plaça', 'Vilaprova', 'confirmat', 'bolo', $1, $2, 20, $3, 'secret-contracte', null)`,
    [CAIXET, JSON.stringify(payouts), JSON.stringify({ text: `Caixet: ${CAIXET}` })]);
  await db.query("insert into transactions (id, workspace_id, kind, category, amount, tdate, concert_id, paid_by) values ('t', 'ws', 'despesa', 'Benzina inventada', $1, '2030-06-01', 'c', 'grup')", [DESPESA]);
  await db.query("insert into contacts (id, workspace_id, name, kinds) values ('p', 'ws', 'Promotor de prova', '[\"ruta\"]')");
});

// Tot el que una pàgina envia al navegador: el que porten els components, sense dibuixar-los.
const sent = (el) => JSON.stringify(el, (k, v) => (typeof v === "function" ? undefined : v));
async function page(who, run) { actAs(who); return sent(await run()); }
const PAGES = {
  "la llista": () => LlistaPage({ searchParams: Promise.resolve({}) }),
  "el calendari": () => AgendaPage(),
  "el grup": () => GrupPage(),
  "la fitxa": () => EventPage({ id: "c", base: "/artista" }),
};

test("sense «Dades econòmiques», a cap pàgina no hi arriba res més que la part pròpia", async () => {
  for (const id of ALL.filter((x) => !SEES.includes(x))) {
    for (const [name, run] of Object.entries(PAGES)) {
      const got = await page(id, run), has = (n) => got.includes(String(n));
      assert.ok(got.includes("Vilaprova") || name === "el grup", `${name} de ${id}: hi ha el bolo`);
      for (const [what, n] of Object.entries({ caixet: CAIXET, predeterminat: PREDETERMINAT, agència: AGENCIA, despesa: DESPESA })) assert.ok(!has(n), `${name} de ${id}: hi arriba ${what}`);
      for (const other of ALL) if (other !== id) assert.ok(!has(COBRA[other]), `${name} de ${id}: hi arriba el que cobra ${other}`);
      assert.ok(!got.includes("secret-contracte") && !got.includes("Benzina inventada"), `${name} de ${id}: contracte o despeses`);
    }
    assert.ok((await page(id, PAGES["la fitxa"])).includes(String(COBRA[id])), id + " veu el que li toca");
  }
});

test("amb «Dades econòmiques» arriba el desglossament sencer, també a la crew, però no el contracte", async () => {
  for (const id of ["economiques", "tecnica"]) {
    const got = await page(id, PAGES["la fitxa"]);
    for (const n of [CAIXET, DESPESA, ...Object.values(COBRA)]) assert.ok(got.includes(String(n)), `${id}: ${n}`);
    for (const run of Object.values(PAGES)) assert.ok(!(await page(id, run)).includes("secret-contracte"), id);
  }
});

// ---- El formulari, per a qui té «Editar esdeveniments» sense ser admin ----

test("qui edita sense ser admin obre el formulari, i no hi arriba cap diner, ni amb «Dades econòmiques»", async () => {
  for (const more of [{}, { finances: true }]) {
    await db.query("update bands set members = (select jsonb_agg(case when m->>'name' = 'Prova edita' then jsonb_set(m, '{perms}', (m->'perms') || $1::jsonb) else m end) from jsonb_array_elements(members) m) where id='g'", [JSON.stringify(more)]);
    actAs("edita");
    const el = await ArtistForm({ id: "c" }), got = sent(el);
    assert.ok(got.includes("Vilaprova"), "hi ha el bolo");
    for (const [what, n] of Object.entries({ caixet: CAIXET, predeterminat: PREDETERMINAT, agència: AGENCIA, despesa: DESPESA, ...COBRA })) assert.ok(!got.includes(String(n)), "hi arriba: " + what);
    for (const no of ["secret-contracte", "Benzina inventada", "Promotor de prova", "agencyPct"]) assert.ok(!got.includes(no), no);
    const p = el.props;
    assert.deepEqual([p.companyInfo, p.billing, p.activeLinks, p.concertExpenses, p.clientHistory, p.shareLinks, p.riderApprovals, p.backupRequests, p.unavailByMember], [undefined, undefined, undefined, [], [], [], [], [], {}]);
    assert.ok(!infoCompletion(p.concert, { noMoney: true }).missing.includes("Import"), "no li surt com a pendent un import que no veu");
  }
});

const fitxa = (more) => ({ id: "c", bandId: "g", bandName: "Grup de prova", date: "2030-06-02", time: "21:00", venue: "Teatre", city: "Vilaprova", festaEntitat: "Festa", status: "pendent", skipDefaults: true, ...more });
const bolo = async (id = "c") => (await db.query("select * from concerts where id=$1", [id])).rows[0];
const DINERS = ["amount", "payouts", "agency_pct", "agency_assumes_expenses", "contract", "contract_token", "client_invoice_file_id", "paid"];
const nomes = (r, keys) => Object.fromEntries(keys.map((k) => [k, r[k]]));

test("canviar l'esdeveniment ho pot fer qui l'edita, però mai el caixet ni res dels diners", async () => {
  await db.query("update concerts set kind='assaig' where id='c'");
  for (const [name, run] of Object.entries({
    fitxa: () => concerts.saveConcertAction(fitxa()), ruta: () => concerts.saveRouteSheetAction("c", { notes: "Hola" }), funcions: () => concerts.setPersonRolesAction("c", { [nom("tecnic")]: ["Llums"] }),
    punt: () => concerts.setVenuePointAction("c", { address: "Plaça", lat: 41, lon: 2 }), tipus: () => concerts.setConcertKindAction("c", "assaig"), repetir: () => concerts.repeatConcertAction("c", "setmanal", "2030-06-10"),
  })) assert.equal(await whoCan(run), "admin edita gestor", name);
  await db.query("update concerts set kind='bolo' where id='c'");
  const was = await bolo();
  for (const amount of [undefined, 0, 5]) {
    actAs("edita");
    const back = await concerts.saveConcertAction(fitxa({ amount, venue: "Teatre " + amount }));
    assert.equal(back.amount, 0, "el caixet tampoc no torna amb la resposta");
    const now = await bolo();
    assert.deepEqual([now.venue, nomes(now, DINERS)], ["Teatre " + amount, nomes(was, DINERS)]);
  }
  actAs("admin");
  await concerts.saveConcertAction(fitxa({ amount: 900 }));
  assert.equal((await bolo()).amount, 900, "un admin, sí");
});

test("qui edita sense ser admin no crea bolos, ni amb un identificador inventat ni repetint-ne un, ni toca els d'altres grups", async () => {
  await db.query("insert into concerts (id, workspace_id, band_id, band_name, date, time, venue, city, status, amount) values ('x', 'ws', 'g2', 'Un altre grup', '2030-07-01', '22:00', 'Sala', 'Lluny', 'confirmat', 10)");
  const count = async () => (await db.query("select count(*)::int n from concerts")).rows[0].n, n = await count();
  for (const run of [
    () => concerts.saveConcertAction(fitxa({ id: null, amount: 5 })), () => concerts.saveConcertAction(fitxa({ id: "inventat" })), () => concerts.saveConcertAction(fitxa({ id: "x" })), () => concerts.saveConcertAction(fitxa({ id: "x", bandId: "g2" })),
    () => concerts.saveConcertAction(fitxa({ bandId: undefined })), () => concerts.repeatConcertAction("c", "setmanal", "2030-06-30"), () => concerts.saveRouteSheetAction("x", {}), () => concerts.setConcertKindAction("x", "assaig"),
  ]) assert.equal(await can("edita", run), false, String(run));
  assert.deepEqual([await count(), (await bolo("x")).city], [n, "Lluny"]);
});

test("desar el formulari sense tocar la convocatòria no esborra el que la gent ha respost mentrestant", async () => {
  await db.query(`update concerts set attendance='{"Prova res":"yes"}', substitutes='{"Prova tecnic":"Algú"}', substitute_confirmed='{"Prova tecnic":true}', convocatoria_excluded='{"Prova contactes":true}' where id='c'`);
  const keys = ["attendance", "substitutes", "substitute_confirmed", "no_substitute", "convocatoria_excluded", "formation_id", "formation_assignments"], was = nomes(await bolo(), keys);
  for (const who of ["edita", "admin"]) { actAs(who); await concerts.saveConcertAction(fitxa({ amount: 1 })); assert.deepEqual(nomes(await bolo(), keys), was, who); }
  await concerts.saveConcertAction(fitxa({ attendance: {}, substitutes: {}, noSubstitute: {} }));
  assert.deepEqual([(await bolo()).attendance, (await bolo()).substitutes, (await bolo()).substitute_confirmed], [{}, {}, {}], "si s'ha tocat, sí que es desa");
});

test("crear un contacte de l'agència des del full de ruta, només qui té «Contactes»", async () => {
  assert.equal(await whoCan(() => createRouteSheetContactAction("c", { name: "Nou contacte", role: "", phone: "", company: "" })), "admin contactes gestor");
});

test("el caixet predeterminat del grup només arriba a qui té el permís", async () => {
  for (const id of ALL) {
    assert.equal((await getArtistBandsFull(id))[0].rate, SEES.includes(id) ? PREDETERMINAT : 0, id);
    const [c] = await getArtistConcertsFull(id);
    assert.equal(c.amount, SEES.includes(id) ? CAIXET : 0, id);
    assert.deepEqual(Object.keys(c.payouts).length, SEES.includes(id) ? ALL.length + 1 : 1, id);
  }
  assert.ok(!(await page("contactes", ContactesPage)).includes(String(PREDETERMINAT)), "contactes de tota l'agència");
  assert.ok(!(await page("res", () => MaterialPage({ params: Promise.resolve({ bandId: "g" }) }))).includes(String(PREDETERMINAT)), "material");
});

test("el connector de Claude segueix el mateix permís", async () => {
  for (const id of [...ALL, "gestor"]) {
    actAs(id);
    const { event, group } = await eventFor(await getProfile(), "c");
    const line = eventLine(event, group), sees = id === "gestor" || SEES.includes(id);
    assert.equal(line.fee, sees ? CAIXET : undefined, id);
    assert.equal("paid" in line, sees, id);
  }
});

async function can(who, run) { actAs(who); try { await run(); return true; } catch { return false; } }
async function whoCan(run) { const out = []; for (const who of [...ALL, "gestor", "gestor2", "fora"]) if (await can(who, run)) out.push(who); return out.join(" "); }
const moviment = (more) => ({ id: null, kind: "despesa", category: "Dietes", amount: 40, date: "2030-06-01", concertId: "c", member: "", fund: "", notes: "", paidBy: "grup", ...more });

test("apuntar una despesa del bolo es pot fer amb el permís; la resta de diners, només admins", async () => {
  assert.equal(await whoCan(() => finance.saveTransactionAction(moviment())), "admin economiques tecnica gestor");
  assert.equal(await whoCan(() => finance.saveTransactionAction(moviment({ kind: "ingres" }))), "admin gestor");
  assert.equal(await whoCan(() => finance.saveTransactionAction(moviment({ id: "t" }))), "admin gestor");
  assert.equal(await whoCan(() => finance.saveTransactionAction(moviment({ concertId: null }))), "gestor gestor2");
  assert.equal(await whoCan(() => finance.setTransactionAmountAction("t", 10)), "admin gestor");
  assert.equal(await whoCan(() => finance.setTransactionPayerAction("t", "agencia")), "admin gestor");
  assert.equal(await whoCan(() => concerts.savePayoutsAction("c", {})), "admin gestor");
  assert.equal(await whoCan(() => concerts.setAgencyPctAction("c", 10)), "admin gestor");
  assert.equal(await whoCan(() => concerts.setAgencyAssumesExpensesAction("c", true)), "admin gestor");
  assert.equal(await whoCan(() => concerts.setConcertPaidAction("c", true)), "admin gestor");
  await db.query("delete from transactions");
  await db.query("insert into transactions (id, workspace_id, kind, category, amount, tdate, concert_id) values ('t', 'ws', 'despesa', 'Benzina', 5, '2030-06-01', 'c')");
  assert.equal(await can("economiques", () => finance.deleteTransactionAction("t")), false);
});

test("una despesa apuntada amb el permís ha de tenir concepte i import", async () => {
  actAs("economiques");
  for (const bad of [{ amount: 0 }, { amount: -50 }, { amount: NaN }, { category: "  " }, { member: nom("res") }, { fund: "Gira" }]) await assert.rejects(finance.saveTransactionAction(moviment(bad)), undefined, JSON.stringify(bad));
  const { id } = await finance.saveTransactionAction(moviment({ category: " Peatges " }));
  const row = (await db.query("select * from transactions where id=$1", [id])).rows[0];
  assert.deepEqual([row.kind, row.category, row.amount, row.concert_id, row.workspace_id, row.paid_by], ["despesa", "Peatges", 40, "c", "ws", "grup"]);
});
