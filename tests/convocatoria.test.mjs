// El comptador de la convocatòria: quants han dit que sí i quants n'hi ha d'anar.
import test from "node:test";
import assert from "node:assert/strict";
import { actAs, freshDb, load } from "./support/app.mjs";

const { calledPeople, callupCount, callupSize, stageMove, isChosen, confirmedPeople, excludedAfterFormation, excludedNames, leftOut, mostDone, noOneLeft, playsAt, seatPerson } = await load("lib/callup.ts");
// Dos cantants, dos baixistes, un que toca bateria i teclat, i dos que no toquen res de la formació.
const plays = { Ana: ["Veu"], Biel: ["veu", "Tuba"], Carla: ["Baix"], "Dídac": ["Baix"], Elna: ["Bateria", "Teclat"], Ferran: ["Guitarra"], Gina: ["Trompeta"], Hug: [] };
const names = Object.keys(plays);
const band = { members: names.map((name) => ({ name, role: "", instruments: plays[name] })), crew: [{ name: "Tec", role: "So" }] };
const slots = ["Veu", "Baix", "Bateria", "Teclat", "Guitarra"].map((instrument, i) => ({ id: "s" + i, instrument }));
const yes = (...list) => Object.fromEntries(list.map((n) => [n, "yes"]));
const count = (att, excl, sl, asg) => { const c = callupCount(band, att, excl, sl, asg).music; return `${c.yes}/${c.total}`; };
const outOf = (excl, sl, asg) => names.filter((n) => excludedNames(band, excl, sl, asg)[n]).join(" ");
// Omple (o buida) places una a una, com a la pantalla.
const start = (excl = {}) => ({ excl: excludedAfterFormation(band, excl, { slots: null, assignments: {} }, { slots, assignments: {} }), asg: {} });
const put = (st, change, sl = slots) => {
  const asg = { ...st.asg, ...change };
  Object.keys(asg).forEach((k) => asg[k] || delete asg[k]);
  return { asg, excl: excludedAfterFormation(band, st.excl, { slots, assignments: st.asg }, { slots: sl, assignments: asg }) };
};

test("en triar una formació només queden fora els que no hi toquen res", () => {
  assert.equal(outOf({}, null, null), "");
  assert.equal(outOf({}, slots, {}), "Gina Hug");
  assert.deepEqual(start().excl, { Gina: true, Hug: true });
  assert.equal(excludedNames(band, {}, slots, {}).Tec, undefined);
});

test("a mesura que s'omplen les places, els que sobren queden fora sols", () => {
  let st = put(start(), { s0: "Ana" });
  assert.equal(outOf(st.excl, slots, st.asg), "Biel Gina Hug");
  st = put(st, { s2: "Elna" }); // encara hi ha dos baixistes per a una plaça
  assert.equal(outOf(st.excl, slots, st.asg), "Biel Gina Hug");
  st = put(st, { s1: "Carla" });
  assert.equal(outOf(st.excl, slots, st.asg), "Biel Dídac Gina Hug");
  st = put(st, { s1: "" }); // en alliberar la plaça tornen els que la poden ocupar
  assert.equal(outOf(st.excl, slots, st.asg), "Biel Gina Hug");
  st = put(st, { s1: "Baixista de fora" }); // un suplent també l'omple
  assert.equal(outOf(st.excl, slots, st.asg), "Biel Carla Dídac Gina Hug");
});

test("qui toca dos instruments hi és mentre en quedi un de lliure", () => {
  const elna = band.members[4];
  assert.equal(leftOut(elna, slots, { s2: "Un altre" }), false);
  assert.equal(leftOut(elna, slots, { s2: "Un altre", s3: "I un altre" }), true);
  assert.equal(leftOut(elna, slots, { s2: "elna", s3: "Un altre" }), false);
});

