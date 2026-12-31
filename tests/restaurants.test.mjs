// Punt 15: els restaurants de Dietes, el vincle amb Horaris i què en pot veure i
// canviar el promotor (src/lib/meals.ts). Tot amb dades inventades.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { freshDb, load } from "./support/app.mjs";

let db, f, m, rs, trips, data, merge;
before(async () => {
  db = await freshDb();
  [f, m, rs, trips, data, merge] = await Promise.all(["app/f/actions.ts", "lib/meals.ts", "lib/route-sheet.ts", "lib/trips.ts", "lib/trips-data.ts", "lib/share-merge.ts"].map((x) => load(x)));
});
after(() => db.close());

const phase = (name, start = "", end = "") => ({ phase: name, start, end });
const line = (list) => list.map((p) => [p.phase, p.start, p.end].filter(Boolean).join(" "));
const DAY = [phase("Arribada", "17:00"), phase("Prova", "18:00", "19:00"), phase("Concert"), phase("Recollida", "00:30")];
const FONDA = { id: "a", value: "La Fonda Inventada", location: "Carrer Fals 3, Vilaprova", lat: 41.9, lon: 2.8, meal: "sopar" };
const sheet = (meals, extra = {}, schedule = [...DAY, phase("Sopar", "20:30")]) => ({ lloc: [], contacts: [], tecnic: [], schedule, hospitalitat: [{ label: "Dietes", value: "12 menús", included: true, meals, ...extra }, { label: "Allotjament", value: "" }] });
const norm = (x) => rs.normalizeRouteSheet(x, {});

test("l'hora d'un àpat és l'inici de la seva fase: canviar-la en un lloc la canvia a l'altre", () => {
  const schedule = [...DAY, phase("  SOPAR ", "20:30", "21:30")];
  assert.equal(m.mealTime(schedule, "sopar"), "20:30");
  const later = m.withMealTime(schedule, "sopar", "21:00", "22:30");
  assert.deepEqual(line(later).at(-1), "  SOPAR  21:00 21:30");
  assert.equal(later.length, schedule.length);
  assert.equal(m.mealTime(later, "sopar"), "21:00");
  assert.equal(m.mealTime(m.withMealTime(later, "sopar", "", "22:30"), "sopar"), ""); // treure l'hora no treu la fase
  assert.equal(m.mealTime(schedule, "dinar"), "");
  assert.equal(m.mealTime(schedule, undefined), "");
});

test("un àpat que no és a Horaris s'hi crea al seu lloc per hora, sense fi", () => {
  const put = (meal, time, list = DAY, exact = "22:30") => line(m.withMealTime(list, meal, time, exact));
  assert.deepEqual(put("sopar", "20:30"), ["Arribada 17:00", "Prova 18:00 19:00", "Sopar 20:30", "Concert", "Recollida 00:30"]);
  assert.deepEqual(put("dinar", "14:00"), ["Dinar 14:00", "Arribada 17:00", "Prova 18:00 19:00", "Concert", "Recollida 00:30"]);
  assert.deepEqual(put("sopar", "23:45"), ["Arribada 17:00", "Prova 18:00 19:00", "Concert", "Sopar 23:45", "Recollida 00:30"]);
  assert.deepEqual(put("sopar", "01:00"), ["Arribada 17:00", "Prova 18:00 19:00", "Concert", "Recollida 00:30", "Sopar 01:00"]);
  assert.deepEqual(put("sopar", "21:00", []), ["Sopar 21:00"]);
  assert.deepEqual(put("sopar", ""), line(DAY));
});

test("en dir que sí a Dietes no s'obre cap casella: només hi queden els restaurants posats", () => {
  const blank = { id: "b", value: " ", meal: "dinar" };
  assert.deepEqual(m.filledMeals([]), []);
  assert.deepEqual(m.filledMeals([blank, FONDA]), [FONDA]);
  assert.equal(m.filledMeals([{ ...blank, arrangedBy: "grup" }, { ...blank, noArrival: true }]).length, 2); // ja s'hi havia dit alguna cosa
});

test("«Afegir restaurant» proposa l'àpat d'Horaris que encara no en té, i n'hi ha un per àpat", () => {
  const two = [phase("Sopar", "21:00"), phase("dinar"), phase("Prova")], first = m.newMeal(two, []);
  assert.deepEqual([first.meal, m.newMeal(two, [first]).meal, first.value], ["dinar", "sopar", ""]);
  assert.equal(m.newMeal([phase("Sopar")], []).meal, "sopar");
  assert.equal(m.newMeal([phase("Sopar")], [FONDA]).meal, undefined);
  const odd = m.cleanMeals([{ id: "a", value: "u", meal: "sopar" }, { id: "a", value: 7, meal: "sopar" }, null, { value: "x", meal: "berenar", extra: 1 }, { value: "quart" }]);
  assert.deepEqual(odd, [{ id: "a", value: "u", meal: "sopar" }, { id: "m2", value: "" }, { id: "m3", value: "x" }]);
});

