// Les partitures d'una cançó segueixen el seu instrument i no en queda mai cap
// d'amagada (src/lib/song-instruments.ts i saveSongAction), amb dades inventades.
import test, { before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { actAs, freshDb, load } from "./support/app.mjs";

const I = await load("lib/song-instruments.ts");
const { saveSongAction } = await load("app/(app)/grup/songs-actions.ts");
const { getSong } = await load("lib/songs.ts");

// Fa com el creador de cançons: una llista, uns fitxers i els canvis sense desar.
function studio(list, files) {
  let moved = {};
  const refs = Object.entries(files).map(([id, instrument]) => ({ id, instrument }));
  const change = (c) => { moved = I.moveFiles(list, refs, moved, c.rename); list = c.list; return s; };
  const where = () => I.filesByInstrument(list, refs, moved);
  const s = {
    add: (n) => change(I.addInstrument(list, n)),
    remove: (n) => change(I.removeInstrument(list, n, Object.values(where()).includes(n))),
    restore: (n) => change(I.restoreInstrument(list, n)),
    where, get list() { return list; }, get stray() { return I.strayInstruments(list, refs, moved); }, get save() { return I.filesToRename(list, refs, moved); },
  };
  return s;
}
// Tot fitxer ha de sortir a algun lloc del creador: un instrument, tothom, pistes o fora de la llista.
const allVisible = (s) => Object.values(s.where()).every((n) => [...s.list, ...s.stray, I.ALL_VOICES, I.BACKING_TRACK].includes(n));

test("un segon clarinet no amaga les partitures del primer", () => {
  const s = studio(["Clarinet", "Trompeta"], { a: "Clarinet", b: "Clarinet", c: "Trompeta" }).add("Clarinet");
  assert.deepEqual(s.list, ["Clarinet 1", "Clarinet 2", "Trompeta"]);
  assert.deepEqual(s.where(), { a: "Clarinet 1", b: "Clarinet 1", c: "Trompeta" });
  assert.deepEqual(s.save, { a: "Clarinet 1", b: "Clarinet 1" });
  assert.deepEqual(s.stray, []);
  s.add("clarinet");
  assert.deepEqual(s.list, ["Clarinet 1", "Clarinet 2", "Clarinet 3", "Trompeta"]);
});

test("treure'l abans de desar ho deixa com estava", () => {
  const s = studio(["Clarinet"], { a: "Clarinet" }).add("Clarinet").remove("Clarinet 2");
  assert.deepEqual([s.list, s.where(), s.save], [["Clarinet"], { a: "Clarinet" }, {}]);
});

test("treure el primer, que no té res: el segon es queda sol i les seves partitures amb ell", () => {
  const s = studio(["Clarinet 1", "Clarinet 2"], { b: "Clarinet 2" }).remove("Clarinet 1");
  assert.deepEqual([s.list, s.save], [["Clarinet"], { b: "Clarinet" }]);
  s.add("Clarinet");
  assert.deepEqual([s.list, s.where()], [["Clarinet 1", "Clarinet 2"], { b: "Clarinet 1" }]);
});

test("treure un instrument amb partitures: surten a part i no es barregen amb les de l'altre", () => {
  const s = studio(["Clarinet 1", "Clarinet 2"], { a: "Clarinet 1", b: "Clarinet 2" }).remove("Clarinet 1");
  assert.deepEqual([s.list, s.stray, s.where(), s.save], [["Clarinet 2"], ["Clarinet 1"], { a: "Clarinet 1", b: "Clarinet 2" }, {}]);
  s.restore("Clarinet 1");
  assert.deepEqual([s.list, s.stray], [["Clarinet 1", "Clarinet 2"], []]);
  const t = studio(["Violí", "Veu"], { v: "Violí" }).remove("Violí");
  assert.deepEqual([t.list, t.stray], [["Veu"], ["Violí"]]);
  assert.deepEqual([t.restore("Violí").list, t.stray, t.save], [["Veu", "Violí"], [], {}]);
});

test("les que ja estaven amagades tornen a sortir", () => {
  const s = studio(["Clarinet 1", "Clarinet 2", "Veu"], { a: "Clarinet", b: "Tuba", c: "", d: "Totes les veus", e: "Backing track", f: "veu", g: "Clarinet 3" });
  assert.deepEqual(s.where(), { a: "Clarinet 1", b: "Tuba", c: "Totes les veus", d: "Totes les veus", e: "Backing track", f: "Veu", g: "Clarinet 3" });
  assert.deepEqual(s.stray, ["Tuba", "Clarinet 3"]);
  assert.deepEqual(s.save, { a: "Clarinet 1", f: "Veu" });
});

test("tornar a la llista un instrument quan n'hi ha un altre d'igual: cadascú es queda les seves", () => {
  const s = studio(["Clarinet"], { a: "Clarinet", b: "Clarinet 1" }).restore("Clarinet 1");
  assert.deepEqual([s.list, s.where()], [["Clarinet 1", "Clarinet 2"], { a: "Clarinet 2", b: "Clarinet 1" }]);
  const t = studio(["Clarinet 2"], { a: "Clarinet", b: "Clarinet 2" });
  assert.deepEqual(t.stray, ["Clarinet"]);
  assert.deepEqual([t.restore("Clarinet").list, t.where()], [["Clarinet 1", "Clarinet 2"], { a: "Clarinet 1", b: "Clarinet 2" }]);
});

test("es faci el que es faci, cap fitxer no queda amagat ni es barreja", () => {
  let seed = 7;
  const rnd = (n) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  for (let run = 0; run < 400; run++) {
    const s = studio(["Clarinet", "Veu"], { a: "Clarinet", b: "Veu", c: "Totes les veus", d: "Tuba" });
    for (let i = 0; i < 12; i++) {
      const what = rnd(3);
      if (what === 0) s.add(["Clarinet", "Veu", "Tuba"][rnd(3)]);
      else if (what === 1 && s.list.length) s.remove(s.list[rnd(s.list.length)]);
      else if (s.stray.length) s.restore(s.stray[rnd(s.stray.length)]);
      const w = s.where();
      assert.ok(allVisible(s), JSON.stringify([s.list, s.stray, w]));
      assert.equal(new Set(s.list).size, s.list.length, s.list.join());
      assert.deepEqual([w.a, w.b, w.d].map((n) => n.replace(/ \d+$/, "")), ["Clarinet", "Veu", "Tuba"]);
      assert.equal(w.c, "Totes les veus");
    }
  }
});

let db;
before(async () => { db = await freshDb(); await db.query("insert into workspaces (id, name, plan) values ('ws', 'Agència de prova', 'grup')"); });
after(() => db.close());
beforeEach(async () => {
  for (const t of ["files", "songs", "band_members", "bands", "profiles"]) await db.query(`delete from ${t}`);
  await db.query("insert into bands (id, name, workspace_id, join_code, members, crew) values ('g', 'Grup de prova', 'ws', 'codi', '[]', '[]'), ('g2', 'Un altre grup', 'ws', 'codi2', '[]', '[]')");
  await db.query("insert into profiles (clerk_user_id, role, name, username, workspace_id, agency_owner) values ('gestor', 'manager', 'Gestor Prova', 'gestor', 'ws', true)");
  await db.query("insert into songs (id, workspace_id, band_id, title, instruments) values ('s', 'ws', 'g', 'Cançó de prova', '[\"Clarinet\"]'), ('s2', 'ws', 'g2', 'Cançó d''un altre grup', '[\"Clarinet\"]')");
  await db.query("insert into files (id, workspace_id, band_id, song_id, name, mime, size, instrument) values ('a', 'ws', 'g', 's', 'a.pdf', 'application/pdf', 1, 'Clarinet'), ('b', 'ws', 'g2', 's2', 'b.pdf', 'application/pdf', 1, 'Clarinet')");
  actAs("gestor");
});
const input = (more) => ({ id: "s", bandId: "g", title: "Cançó de prova", artist: "", tempo: 0, songKey: "", duration: "", notes: "", lyrics: "", ...more });
const insOf = async (id) => (await getSong(id)).files.map((f) => f.instrument).join();

test("en desar, el nom nou queda escrit als fitxers d'aquella cançó, i de cap més", async () => {
  await saveSongAction(input({ instruments: ["Clarinet 1", "Clarinet 2"], fileInstruments: { a: "Clarinet 1", b: "Clarinet 1" } }));
  assert.deepEqual((await getSong("s")).instruments, ["Clarinet 1", "Clarinet 2"]);
  assert.equal(await insOf("s"), "Clarinet 1");
  assert.equal(await insOf("s2"), "Clarinet");
});

test("desar des de les altres pantalles no toca els fitxers", async () => {
  await saveSongAction(input({ instruments: ["Clarinet"], tags: ["Prova"] }));
  await saveSongAction(input({ instruments: ["Clarinet"], fileInstruments: { a: "  " } }));
  assert.equal(await insOf("s"), "Clarinet");
});

test("treure un instrument amb partitures: o passen a totes les veus, o se'n van, i les altres no es barregen", () => {
  const list = ["Clarinet 1", "Clarinet 2", "Trombó"], files = [{ id: "a", instrument: "Clarinet 1" }, { id: "b", instrument: "Clarinet 2" }, { id: "c", instrument: "Trombó" }];
  const kept = I.dropInstrument(list, files, {}, "Clarinet 1", true);
  assert.deepEqual(kept, { list: ["Clarinet", "Trombó"], moved: { a: "Totes les veus", b: "Clarinet" } });
  const gone = I.dropInstrument(list, files, {}, "Clarinet 1", false);
  assert.deepEqual(gone, { list: ["Clarinet", "Trombó"], moved: { b: "Clarinet" } }); // «a» no canvia de nom: s'elimina
  assert.deepEqual(I.dropInstrument(list, files, {}, "Trombó", true), { list: ["Clarinet 1", "Clarinet 2"], moved: { c: "Totes les veus" } });
});
