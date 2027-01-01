// Els àudios i les partitures van directes del navegador al magatzem: permisos, límits, només MP3
// i res que quedi a mitges. Amb una base de dades en memòria i un magatzem inventat.
import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { actAs, freshDb, load } from "./support/app.mjs";

const songs = await load("app/(app)/grup/songs-actions.ts"), { SPACE_LIMIT, NO_SPACE } = await load("lib/blob-space.ts"), { ONLY_MP3 } = await load("lib/audio-file.ts");
const MP3 = [0x49, 0x44, 0x33, 3], MB = 1e6;
let db, store; // camí → { size, head }
before(async () => {
  db = await freshDb();
  await db.query("insert into workspaces (id, name, plan) values ('ws', 'Agència', 'grup')");
  globalThis.__testBlob = {
    list: async () => ({ blobs: [...store].map(([url, b]) => ({ url, size: b.size })), hasMore: false }),
    del: async (x) => { for (const p of [x].flat()) store.delete(p.replace("https://m/", "")); },
    head: async (p) => { if (!store.has(p)) throw Object.assign(new Error("x"), { name: "BlobNotFoundError" }); return { size: store.get(p).size, url: "https://m/" + p }; },
    get: async (p) => ({ stream: new ReadableStream({ start(c) { for (const b of store.get(p).head) c.enqueue(Uint8Array.of(b)); c.close(); } }) }),
  };
});
after(() => { delete globalThis.__testBlob; return db.close(); });
beforeEach(async () => {
  store = new Map();
  for (const t of ["files", "songs", "band_members", "bands", "profiles"]) await db.query("delete from " + t);
  await db.query("insert into bands (id, name, workspace_id, join_code, members, crew) values ('g', 'Grup', 'ws', 'c1', $1, '[]'), ('h', 'Altre', 'ws', 'c2', '[]', '[]')", [JSON.stringify([{ name: "ona", role: "" }, { name: "mut", role: "", perms: { songs: false } }])]);
  for (const id of ["ona", "mut", "fora"]) await db.query("insert into profiles (clerk_user_id, role, name, username) values ($1, 'artist', $1, $1)", [id]);
  for (const id of ["ona", "mut"]) await db.query("insert into band_members (band_id, clerk_user_id, member_name) values ('g', $1, $1)", [id]);
  await db.query("insert into songs (id, workspace_id, band_id, title) values ('s', 'ws', 'g', 'Cançó'), ('sh', 'ws', 'h', 'D''un altre')");
  await db.query("insert into songs (id, owner_clerk_user_id, title) values ('meva', 'fora', 'Pròpia')");
  actAs("ona");
});
const start = (x = {}) => songs.startSongFileAction({ bandId: "g", songId: "s", name: "Base.mp3", type: "audio/mpeg", size: 30 * MB, instrument: "Pista", ...x });
const finish = (id, x = {}) => songs.finishSongFileAction({ bandId: "g", songId: "s", id, ...x });
const shown = async () => (await db.query("select name, mime, size, band_id, song_id, uploaded_by, instrument, blob_url from files where song_id is not null")).rows;
const all = async () => (await db.query("select id, size from files")).rows;

test("un MP3 de 30 MB: no surt fins que s'ha acabat, i després amb tot el que toca", async () => {
  const r = await start();
  assert.equal(r.ok, true, r.error);
  const pass = JSON.parse(r.pass.slice(4));
  assert.deepEqual([pass.pathname, pass.maximumSizeInBytes, pass.allowedContentTypes, pass.allowOverwrite], ["files/" + r.id, 30 * MB, ["audio/mpeg"], false]);
  assert.deepEqual(await shown(), []);
  assert.equal((await finish(r.id)).ok, false, "encara no ha arribat");
  store.set(r.path, { size: 30 * MB, head: MP3 });
  assert.deepEqual(await finish(r.id), { ok: true });
  assert.deepEqual(await shown(), [{ name: "Base.mp3", mime: "audio/mpeg", size: 30 * MB, band_id: "g", song_id: "s", uploaded_by: "ona", instrument: "Pista", blob_url: "https://m/files/" + r.id }]);
  assert.equal((await finish(r.id)).ok, false, "dues vegades, no");
});
test("un WAV disfressat de MP3 no passa, i no en queda res", async () => {
  assert.equal((await start({ name: "a.wav", type: "audio/wav" })).error, ONLY_MP3);
  const r = await start();
  store.set(r.path, { size: 1000, head: [0x52, 0x49, 0x46, 0x46] });
  assert.equal((await finish(r.id)).error, ONLY_MP3);
  assert.deepEqual([await shown(), store.size, (await all())[0].size], [[], 0, 0]);
});
test("les partitures també, i una cançó pròpia només qui la té", async () => {
  const p = await start({ name: "Tible.pdf", type: "application/pdf", size: 7 * MB, instrument: "Tible" });
  store.set(p.path, { size: 7 * MB, head: [37, 80, 68, 70] });
  assert.equal((await finish(p.id)).ok, true);
  const own = { bandId: null, songId: "meva" };
  assert.equal((await start(own)).ok, false);
  actAs("fora");
  const r = await start(own);
  store.set(r.path, { size: 5 * MB, head: MP3 });
  assert.equal((await finish(r.id, own)).ok, true);
});
test("qui no pot: sense permís, de fora, sense sessió o amb una cançó d'un altre grup", async () => {
  assert.equal((await start({ songId: "sh" })).ok, false);
  for (const who of ["mut", "fora", null]) { actAs(who); assert.equal((await start()).ok, false, String(who)); }
  actAs("ona");
  const r = await start();
  store.set(r.path, { size: 10, head: MP3 });
  actAs("fora");
  assert.equal((await finish(r.id, { bandId: null, songId: "meva" })).ok, false, "ningú no s'apropia la pujada d'un altre");
  await songs.cancelSongFileAction(r.id);
  assert.equal(store.size, 1, "ni la cancel·la");
});
test("el límit compta el que s'està pujant, i cancel·lar l'allibera", async () => {
  const seed = SPACE_LIMIT - 50 * MB;
  await db.query("insert into files (id, name, size) values ('gran', 'x', $1)", [seed]);
  const r = await start();
  assert.equal(r.ok, true, r.error);
  assert.equal((await start()).error, NO_SPACE);
  await songs.cancelSongFileAction(r.id);
  assert.equal((await start()).ok, true);
  assert.equal((await start({ size: 101 * 1024 * 1024 })).ok, false);
});
test("les pujades abandonades s'esborren soles, i les altres no es toquen", async () => {
  const r = await start(), other = await start();
  store.set(r.path, { size: 10, head: MP3 }); store.set("files/antic", { size: 10, head: MP3 });
  await db.query("insert into files (id, name, mime, size, created_at) values ('antic', 'x', 'audio/mpeg', 10, now() - interval '9 days')");
  await db.query("update files set created_at = now() - interval '3 hours' where id=$1", [r.id]);
  await start();
  assert.deepEqual([store.has(r.path), store.has("files/antic")], [false, true]);
  const ids = (await all()).map((x) => x.id);
  assert.ok(!ids.includes(r.id) && ids.includes("antic") && ids.includes(other.id));
});