test("els detalls de Dietes es conserven, i canviar-li el nom no perd els restaurants", () => {
  const out = norm(sheet([FONDA])), row = out.hospitalitat[0];
  assert.deepEqual([row.value, row.included, row.dietes, row.meals], ["12 menús", true, true, [FONDA]]);
  const renamed = norm({ ...out, hospitalitat: [{ label: "Dietes", value: "" }, { ...row, label: "Menjars" }] });
  assert.equal(m.dietesIndex(renamed.hospitalitat), 1);
  assert.equal(renamed.hospitalitat[1].meals.length, 1);
  assert.equal(m.dietesIndex([{ label: "Catering", value: "" }]), -1);
  assert.equal(rs.rsItemHasContent("hospitalitat", { label: "Dietes", value: "", meals: [FONDA] }), true);
});

test("«Desa com a predeterminat» no copia els restaurants", () => {
  const strip = (x) => JSON.stringify(rs.stripSectionForDefault("hospitalitat", x));
  const rows = norm(sheet([FONDA])).hospitalitat;
  assert.doesNotMatch(strip(rows), /meals|Fonda|dietes/);
  assert.match(strip([{ ...rows[0], label: "Menjars" }]), /"dietes":true/);
});

test("al full de ruta i al dia de bolo surten els que tenen lloc, amb mapa si és una adreça", () => {
  const list = [FONDA, { id: "b", value: "Pizzes al camerino", asText: true, meal: "dinar" }, { id: "c", value: "  ", meal: "esmorzar" }];
  const out = m.shownMeals(norm(sheet(list)));
  assert.deepEqual(out.map((x) => [x.name, x.time, x.value, !!x.href]), [["Dinar", "", "Pizzes al camerino", false], ["Sopar", "20:30", "La Fonda Inventada", true]]);
  assert.match(out[1].href, /^https:\/\/.*google/);
  assert.equal(m.shownMeals(norm(sheet([{ id: "d", value: "Carrer Nou 2, Vilaprova" }])))[0].href.startsWith("https://"), true);
  assert.deepEqual(m.shownMeals(norm(sheet(list, { included: false }))), []);
  assert.deepEqual(m.shownMeals(null), []);
});

test("cada àpat pot comptar o no per a l'hora d'arribada, i una «Arribada» mana", () => {
  const due = (meals, schedule, extra) => {
    const raw = norm(sheet(meals, extra, schedule)), c = { time: "22:00", exactTime: "22:30", kind: "bolo" };
    return trips.defaultArrival({ date: "2031-05-10", arrival: data.routeSheetArrival(raw), schedule: data.routeSheetSchedule(raw, c), exactTime: "22:30" }).time;
  };
  const day = [phase("Sopar", "19:00"), phase("Prova", "20:00"), phase("Concert")];
  const off = { ...FONDA, noArrival: true };
  assert.equal(due([FONDA], day), "18:30");
  assert.equal(due([off], day), "19:30");
  assert.equal(due([off], day, { included: false }), "18:30"); // sense dietes, com sempre
  assert.equal(due([off], [phase("Sopar", "19:00"), phase("Concert")]), "22:00");
  assert.equal(due([off], [phase("Arribada", "17:15"), ...day]), "17:15");
  assert.equal(data.routeSheetSchedule(norm(sheet([off], {}, day)), { time: "", exactTime: "22:30", kind: "bolo" }).length, 3); // als horaris hi surt igual
});

const HOTEL = { label: "Allotjament", value: "Hotel Inventat", included: true, arrangedBy: "grup", phone: "600000000", location: "Carrer Secret 1", lat: 41, lon: 2, checkIn: "15:00", stay: true };
const MINE = { ...FONDA, arrangedBy: "grup", noArrival: true };
const stored = () => { const x = sheet([MINE, { id: "b", value: "Bar Prova", meal: "dinar", arrangedBy: "promotor", location: "Plaça 1", lat: 41, lon: 2 }]); x.hospitalitat[1] = HOTEL; return norm(x); };
const ALL = ["schedule", "hospitalitat"];

test("al promotor no li arriba l'adreça ni el telèfon del que porta el grup", () => {
  const seen = JSON.stringify(m.promoterView(stored()));
  assert.doesNotMatch(seen, /Secret|600000000|Carrer Fals|noArrival|15:00/);
  assert.match(seen, /Hotel Inventat/);
  assert.match(seen, /La Fonda Inventada/);
  assert.match(seen, /Plaça 1/); // el seu, sencer
});