test("qui s'ha tret o tornat a posar a mà es queda com estava", () => {
  let st = start({ Ferran: true }); // tret a mà, tot i que podria tocar la guitarra
  assert.equal(outOf(st.excl, slots, st.asg), "Ferran Gina Hug");
  st = put({ ...st, excl: { ...st.excl, Gina: false } }, { s0: "Ana" });
  assert.equal(outOf(st.excl, slots, st.asg), "Biel Ferran Hug");
  st = put(st, { s4: "Ferran" }); // si se li dona plaça, hi torna
  assert.equal(outOf(st.excl, slots, st.asg), "Biel Hug");
});

test("en treure la formació tothom torna a estar convocat", () => {
  const none = { slots: null, assignments: {} };
  assert.deepEqual(excludedAfterFormation(band, start().excl, { slots, assignments: {} }, none), {});
  const st = put(start(), { s0: "Ana" });
  assert.deepEqual(excludedAfterFormation(band, st.excl, { slots, assignments: st.asg }, none), {});
});

test("en triar una formació, el total són les seves places, encara que no hi hagi ningú posat", () => {
  assert.equal(count({}, {}, null, null), "0/8");
  assert.equal(count({}, {}, slots, {}), "0/5");
  assert.deepEqual(callupSize(band, {}, slots, {}), { music: 5, crew: 1, total: 6 });
});

test("compten tots els convocats que poden venir, encara que siguin més que les places", () => {
  // Dos baixistes i dos cantants poden venir: mentre hi ha lloc, compten tots.
  assert.equal(count(yes("Ana", "Biel", "Carla", "Dídac", "Elna", "Ferran"), start().excl, slots, {}), "6/5");
});

test("qui queda desconvocat deixa de comptar, encara que hagi dit que sí", () => {
  const att = yes(...names);
  let st = start(); // Gina i Hug no toquen res de la formació
  assert.equal(count(att, st.excl, slots, st.asg), "6/5");
  const seen = [];
  for (const change of [{ s0: "Ana" }, { s1: "Carla" }, { s2: "Elna" }, { s3: "Teclista de fora" }, { s4: "Ferran" }]) {
    st = put(st, change);
    seen.push(count(att, st.excl, slots, st.asg));
  }
  assert.deepEqual(seen, ["5/5", "4/5", "4/5", "4/5", "4/5"]); // el teclista de fora no ha respost
  st = put(st, { s0: "" }); // s'allibera la veu: tornen a comptar els dos cantants
  assert.equal(count(att, st.excl, slots, st.asg), "5/5");
});

test("el total compta el suplent de fora i qui s'ha tornat a posar a mà", () => {
  const st = put(start(), { s0: "Ana", s1: "Suplent de fora" });
  assert.equal(callupSize(band, st.excl, slots, st.asg).music, 5);
  assert.equal(callupSize(band, { ...st.excl, Hug: false }, slots, st.asg).music, 6);
});

test("a dalt hi va la suma de músics i crew, i cada secció compta els seus", () => {
  const att = { ...yes(...names.slice(0, 7), "Tec"), Hug: "no" };
  const all = (sl, a = att, excl = {}) => { const c = callupCount(band, a, excl, sl, {}); return `${c.yes}/${c.total} = ${c.music.yes}/${c.music.total} + ${c.crew.yes}/${c.crew.total}, no ${c.no}`; };
  assert.equal(all(slots), "7/6 = 6/5 + 1/1, no 0"); // Gina i Hug són fora: ni el sí ni el no hi compten
  assert.equal(all(null), "8/9 = 7/8 + 1/1, no 1");
  assert.equal(all([]), "8/9 = 7/8 + 1/1, no 1");
  assert.equal(all(slots, { Tec: "no" }), "0/6 = 0/5 + 0/1, no 1");
  assert.equal(all(null, att, { Tec: true, Ana: true }), "6/7 = 6/7 + 0/0, no 1");
});

test("qui és músic i també crew només compta un cop, com a músic", () => {
  const c = callupCount({ members: [{ name: "Ana" }], crew: [{ name: "ana" }, { name: "Tec" }] }, yes("Ana"), {}, null, {});
  assert.deepEqual([c.yes, c.total, c.music, c.crew], [1, 2, { yes: 1, total: 1 }, { yes: 0, total: 1 }]);
});

