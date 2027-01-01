// La pestanya Balanç: apuntar i treure despeses, «He pagat jo», i com queda el
// repartiment. Tot amb gent i imports inventats, en una base de dades en memòria.
import test, { before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { actAs, freshDb, load } from "./support/app.mjs";

const { acceptClaimAction, addExpenseAction, rejectClaimAction, removeExpenseAction, sendClaimAction, withdrawClaimAction } = await load("app/(app)/concerts/expense-actions.ts");
const { getEventData } = await load("lib/event-data.ts");
const { computePayouts, withExpense } = await load("lib/payouts.ts");
const finance = await load("app/(app)/estadistiques/finance-actions.ts");

const PERMS = { admin: { admin: true }, diners: { finances: true }, diners2: { finances: true }, music: undefined, altre: undefined };
const ALL = Object.keys(PERMS), nom = (id) => "Prova " + id;
const person = (id) => ({ name: nom(id), role: "", instruments: [], ...(PERMS[id] ? { perms: PERMS[id] } : {}) });
const SPLIT = { [nom("admin")]: 300, [nom("diners")]: 200, [nom("diners2")]: 100, [nom("music")]: 100, [nom("altre")]: 100 };

let db;
before(async () => {
  db = await freshDb();
  await db.query("insert into workspaces (id, name, plan) values ('ws', 'Agència de prova', 'grup'), ('ws2', 'Una altra', 'grup')");
  await db.query("insert into bands (id, name, workspace_id, join_code, rate, members, crew) values ('g', 'Grup de prova', 'ws', 'codi', 0, $1, '[]'), ('g2', 'Un altre', 'ws2', 'codi2', 0, $2, '[]')", [JSON.stringify(ALL.map(person)), JSON.stringify([person("fora")])]);
  for (const id of [...ALL, "fora"]) {
    await db.query("insert into profiles (clerk_user_id, role, name, username) values ($1, 'artist', $2, $1)", [id, nom(id)]);
    await db.query("insert into band_members (band_id, clerk_user_id, member_name) values ($1, $2, $3)", [id === "fora" ? "g2" : "g", id, nom(id)]);
  }
  await db.query("insert into profiles (clerk_user_id, role, name, username, workspace_id, agency_owner) values ('gestor', 'manager', 'Gestor Prova', 'gestor', 'ws', true)");
});
after(() => db.close());
beforeEach(async () => {
  for (const t of ["expense_claims", "transactions", "concerts"]) await db.query(`delete from ${t}`);
  const add = (id, kind, payouts, excluded = {}) => db.query(`insert into concerts (id, workspace_id, band_id, band_name, date, time, venue, city, status, kind, amount, payouts, agency_pct, convocatoria_excluded)
    values ($1, 'ws', 'g', 'Grup de prova', '2030-06-01', '22:00', 'Plaça', 'Vilaprova', 'confirmat', $2, 1000, $3, 20, $4)`, [id, kind, JSON.stringify(payouts), JSON.stringify(excluded)]);
  await add("c", "bolo", { ...SPLIT, "Agència": 200 });
  await add("nou", "bolo", {});
  await add("sense", "bolo", {}, { [nom("altre")]: true });
  await add("assaig", "assaig", {});
});

const as = (who, action, ...args) => { actAs(who); return action(...args); };
const ok = (r) => assert.deepEqual(r, {});
const no = (r, re) => assert.match(r.error || "", re);
const X = { title: "Peatge", amount: 50, payer: "ambdos" };
const txs = async (id = "c") => (await db.query("select * from transactions where concert_id=$1 order by created_at, id", [id])).rows;
const payouts = async (id = "c") => (await db.query("select payouts from concerts where id=$1", [id])).rows[0].payouts;
const claims = async () => (await db.query("select * from expense_claims order by created_at, id")).rows;
const sum = (p) => Math.round(Object.entries(p).reduce((t, [k, v]) => t + (k === "Agència" ? 0 : v), 0) * 100) / 100;

test("afegir una despesa: només amb «Dades econòmiques», amb cèntims i amb qui l'ha apuntada", async () => {
  for (const who of ["admin", "diners", "gestor"]) ok(await as(who, addExpenseAction, "c", { ...X, amount: 12.345 }));
  for (const who of ["music", "altre", "fora"]) await assert.rejects(as(who, addExpenseAction, "c", X), undefined, who);
  assert.deepEqual((await txs()).map((t) => [t.kind, t.category, t.amount, t.paid_by, t.created_by, t.workspace_id]),
    ["admin", "diners", "gestor"].map((who) => ["despesa", "Peatge", 12.35, "ambdos", who, "ws"]));
});

test("les dades dolentes no es desen", async () => {
  for (const [bad, re] of [[{ title: "  " }, /concepte/], [{ amount: 0 }, /import/], [{ amount: -5 }, /import/], [{ amount: NaN }, /import/], [{ amount: "dotze" }, /import/], [{ amount: 1e9 }, /massa gran/], [{ payer: "constructor" }, /qui la paga/], [{ payer: "" }, /qui la paga/]]) no(await as("admin", addExpenseAction, "c", { ...X, ...bad }), re);
  no(await as("admin", addExpenseAction, "assaig", X), /Només els bolos/);
  no(await as("admin", addExpenseAction, "c", undefined), /concepte/);
  assert.equal((await txs()).length, 0);
});

test("un repartiment desat es torna a quadrar amb les mateixes proporcions, i en treure la despesa torna com era", async () => {
  ok(await as("diners", addExpenseAction, "c", { ...X, amount: 100 })); // 1000 − 100 = 900; agència 180; grup 720
  assert.deepEqual(await payouts(), { [nom("admin")]: 270, [nom("diners")]: 180, [nom("diners2")]: 90, [nom("music")]: 90, [nom("altre")]: 90, "Agència": 180 });
  ok(await as("diners", removeExpenseAction, "c", (await txs())[0].id));
  assert.deepEqual(await payouts(), { ...SPLIT, "Agència": 200 });
  // La que paga l'agència o un tercer no toca el que cobra ningú.
  ok(await as("diners", addExpenseAction, "c", { ...X, payer: "agencia" }));
  ok(await as("diners", addExpenseAction, "c", { ...X, payer: "altre", third: "La sala" }));
  assert.deepEqual(await payouts(), { ...SPLIT, "Agència": 200 });
  ok(await as("diners", addExpenseAction, "c", { ...X, payer: "grup", amount: 33.33 }));
  assert.equal(sum(await payouts()), 766.67);
  // Sense repartiment desat, no se'n desa cap: es continua calculant sol.
  ok(await as("diners", addExpenseAction, "nou", X));
  assert.deepEqual(await payouts("nou"), {});
});

test("el que s'ensenya abans de desar és el mateix que queda desat", async () => {
  const bolo = { attendance: {}, substitutes: {}, amount: 1000, payouts: { ...SPLIT, "Agència": 200 }, agencyPct: 20 };
  const names = ALL.map(nom), prev = withExpense(computePayouts(bolo, null, []), names, "ambdos", 47.13);
  ok(await as("admin", addExpenseAction, "c", { ...X, amount: 47.13 }));
  assert.deepEqual(prev.payouts, await payouts());
  const real = computePayouts({ ...bolo, payouts: await payouts() }, null, [{ amount: 47.13, paidBy: "ambdos" }]);
  assert.deepEqual([prev.bandPool, prev.agencyAmt, prev.totalExpenses, prev.expenses], [real.bandPool, real.agencyAmt, real.totalExpenses, real.expenses]);
  const back = withExpense(prev, names, "ambdos", -47.13);
  assert.deepEqual([back.bandPool, back.totalExpenses, sum(back.payouts)], [800, 0, 800]);
});

test("una despesa la treu un admin o qui l'ha apuntada, i només les d'aquest bolo", async () => {
  ok(await as("diners", addExpenseAction, "c", X));
  const [t] = await txs();
  no(await as("diners2", removeExpenseAction, "c", t.id), /només la pot treure/);
  await assert.rejects(as("music", removeExpenseAction, "c", t.id));
  ok(await as("admin", removeExpenseAction, "nou", t.id)); // d'un altre bolo: res
  assert.equal((await txs()).length, 1);
  ok(await as("admin", removeExpenseAction, "c", t.id));
  assert.equal((await txs()).length, 0);
  // Una d'abans, que no se sap qui la va apuntar: només un admin.
  await db.query("insert into transactions (id, workspace_id, kind, category, amount, tdate, concert_id) values ('v', 'ws', 'despesa', 'Vella', 5, '2030-06-01', 'c'), ('i', 'ws', 'ingres', 'Caixet', 5, '2030-06-01', 'c')");
  no(await as("diners", removeExpenseAction, "c", "v"), /només la pot treure/);
  ok(await as("admin", removeExpenseAction, "c", "i")); // un ingrés no es toca des d'aquí
  assert.equal((await txs()).length, 2);
});

test("dues despeses alhora: hi són totes dues i el repartiment quadra", async () => {
  actAs("admin");
  const r = await Promise.all([addExpenseAction("c", { ...X, amount: 100 }), addExpenseAction("c", { ...X, title: "Benzina", amount: 50 })]);
  r.forEach(ok);
  assert.equal((await txs()).length, 2);
  assert.equal(sum(await payouts()), 680); // (1000 − 150) × 80 %
});

test("«He pagat jo»: no compta fins que un admin l'accepta, i només un cop", async () => {
  ok(await as("music", sendClaimAction, "c", { title: " Pàrquing  del bolo ", amount: 12.5 }));
  const [q] = await claims();
  assert.deepEqual([q.member, q.concept, q.amount, q.status, q.clerk_user_id], [nom("music"), "Pàrquing del bolo", 12.5, "pendent", "music"]);
  assert.equal((await txs()).length, 0);
  for (const who of ["music", "altre", "diners", "fora"]) await assert.rejects(as(who, acceptClaimAction, "c", q.id, { payer: "ambdos" }), undefined, who);
  no(await as("admin", acceptClaimAction, "c", q.id, {}), /qui la paga/);
  no(await as("admin", acceptClaimAction, "nou", q.id, { payer: "grup" }), /l'ha tret/);
  actAs("admin");
  const both = await Promise.all([acceptClaimAction("c", q.id, { payer: "grup" }), acceptClaimAction("c", q.id, { payer: "grup" })]);
  assert.deepEqual(both.map((r) => r.error || ""), ["", "Aquesta despesa ja estava acceptada."]);
  const [t, ...more] = await txs();
  assert.equal(more.length, 0);
  assert.deepEqual([t.category, t.amount, t.paid_by, t.notes, t.member], ["Pàrquing del bolo", 12.5, "grup", `Avançada per ${nom("music")}`, ""]);
  assert.equal(sum(await payouts()), 787.5);
  no(await as("music", withdrawClaimAction, "c", q.id), /ja està acceptada/);
  no(await as("admin", rejectClaimAction, "c", q.id), /ja estava acceptada/);
});

test("«He pagat jo»: rebutjar, treure la pròpia i qui en pot enviar", async () => {
  for (const [title, amount] of [["Un", 1], ["Dos", 2]]) ok(await as("music", sendClaimAction, "c", { title, amount }));
  const [a, b] = await claims();
  await assert.rejects(as("diners", rejectClaimAction, "c", a.id));
  ok(await as("admin", rejectClaimAction, "c", a.id));
  no(await as("admin", acceptClaimAction, "c", a.id, { payer: "grup" }), /rebutjada/);
  no(await as("altre", withdrawClaimAction, "c", b.id), /acceptada/); // no és seva: no la toca
  assert.equal((await claims()).length, 2);
  ok(await as("music", withdrawClaimAction, "c", a.id));
  ok(await as("music", withdrawClaimAction, "c", b.id));
  assert.equal((await claims()).length, 0);
  no(await as("music", sendClaimAction, "c", { title: "", amount: 5 }), /concepte/);
  no(await as("music", sendClaimAction, "assaig", { title: "X", amount: 5 }), /Només els bolos/);
  no(await as("altre", sendClaimAction, "sense", { title: "X", amount: 5 }), /convocat/);
  no(await as("gestor", sendClaimAction, "c", { title: "X", amount: 5 }), /convocat/);
  await assert.rejects(as("fora", sendClaimAction, "c", { title: "X", amount: 5 }));
  assert.equal((await claims()).length, 0);
});

const screen = (who, id = "c") => as(who, getEventData, id, who === "gestor" ? "manager" : "artist");

test("a la pantalla, cadascú hi rep només el que pot veure", async () => {
  ok(await as("diners", addExpenseAction, "c", { ...X, title: "Despesa inventada" }));
  ok(await as("music", sendClaimAction, "c", { title: "Avançat per music", amount: 7 }));
  ok(await as("altre", sendClaimAction, "c", { title: "Avançat per altre", amount: 8 }));
  const m = await screen("music");
  assert.deepEqual([m.money, m.expenses, m.mine, m.claims.map((x) => x.title)], [null, [], 95, ["Avançat per music"]]);
  assert.ok(!/Despesa inventada|Avançat per altre/.test(JSON.stringify(m)));
  const f = await screen("diners2");
  assert.deepEqual([f.money.bandPool, f.expenses.map((x) => [x.title, x.removable]), f.claims.map((x) => x.mine)], [760, [["Despesa inventada", false]], [false, false]]);
  assert.equal((await screen("diners")).expenses[0].removable, true);
  for (const who of ["admin", "gestor"]) assert.deepEqual([(await screen(who)).expenses[0].removable, (await screen(who)).claims.length], [true, 2]);
  // Qui ha dit que no hi va no hi té cap part, encara que el repartiment desat la tingui.
  await db.query(`update concerts set attendance = '{"Prova music":"no"}' where id='c'`);
  assert.equal((await screen("music")).mine, null);
  // Si se n'elimina la despesa, ja no hi consta com a acceptada.
  const [q] = await claims();
  ok(await as("admin", acceptClaimAction, "c", q.id, { payer: "altre" }));
  assert.equal((await screen("music")).claims[0].status, "acceptada");
  actAs("admin");
  await finance.deleteTransactionAction((await claims())[0].transaction_id);
  assert.equal((await screen("music")).claims[0].status, "treta");
});

test("mentre no s'han aplicat les dues migracions noves, tot continua funcionant amb euros sencers", async () => {
  await db.query("alter table expense_claims rename to amagada");
  await db.query("alter table transactions drop column created_by");
  await db.query("alter table transactions alter column amount type integer");
  ok(await as("admin", addExpenseAction, "c", { ...X, amount: 12.6 }));
  actAs("admin");
  await finance.saveTransactionAction({ id: null, kind: "despesa", category: "Dietes", amount: 7.4, date: "2030-06-01", concertId: "c", member: "", fund: "", notes: "", paidBy: "grup" });
  assert.deepEqual((await txs()).map((t) => t.amount).sort((a, b) => a - b), [7, 13]);
  no(await as("music", sendClaimAction, "c", { title: "X", amount: 5 }), /encara no està disponible/);
  const m = await screen("music"), a = await screen("admin");
  assert.deepEqual([m.claims, m.cents, a.claims, a.cents, a.expenses.length], [null, false, null, false, 2]);
  ok(await as("admin", removeExpenseAction, "c", (await txs())[0].id));
});