test("desar el formulari sense tocar res no canvia el que hi ha", () => {
  const cur = stored(), view = m.promoterView(cur);
  const next = merge.mergePromoterSheet(cur, { schedule: view.schedule, hospitalitat: view.hospitalitat }, ALL);
  assert.deepEqual(next.hospitalitat, cur.hospitalitat);
  assert.deepEqual(next.schedule, cur.schedule);
});

test("el que porta el grup, el promotor no ho pot canviar ni treure", () => {
  const cur = stored(), view = m.promoterView(cur), [dietes, hotel] = structuredClone(view.hospitalitat);
  Object.assign(dietes.meals[0], { value: "Un altre", meal: "dinar", location: "Enlloc" });
  Object.assign(hotel, { value: "Un altre hotel", phone: "1", included: false });
  const next = merge.mergePromoterSheet(cur, { hospitalitat: [dietes, hotel] }, ALL).hospitalitat;
  assert.deepEqual(next[0].meals[0], cur.hospitalitat[0].meals[0]);
  assert.deepEqual(next[1], { ...cur.hospitalitat[1], included: false });
  // Ni treient el restaurant, ni la fila sencera, ni canviant-li el nom.
  const gone = merge.mergePromoterSheet(cur, { hospitalitat: [{ ...dietes, label: "Menjars", meals: [] }, hotel] }, ALL).hospitalitat[0];
  assert.deepEqual([gone.label, gone.dietes, gone.meals.map((x) => x.id)], ["Menjars", true, ["a"]]);
  const row = merge.mergePromoterSheet(cur, { hospitalitat: [hotel] }, ALL).hospitalitat;
  assert.deepEqual(row.map((x) => [x.label, x.meals?.map((y) => y.id)]), [["Dietes", ["a"]], ["Allotjament", undefined]]);
});

test("si el promotor passa a portar-ho ell, el que no veia no s'esborra; amb un altre nom, sí", () => {
  const cur = stored(), [dietes, hotel] = m.promoterView(cur).hospitalitat;
  const save = (from, h, d = dietes) => merge.mergePromoterSheet(from, { hospitalitat: [d, h] }, ALL);
  const own = m.patchOwned(hotel, { arrangedBy: "promotor" });
  const one = save(cur, own);
  assert.deepEqual([one.hospitalitat[1].phone, one.hospitalitat[1].location, one.hospitalitat[1].arrangedBy], ["600000000", "Carrer Secret 1", "promotor"]);
  const two = save(one, m.patchOwned(own, { phone: "611111111" })); // un segon desat a la mateixa pàgina
  assert.deepEqual([two.hospitalitat[1].phone, two.hospitalitat[1].checkIn, two.hospitalitat[1].hidden], ["611111111", "15:00", undefined]);
  const other = save(one, m.patchOwned(own, { value: "Hostal Nou", location: "" })).hospitalitat[1];
  assert.deepEqual([other.value, other.phone, other.checkIn], ["Hostal Nou", undefined, undefined]);
  const meal = save(cur, hotel, { ...dietes, meals: [m.patchOwned(dietes.meals[0], { arrangedBy: "promotor" }), dietes.meals[1]] }).hospitalitat[0].meals[0];
  assert.deepEqual([meal.location, meal.arrangedBy, meal.noArrival], [FONDA.location, "promotor", true]);
});

test("de punta a punta: el promotor afegeix un restaurant i l'hora queda als horaris", async () => {
  await db.query("insert into workspaces (id, name) values ('ws', 'Agència de prova')");
  await db.query("insert into bands (id, name, workspace_id, join_code, members) values ('g', 'Grup de prova', 'ws', 'codi', '[]')");
  await db.query("insert into concerts (id, date, time, workspace_id, band_id, band_name, venue, city, amount, status, kind, route_sheet) values ('b', '2031-05-10', '22:00', 'ws', 'g', 'Grup de prova', 'Sala Inventada', 'Vilaprova', 1500, 'confirmat', 'bolo', $1)", [JSON.stringify(sheet([], {}, DAY))]);
  await db.query("insert into share_links (id, workspace_id, concert_id, scope, sections, expires_at) values ('t', 'ws', 'b', 'both', null, now() + interval '1 day'), ('h', 'ws', 'b', 'both', '[\"hospitalitat\"]', now() + interval '1 day')");
  const cur = norm((await db.query("select route_sheet as x from concerts where id='b'")).rows[0].x);
  const hospitalitat = [{ ...cur.hospitalitat[0], meals: [{ id: "z", value: "Can Prova", meal: "sopar", arrangedBy: "promotor" }] }, cur.hospitalitat[1]];
  const schedule = m.withMealTime(cur.schedule, "sopar", "20:30", "22:30");
  const read = async () => (await db.query("select route_sheet as x from concerts where id='b'")).rows[0].x;
  // Un enllaç sense Horaris no en pot canviar l'hora, encara que l'enviï.
  assert.equal((await f.submitShareFormAction("h", { routeSheet: { schedule, hospitalitat } })).ok, true);
  assert.deepEqual([m.shownMeals(await read())[0].value, m.shownMeals(await read())[0].time], ["Can Prova", ""]);
  assert.equal((await f.submitShareFormAction("t", { routeSheet: { schedule, hospitalitat } })).ok, true);
  assert.equal(m.shownMeals(await read())[0].time, "20:30");
  assert.equal((await read()).hospitalitat[0].value, "12 menús");
});