test("sense formació, qui s'ha tret de la convocatòria no compta; el crew tret, tampoc", () => {
  const att = yes("Ana", "Biel", "Tec");
  assert.equal(count(att, { Biel: true }, null, null), "1/7");
  assert.deepEqual(confirmedPeople(band, att, { Tec: true }, slots, {}), { music: ["Ana", "Biel"], crew: [], all: ["Ana", "Biel"] });
});

test("si s'edita la formació des del bolo, qui perd la plaça queda fora i qui en guanya una torna", () => {
  const st = put(start(), { s0: "Ana", s4: "Ferran" });
  const edit = (now, sl, before = slots) => {
    const asg = Object.fromEntries(Object.entries(now.asg).filter(([id]) => sl.some((s) => s.id === id)));
    return { asg, excl: excludedAfterFormation(band, now.excl, { slots: before, assignments: now.asg }, { slots: sl, assignments: asg }) };
  };
  const less = slots.filter((s) => s.id !== "s4"), out = edit(st, less);
  assert.deepEqual(out.asg, { s0: "Ana" });
  assert.equal(outOf(out.excl, less, out.asg), outOf(st.excl, slots, st.asg).replace("Biel", "Biel Ferran"));
  // S'hi afegeix una trompeta: la Gina, que no hi cabia, torna a estar convocada.
  const more = [...slots, { id: "s9", instrument: "Trompeta" }], add = edit(st, more);
  assert.deepEqual(add.asg, st.asg);
  assert.ok(!outOf(add.excl, more, add.asg).includes("Gina"));
  // Només moure'ls de lloc no canvia res.
  assert.equal(outOf(edit(st, [...slots].reverse()).excl, slots, st.asg), outOf(st.excl, slots, st.asg));
});

test("els suplents només es recomanen quan ningú del grup no pot tocar l'instrument", () => {
  const left = (ins, asg, att = {}) => noOneLeft(band, ins, slots, asg, att);
  assert.equal(left("Baix", {}), false);
  assert.equal(left("Baix", { s1: "Carla" }), false); // encara queda en Dídac
  assert.equal(left("Baix", { s1: "Carla" }, yes("Dídac")), false);
  assert.equal(left("Baix", { s1: "Carla" }, { "Dídac": "no" }), true);
  assert.equal(left("Baix", {}, { Carla: "no", "Dídac": "no" }), true);
  assert.equal(left("teclat", { s2: "Elna" }), true); // ja té plaça, encara que sigui de bateria
  assert.equal(left("Arpa", {}), true); // al grup no la toca ningú
});

test("a l'equip, primer va el que cadascú ha fet més vegades segons les convocatòries", () => {
  const team = {
    members: [{ name: "Ona", role: "", instruments: ["Tible", "Tenora", "Flabiol"] }, { name: "Pau", role: "", instruments: ["Tenora", "Tible"] }],
    crew: [{ name: "Tec", role: "Backliner, Tècnic de so" }, { name: "Llum", role: "Tècnic de llums" }, { name: "Dos", role: "Backliner, Tècnic de llums" }],
  };
  const cobla = { id: "f", slots: [{ id: "a", instrument: "Tible" }, { id: "b", instrument: "Tenora" }] };
  const gig = (asg, x = {}) => ({ status: "confirmat", attendance: {}, substitutes: {}, convocatoriaExcluded: {}, formationId: "f", formationAssignments: asg, ...x });
  const first = (list, name, does) => mostDone(team, list, [cobla])(name, does).join(" ");
  const ona = team.members[0].instruments, pau = team.members[1].instruments;
  assert.equal(first([], "Ona", ona), "Tible Tenora Flabiol"); // sense dades, com al perfil
  assert.equal(first([gig({ b: "Ona" })], "ona", ona), "Tenora Tible Flabiol");
  assert.equal(first([gig({ b: "Ona" }), gig({ a: "Ona" })], "Ona", ona), "Tible Tenora Flabiol"); // empatats
  // No hi compten els cancel·lats, les places que ja no hi són ni qui ha dit que no.
  for (const x of [{ status: "cancel·lat" }, { attendance: { Ona: "no" } }, { formationId: null }]) assert.equal(first([gig({ b: "Ona" }, x)], "Ona", ona), "Tible Tenora Flabiol");
  // Qui el cobreix, sí.
  assert.equal(first([gig({ a: "Ona" }, { attendance: { Ona: "no" }, substitutes: { Ona: "Pau" } })], "Pau", pau), "Tible Tenora");
  // De la crew només se sap quan cobreix algú altre.
  const crew = (p) => p.role.split(", ");
  assert.equal(first([gig({ a: "Ona" })], "Tec", crew(team.crew[0])), "Backliner Tècnic de so");
  assert.equal(first([gig({}, { attendance: { Llum: "no" }, substitutes: { Llum: "Dos" } })], "Dos", crew(team.crew[2])), "Tècnic de llums Backliner");
});

