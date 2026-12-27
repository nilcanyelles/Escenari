// Els diners del bolo: què n'arriba a cadascú (a la pàgina i al connector de
// Claude) i qui hi pot apuntar despeses. Tot amb gent i imports inventats.
import test, { before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { actAs, freshDb, load } from "./support/app.mjs";

const { getArtistBandsFull, getArtistConcertsFull } = await load("lib/artist-data.ts");
const { default: FitxaContent } = await load("app/(artist)/artista/concerts/[id]/ArtistConcertDetailContent.tsx");
const { default: DiaPage } = await load("app/(artist)/artista/concerts/[id]/dia/page.tsx");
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
const params = Promise.resolve({ id: "c" });
const PAGES = {
  "la llista": () => LlistaPage({ searchParams: Promise.resolve({}) }),
  "el calendari": () => AgendaPage(),
  "el grup": () => GrupPage(),
  "la fitxa": () => FitxaContent({ id: "c" }),
  "el dia del bolo": () => DiaPage({ params }),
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

const can = async (who, run) => { actAs(who); try { await run(); return true; } catch { return false; } };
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