test("triar l'àpat d'un restaurant el posa als horaris, sense hora, i la primera hora el porta al seu lloc", () => {
  const sopar = [{ id: "a", value: "", meal: "sopar" }];
  const put = m.withMealPhases(DAY, [], sopar, "22:30");
  assert.deepEqual(line(put), ["Arribada 17:00", "Prova 18:00 19:00", "Sopar", "Concert", "Recollida 00:30"]);
  assert.equal(put[2].start, "");
  assert.equal(m.withMealPhases(put, [], sopar, "22:30"), put); // no surt dos cops
  assert.deepEqual(line(m.withMealTime(put, "sopar", "17:30", "22:30")), ["Arribada 17:00", "Sopar 17:30", "Prova 18:00 19:00", "Concert", "Recollida 00:30"]);
  const typed = put.map((p) => (p.phase === "Sopar" ? { ...p, start: "23:15" } : p)); // l'hora posada des dels horaris
  const settled = m.settleMeals(typed, "22:30");
  assert.deepEqual(line(settled), ["Arribada 17:00", "Prova 18:00 19:00", "Concert", "Sopar 23:15", "Recollida 00:30"]);
  assert.ok(settled.every((p) => !("auto" in p)));
  assert.equal(m.settleMeals(settled, "22:30"), settled);
  assert.equal(line(m.withMealTime(settled, "sopar", "18:30", "22:30"))[3], "Sopar 18:30"); // només la primera vegada
  const moved = [{ ...put[2], auto: "moved" }, ...DAY]; // moguda a mà: es queda on és
  assert.equal(line(m.withMealTime(moved, "sopar", "21:00", "22:30"))[0], "Sopar 21:00");
});

test("si es corregeix l'àpat o es treu el restaurant, marxa la fase buida creada sola, i cap altra", () => {
  const meal = (k) => [{ id: "a", value: "", meal: k }], dinar = m.withMealPhases(DAY, [], meal("dinar"), "");
  assert.deepEqual(line(m.withMealPhases(dinar, meal("dinar"), meal("sopar"), "")).filter((x) => /Dinar|Sopar/.test(x)), ["Sopar"]);
  assert.deepEqual(line(m.withMealPhases(dinar, meal("dinar"), [], "")), line(DAY));
  for (const fill of [{ start: "14:00" }, { end: "15:00" }, { notes: "Al camerino" }, { highlight: true }, { phase: "Dinar equip" }]) {
    const full = dinar.map((p) => (p.phase === "Dinar" ? { ...p, ...fill } : p));
    assert.equal(m.withMealPhases(full, meal("dinar"), [], ""), full, JSON.stringify(fill));
  }
  const own = [phase("Dinar"), ...DAY]; // ja hi era, encara que sigui buida
  assert.equal(m.withMealPhases(own, meal("dinar"), [], ""), own);
});

test("«Sopar músics» i «Dinar equip» també són l'àpat; «Després de sopar» no", () => {
  assert.deepEqual(["Sopar músics", "Dinar equip", "SOPAR (tècnics)", "Després de sopar", "Dinarot", "Sopars"].map(m.mealOf), ["sopar", "dinar", "sopar", undefined, undefined, undefined]);
  const day = [phase("Sopar músics", "20:00"), phase("Després de sopar", "22:00")];
  assert.equal(m.withMealPhases(day, [], [{ id: "a", value: "", meal: "sopar" }], ""), day);
  assert.deepEqual(line(m.withMealTime(day, "sopar", "20:45", "")), ["Sopar músics 20:45", "Després de sopar 22:00"]);
  assert.equal(m.mealTime([...day, phase("Sopar", "21:00")], "sopar"), "21:00"); // si hi són totes dues, la que se'n diu just així
});