test("es pot marcar més d'una funció a la crew i més d'un instrument als músics", () => {
  const ona = { name: "Ona", role: "", instruments: ["Tible", "Tenora", "Flabiol"] }, tec = { name: "Tec", role: "Backliner, Tècnic de so, Road mànager" };
  const team = { members: [ona], crew: [tec] }, cobla = { id: "f", slots: [{ id: "a", instrument: "Tible" }, { id: "b", instrument: "Flabiol" }] };
  const roles = (c, slots, asg) => calledPeople(team, c, slots, asg).map((p) => `${p.name}: ${p.roles.join(", ")}`);
  // Sense marcar res, tot el del perfil, com sempre.
  assert.deepEqual(roles({}), ["Ona: Tible, Tenora, Flabiol", "Tec: Backliner, Tècnic de so, Road mànager"]);
  const marks = { Ona: ["Tenora", "Flabiol"], Tec: ["Tècnic de so", "Backliner", "Una que ja no fa"] };
  assert.deepEqual(roles({ personRoles: marks }), ["Ona: Tenora, Flabiol", "Tec: Backliner, Tècnic de so"]);
  // Amb una formació manen les places: en pot tenir més d'una i compta com una sola persona.
  const both = { a: "Ona", b: "Ona" };
  assert.deepEqual(roles({ personRoles: marks }, cobla.slots, both), ["Ona: Tible, Flabiol", "Tec: Backliner, Tècnic de so"]);
  assert.deepEqual(callupSize(team, {}, cobla.slots, both), { music: 1, crew: 1, total: 2 });
  assert.deepEqual([playsAt(ona, cobla.slots, both, marks), playsAt(ona, null, {}, marks), playsAt(ona, null, {}, {})], [["Tible", "Flabiol"], ["Tenora", "Flabiol"], ona.instruments]);
  // I a l'equip va davant el que més s'ha marcat.
  const gig = (x) => ({ status: "confirmat", attendance: {}, substitutes: {}, convocatoriaExcluded: {}, formationId: null, formationAssignments: {}, ...x });
  const first = mostDone(team, [gig({ personRoles: { Ona: ["Flabiol"], Tec: ["Road mànager"] } }), gig({ personRoles: { Ona: ["Flabiol", "Tenora"] } }), gig({ status: "cancel·lat", personRoles: { Tec: ["Backliner"] } })], [cobla]);
  assert.deepEqual(first("Ona", ona.instruments), ["Flabiol", "Tenora", "Tible"]);
  assert.deepEqual(first("Tec", ["Backliner", "Tècnic de so", "Road mànager"]), ["Road mànager", "Backliner", "Tècnic de so"]);
});

test("el que s'ha marcat es desa a part i només ho pot fer qui porta el grup", async () => {
  const db = await freshDb(), { saveConcertAction, setPersonRolesAction } = await load("app/(app)/concerts/actions.ts"), { getConcertById } = await load("lib/data.ts");
  try {
    await db.query("insert into workspaces (id, name) values ('ws', 'Agència de prova')");
    await db.query("insert into bands (id, name, workspace_id, join_code, members) values ('g', 'Grup de prova', 'ws', 'codi', $1)", [JSON.stringify([{ name: "Membre Prova", role: "" }])]);
    await db.query("insert into profiles (clerk_user_id, role, name, workspace_id) values ('jo', 'manager', 'Gestor Prova', 'ws'), ('altre', 'artist', 'Membre Prova', null)");
    await db.query("insert into band_members (band_id, clerk_user_id, member_name) values ('g', 'altre', 'Membre Prova')");
    await db.query("insert into concerts (id, date, time, workspace_id, band_id, band_name, venue, city, amount, status) values ('b', '2031-05-10', '22:00', 'ws', 'g', 'Grup de prova', 'Sala Inventada', 'Girona', 100, 'confirmat')");
    actAs("jo");
    const now = async () => (await getConcertById("ws", "b")).personRoles;
    assert.deepEqual(await now(), {});
    await setPersonRolesAction("b", { Tec: ["Backliner", " Backliner ", "Tècnic de so", ""], Buit: [] });
    assert.deepEqual(await now(), { Tec: ["Backliner", "Tècnic de so"] });
    // Desar el bolo des d'un altre lloc no ho esborra.
    await saveConcertAction({ id: "b", bandId: "g", bandName: "Grup de prova", date: "2031-05-10", time: "22:00", venue: "Sala Inventada", city: "Girona", amount: 100, status: "confirmat" });
    assert.deepEqual(await now(), { Tec: ["Backliner", "Tècnic de so"] });
    actAs("altre");
    await assert.rejects(setPersonRolesAction("b", {}));
    actAs("jo");
    assert.deepEqual(await now(), { Tec: ["Backliner", "Tècnic de so"] });
  } finally { await db.close(); }
});

test("la resposta d'una altra persona la pot marcar qui edita els esdeveniments, sense tocar res més", async () => {
  const db = await freshDb(), { setPersonCallupAction, setConvocatoriaAction } = await load("app/(app)/concerts/actions.ts");
  const PERMS = { res: {}, admin: { admin: true }, edita: { events: true }, diners: { finances: true }, veu: { seeAllEvents: true } }, nom = (id) => "Prova " + id;
  try {
    await db.query("insert into workspaces (id, name) values ('ws', 'Agència de prova'), ('ws2', 'Una altra')");
    await db.query("insert into bands (id, name, workspace_id, join_code, members, crew) values ('g', 'Grup de prova', 'ws', 'codi', $1, $2)",
      [JSON.stringify(Object.keys(PERMS).map((id) => ({ name: nom(id), role: "", perms: PERMS[id] }))), JSON.stringify([{ name: "Tec Prova", role: "Tècnic de so" }])]);
    await db.query("insert into profiles (clerk_user_id, role, name, workspace_id, agency_owner) values ('gestor', 'manager', 'Gestor Prova', 'ws', true), ('gestor2', 'manager', 'De fora', 'ws2', true)");
    for (const id of Object.keys(PERMS)) {
      await db.query("insert into profiles (clerk_user_id, role, name) values ($1, 'artist', $2)", [id, nom(id)]);
      await db.query("insert into band_members (band_id, clerk_user_id, member_name) values ('g', $1, $2)", [id, nom(id)]);
    }
    await db.query(`insert into concerts (id, date, time, workspace_id, band_id, band_name, venue, city, amount, status, attendance, no_substitute)
      values ('b', '2031-05-10', '22:00', 'ws', 'g', 'Grup de prova', 'Sala Inventada', 'Girona', 100, 'confirmat', '{"Prova admin":"yes"}', '{"Prova res":true}')`);
    const row = async () => (await db.query("select * from concerts where id='b'")).rows[0], before = await row();
    const can = [];
    for (const who of [...Object.keys(PERMS), "gestor", "gestor2"]) { actAs(who); try { await setPersonCallupAction("b", nom("res"), { answer: "no" }); can.push(who); } catch { /* no pot */ } }
    assert.deepEqual(can, ["admin", "edita", "gestor"]);
    actAs("edita");
    await assert.rejects(setConvocatoriaAction("b", {}, {}), undefined, "desar-ho tot de cop, només admins");
    // Dues persones responen alhora: hi queden totes dues, i la que ja hi havia.
    await Promise.all([setPersonCallupAction("b", "Tec Prova", { answer: "yes" }), setPersonCallupAction("b", nom("veu"), { answer: "potser" })]);
    assert.deepEqual((await row()).attendance, { "Prova admin": "yes", "Prova res": "no", "Tec Prova": "yes", "Prova veu": "potser" });
    // Un suplent nou comença sense confirmar.
    const subs = async () => { const r = await row(); return [r.substitutes, r.substitute_confirmed, r.no_substitute]; };
    await setPersonCallupAction("b", nom("res"), { confirmed: true });
    assert.deepEqual(await subs(), [{}, {}, { "Prova res": true }], "sense suplent no hi ha res per confirmar");
    await setPersonCallupAction("b", nom("res"), { substitute: " Suplent Inventat " });
    await setPersonCallupAction("b", nom("res"), { confirmed: true });
    assert.deepEqual(await subs(), [{ "Prova res": "Suplent Inventat" }, { "Prova res": true }, {}]);
    await setPersonCallupAction("b", nom("res"), { substitute: "Suplent Inventat" });
    assert.deepEqual((await subs())[1], { "Prova res": true }, "és el mateix: segueix confirmat");
    await setPersonCallupAction("b", nom("res"), { substitute: "Una altra" });
    assert.deepEqual(await subs(), [{ "Prova res": "Una altra" }, {}, {}]);
    // Si al final està disponible, el suplent marxa; i es pot treure la resposta.
    await setPersonCallupAction("b", nom("res"), { answer: "yes" });
    assert.deepEqual(await subs(), [{}, {}, {}]);
    await setPersonCallupAction("b", nom("res"), { answer: null });
    for (const [name, change] of [["Algú de fora", { answer: "yes" }], [nom("res"), { answer: "vés a saber" }], [nom("res"), { answer: "yes", substitute: "X" }]]) await assert.rejects(setPersonCallupAction("b", name, change));
    const after = await row(), rest = (r) => Object.fromEntries(Object.entries(r).filter(([k]) => !["attendance", "substitutes", "substitute_confirmed", "no_substitute", "updated_at"].includes(k)));
    assert.deepEqual(after.attendance, { "Prova admin": "yes", "Tec Prova": "yes", "Prova veu": "potser" });
    assert.deepEqual(rest(after), rest(before), "la resta del bolo, igual");
  } finally { await db.close(); }
});

test("en posar algú en una plaça, qui hi havia va a la que ell deixa, si la toca", () => {
  const two = [...slots, { id: "s5", instrument: "Baix" }], can = (n, i) => plays[n].some((x) => x.toLowerCase() === i.toLowerCase());
  const all = { s1: "Carla", s5: "Dídac", s0: "Ana" };
  assert.deepEqual(seatPerson(two, all, "s1", "Dídac", can), { s1: "Dídac", s5: "Carla", s0: "Ana" });
  // Una plaça d'un altre instrument no l'hi treu la que ja té.
  assert.deepEqual(seatPerson(slots, { s2: "Elna" }, "s3", "Elna", can), { s2: "Elna", s3: "Elna" });
  // Arrossegat des d'una plaça, sí; i qui no toca aquell instrument, no s'hi queda.
  assert.deepEqual(seatPerson(slots, { s2: "Elna", s0: "Ana" }, "s0", "Elna", can, "s2"), { s0: "Elna" });
  assert.equal(seatPerson(two, all, "s1", "Carla", can), all);
});

const { callupPeople, callupPick } = await load("components/CallupList.tsx");
const listed = (over = {}) => callupPeople({ members: band.members, crew: band.crew, slots, assignments: { s1: "Carla", s0: "Ana" }, excluded: {}, attendance: { Ana: "yes", Carla: "no" }, roles: {}, isOut: (n) => ["Gina", "Hug"].includes(n), substitutes: {}, confirmed: {}, photos: {}, account: () => undefined, ...over });
test("la llista: per l'ordre de les places, cadascú amb el que ha dit, i al final els no convocats", () => {
  const { music, crew } = listed();
  assert.equal(music.map((p) => p.name).join(" "), "Ana Carla Biel Dídac Elna Ferran Gina Hug");
  assert.deepEqual(music.map((p) => p.said).slice(0, 3), ["yes", "no", "wait"]);
  assert.deepEqual([music.at(-1).said, crew.map((p) => p.name + p.said).join()], ["out", "Tecwait"]);
});
test("a la llista hi ha tots els instruments, i més marcat el d'aquell dia", () => {
  const elna = listed({ assignments: { s2: "Elna" } }).music.find((p) => p.name === "Elna");
  assert.deepEqual(elna.does, [{ name: "Bateria", now: true }, { name: "Teclat", now: false }]);
});
test("amb el nom, només el que se sap que farà aquell dia", () => {
  const now = (over, name, side = "music") => listed({ isOut: () => false, assignments: {}, ...over })[side].find((p) => p.name === name).does.filter((x) => x.now).map((x) => x.name);
  // Amb una formació: les places que té; sense cap, només icones, encara que només sàpiga una cosa.
  assert.deepEqual(now({ assignments: { s1: "Carla" } }, "Carla"), ["Baix"]);
  assert.deepEqual(now({}, "Carla"), []);
  const two = [{ id: "a", instrument: "Teclat" }, { id: "b", instrument: "Bateria" }];
  assert.deepEqual(now({ slots: two, assignments: { a: "Elna", b: "Elna" } }, "Elna"), ["Teclat", "Bateria"]);
  // Sense formació: el que s'ha marcat; si no s'ha dit i només sap una cosa, aquella; si en sap més, cap.
  const free = { slots: null };
  assert.deepEqual(now({ ...free, roles: { Elna: ["Teclat"] } }, "Elna"), ["Teclat"]);
  assert.deepEqual(now(free, "Elna"), []);
  assert.deepEqual(now(free, "Carla"), ["Baix"]);
  // El crew no va per places; i qui no està convocat, només icones.
  const crew = [{ name: "Tres", role: "So, Llums, Càrrega" }, { name: "Una", role: "So" }];
  assert.deepEqual(now({ crew, roles: { Tres: ["So", "Llums"] } }, "Tres", "crew"), ["So", "Llums"]);
  assert.deepEqual(now({ crew }, "Tres", "crew"), []);
  assert.deepEqual(now({ crew }, "Una", "crew"), ["So"]);
  assert.deepEqual(now({ ...free, isOut: () => true }, "Carla"), []);
});
test("triat és qui té plaça o s'ha convocat a mà, el mateix que compta la convocatòria", () => {
  const chosen = (over) => listed({ isOut: () => false, ...over }).music.filter((p) => p.chosen).map((p) => p.name).join(" ");
  assert.equal(chosen({}), "Ana Carla"); // qui ha dit que no també hi té la plaça; els altres encara podrien anar-hi
  assert.equal(chosen({ excluded: { Gina: false } }), "Ana Carla Gina");
  assert.equal(chosen({ slots: null }).split(" ").length, band.members.length);
  assert.equal(chosen({ slots: null, isOut: (n) => n === "Gina" }).includes("Gina"), false);
  const asg = { s1: "Carla", s0: "Ana" }, n = callupSize(band, { Gina: false }, slots, asg).music;
  assert.equal(n, slots.length + 1);
  assert.equal(band.members.filter((m) => isChosen(m.name, { Gina: false }, slots, asg)).length, 3);
});
test("qui té plaça sense ser del grup també hi surt, i el dia no disponible només si es passa", () => {
  const { music } = listed({ assignments: { s4: "Suplent Inventat" }, unavail: { Biel: "viatge" } });
  assert.equal(music[0].name + music[0].guest, "Suplent InventatSuplent");
  assert.match(music.find((p) => p.name === "Biel").warn, /viatge/);
  assert.equal(listed().music.find((p) => p.name === "Biel").warn, undefined);
});
test("el suplent de qui no pot venir surt just a sota seu, a la crew i als músics", () => {
  const crew = [{ name: "Tec", role: "So" }, { name: "Llum", role: "Llums" }], rows = (over, side = "crew") => listed({ crew, attendance: { Tec: "no", Llum: "no", Carla: "no" }, ...over })[side].map((p) => [p.name, p.guest || "", p.said, p.cover || ""].join("|"));
  const over = { substitutes: { Tec: "Pau Inventat" } };
  assert.deepEqual(rows(over), ["Tec||no|", "Pau Inventat|Suplent de Tec|wait|", "Llum||no|"]);
  assert.equal(rows({ ...over, confirmed: { Tec: true } })[1], "Pau Inventat|Suplent de Tec|yes|");
  const pau = listed({ crew, attendance: { Tec: "no" }, ...over }).crew[1];
  assert.deepEqual([pau.does, pau.covers, pau.chosen], [[{ name: "So", now: true }], "Tec", true]);
  assert.equal(rows({ substitutes: { Carla: "Mar Inventada" } }, "music").slice(0, 3).join(" "), "Ana||wait| Carla||no| Mar Inventada|Suplent de Carla|wait|");
  // El mateix per a dos, un sol cop; algú que ja surt a la llista, sense repetir-lo.
  const both = listed({ crew, attendance: { Tec: "no", Llum: "no" }, substitutes: { Tec: "Pau Inventat", Llum: "pau inventat" } }).crew;
  assert.deepEqual([both.length, both[1].guest, both[1].does.length], [3, "Suplent de Tec, Llum", 2]);
  assert.deepEqual(rows({ attendance: { Tec: "no" }, substitutes: { Tec: "Llum" } }), ["Tec||no|Hi va Llum, per confirmar", "Llum||wait|"]);
  // Si qui no podia ara diu que sí, el suplent ja no hi és.
  assert.equal(rows({ ...over, attendance: { Tec: "yes" } }).length, 2);
});
test("en tocar una plaça, tota la formació queda a dalt i la gent a sota", () => {
  // Un mòbil: 106 px de capçalera; l'escenari fa 370 i la primera fila d'instruments en comença 120 més avall.
  const at = { stage: 450, first: 570, last: 760, list: 900, people: 1190, top: 106, bottom: 720 };
  const by = stageMove(at);
  assert.equal(at.first - by, 106 + 12, "fins on es pot sense tapar cap instrument");
  // Amb una pantalla prou alta, tot l'escenari sencer; i si ja es veu tot, no es mou.
  assert.equal(at.stage - stageMove({ ...at, bottom: 1000 }), 116);
  assert.equal(stageMove({ ...at, last: 690, people: 700 }), 0);
  // Si la formació ha quedat amagada a dalt, torna a baixar-hi.
  assert.ok(stageMove({ ...at, stage: 0, first: 60, last: 250, list: 400, people: 600 }) < 0);
  // Un mòbil de costat, on no cap tot: la línia de la plaça triada i, a sota, la gent.
  assert.equal(at.list - stageMove({ ...at, bottom: 375 }), 106 + 62);
  // A l'ordinador la llista és al costat: tampoc no s'amaga.
  assert.equal(stageMove({ ...at, stage: 250, first: 370, last: 560, list: 130, people: 800 }), 24);
  assert.equal(stageMove({ ...at, stage: 250, first: 370, last: 735, list: 200, people: 400 }), 94, "i si la formació surt tallada per baix, s'hi baixa");
});
test("la plaça triada diu qui hi ha ara, o res si ja no existeix", () => {
  assert.equal(callupPick(slots, { s1: "Carla" }, "s1").person, "Carla");
  assert.equal(callupPick(slots, {}, "s0").person, "");
  assert.equal(callupPick(slots, {}, "fora"), null);
});
