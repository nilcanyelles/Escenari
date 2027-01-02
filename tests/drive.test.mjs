// El drive del grup de debò: permisos, límit d'espai, pujades a mitges i fitxers que s'esborren
// del magatzem. Amb una base de dades en memòria i un magatzem inventat.
import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { actAs, freshDb, load } from "./support/app.mjs";

const act = await load("app/(app)/grup/drive-actions.ts"), { getDrive, getDrives } = await load("lib/drive-data.ts"), { GET } = await load("app/api/drive/[id]/route.ts");
const songs = await load("app/(app)/grup/songs-actions.ts"), material = await load("app/(app)/grup/material-actions.ts"), group = await load("app/(app)/grup/actions.ts");
const { typeOf, uploadProblem, plainName, renamed } = await load("lib/drive.ts"), { uploadQueue } = await load("lib/drive-upload.ts"), { fitSide } = await load("lib/drive-prepare.ts");
const MB = 1e6;
let db, store; // el magatzem: camí → bytes
before(async () => {
  db = await freshDb();
  await db.query("insert into workspaces (id, name, plan) values ('ws', 'Agència', 'grup'), ('ws2', 'Una altra', 'grup')");
  globalThis.__testBlob = {
    list: async () => ({ blobs: [...store].map(([url, size]) => ({ url, size })), hasMore: false }),
    put: async (path, data) => { store.set(path, data.length); return { url: path }; },
    del: async (x) => { for (const p of [x].flat()) store.delete(p); },
    head: async (path) => { if (!store.has(path)) throw Object.assign(new Error("The requested blob does not exist"), { name: "BlobNotFoundError" }); return { size: store.get(path) }; },
    get: async () => ({ stream: new ReadableStream({ start(c) { c.close(); } }) }),
    issueSignedToken: async (o) => o, presignUrl: async (t, o) => ({ presignedUrl: `https://magatzem.test/${o.pathname}?fins=${t.validUntil}` }),
  };
});
after(() => { delete globalThis.__testBlob; return db.close(); });
const P = { admin: { admin: true }, ona: undefined, biel: { riders: false, songs: false, setlists: false }, mut: { drive: false } };
beforeEach(async () => {
  store = new Map();
  for (const t of ["drive_files", "drive_folders", "files", "songs", "riders", "band_members", "bands", "profiles"]) await db.query("delete from " + t);
  await db.query("insert into bands (id, name, workspace_id, join_code, members, crew) values ('g', 'Grup', 'ws', 'c1', $1, '[]'), ('h', 'Un altre', 'ws2', 'c2', '[]', '[]')",
    [JSON.stringify(Object.entries(P).map(([name, perms]) => ({ name, role: "", perms })))]);
  for (const id of Object.keys(P)) {
    await db.query("insert into profiles (clerk_user_id, role, name, username) values ($1, 'artist', $1, $1)", [id]);
    await db.query("insert into band_members (band_id, clerk_user_id, member_name) values ('g', $1, $1)", [id]);
  }
  await db.query("insert into profiles (clerk_user_id, role, name, username, workspace_id, agency_owner) values ('gestor', 'manager', 'Gestor', 'gestor', 'ws', true), ('gestor2', 'manager', 'De fora', 'gestor2', 'ws2', true), ('fora', 'artist', 'Fora', 'fora', null, false)");
  actAs("ona");
});
const start = (x = {}) => act.startUploadAction({ bandId: "g", name: "Plaça major.jpg", size: 2 * MB, folderId: null, ...x });
const finish = (id, thumb) => { const f = new FormData(); f.set("bandId", "g"); f.set("id", id); if (thumb) f.set("thumb", thumb); return act.finishUploadAction(f); };
const mini = () => new Blob([Uint8Array.from([255, 216, 255, 0, 0])], { type: "image/jpeg" });
async function up(x = {}) { const r = await start(x); assert.equal(r.ok, true, r.error); store.set(r.path, x.size || 2 * MB); assert.deepEqual(await finish(r.id, mini()), { ok: true }); return r; }
const see = (id, admin = false) => getDrive("g", { id, admin, canAdd: true });
const fetchFile = (id, q = "") => GET(new Request("http://x/api/drive/" + id + q), { params: Promise.resolve({ id }) });

test("pujar una foto: no surt fins que s'ha acabat, i després amb la miniatura i la mida de debò", async () => {
  const r = await start();
  assert.equal(r.mime, "image/jpeg");
  const pass = JSON.parse(r.pass.slice(4));
  assert.deepEqual([pass.pathname, pass.maximumSizeInBytes, pass.allowedContentTypes, pass.allowOverwrite], [r.path, 2 * MB, ["image/jpeg"], false]);
  assert.match(r.path, /^drive\/dv[0-9a-f]{32}\/Placa-major\.jpg$/);
  assert.equal((await see("ona")).files.length, 0);
  assert.equal((await finish(r.id)).ok, false, "encara no ha arribat res al magatzem");
  store.set(r.path, 1.5 * MB);
  assert.equal((await finish(r.id, mini())).ok, true);
  const { files: [f], usage } = await see("ona");
  assert.deepEqual([f.name, f.kind, f.size, f.by, f.mine, !!f.thumb], ["Plaça major.jpg", "foto", 1.5 * MB, "ona", true, true]);
  assert.equal(usage.photos, 1.5 * MB + 5);
  assert.equal((await finish(r.id)).ok, false, "no es pot acabar dues vegades");
});
test("qui pot pujar: tothom del grup, menys qui no té el permís i els de fora", async () => {
  for (const [who, ok] of [["ona", true], ["biel", true], ["admin", true], ["gestor", true], ["mut", false], ["gestor2", false], ["fora", false], [null, false]]) {
    actAs(who);
    assert.equal((await start({ size: 1000 })).ok, ok, String(who));
    assert.equal((await act.saveDriveFolderAction("g", null, "De " + who)).ok, ok, "carpeta " + who);
  }
});
test("qui el veu: només el grup i el seu gestor, encara que se'n sàpiga l'adreça", async () => {
  const { id } = await up(), v = await up({ name: "a.mp4" });
  for (const who of ["ona", "biel", "mut", "admin", "gestor"]) {
    actAs(who);
    const r = await fetchFile(id), to = r.headers.get("location");
    assert.equal(r.status, 302, who);
    assert.ok(+/fins=(\d+)/.exec(to)[1] <= Date.now() + 5 * 60_000, "caduca en cinc minuts");
    assert.equal((await fetchFile(id, "?mini")).status, 200);
  }
  assert.ok(+/fins=(\d+)/.exec((await fetchFile(v.id)).headers.get("location"))[1] <= Date.now() + 30 * 60_000);
  assert.match((await fetchFile(id, "?baixa")).headers.get("location"), /&download=1$/);
  for (const who of ["gestor2", "fora", null]) for (const q of ["", "?mini", "?baixa"]) { actAs(who); const r = await fetchFile(id, q); assert.equal(r.status, 404, who + q); assert.equal(r.headers.get("location"), null); }
});
test("canviar i eliminar: qui l'ha pujat i els admins; l'espai queda lliure de debò", async () => {
  const a = await up(), b = await up(), { id: folder } = await act.saveDriveFolderAction("g", null, "  Festa   Major ");
  for (const who of ["biel", "gestor2", "fora"]) {
    actAs(who);
    assert.equal((await act.deleteDriveFileAction("g", a.id)).ok, false, who);
    assert.equal((await act.deleteDriveFileAction("h", a.id)).ok, false, who);
    assert.equal((await act.editDriveFileAction("g", a.id, { name: "x", folderId: null })).ok, false, who);
    assert.equal((await act.saveDriveFolderAction("g", folder, "x")).ok, false, who);
    assert.equal((await act.deleteDriveFolderAction("g", folder)).ok, false, who);
  }
  assert.deepEqual([(await see("biel")).files[0].mine, (await see("admin", true)).files[0].mine], [false, true]);
  actAs("ona");
  assert.equal((await act.editDriveFileAction("g", a.id, { name: " Nit ", folderId: folder })).ok, true);
  const f = (await see("ona")).files.find((x) => x.id === a.id);
  assert.deepEqual([f.name, f.folderId], ["Nit.jpg", folder]);
  assert.equal(store.size, 4);
  assert.equal((await act.deleteDriveFileAction("g", a.id)).ok, true);
  actAs("admin");
  assert.equal((await act.deleteDriveFileAction("g", b.id)).ok, true);
  assert.equal(store.size, 0);
  assert.equal((await see("ona")).usage.all, 0);
});
test("una carpeta: no es repeteix, no val la d'un altre grup, i eliminar-la no esborra el que hi ha", async () => {
  const { id } = await act.saveDriveFolderAction("g", null, "Festa Major"), f = await up({ folderId: id });
  assert.equal((await act.saveDriveFolderAction("g", null, "festa major")).ok, false);
  assert.equal((await act.saveDriveFolderAction("g", null, "  ")).ok, false);
  assert.equal((await see("ona")).files[0].folderId, id);
  await db.query("insert into drive_folders (id, band_id, name) values ('alie', 'h', 'Aliena')");
  await act.editDriveFileAction("g", f.id, { name: "a", folderId: "alie" });
  assert.equal((await see("ona")).files[0].folderId, null);
  await act.editDriveFileAction("g", f.id, { name: "a", folderId: id });
  assert.equal((await act.deleteDriveFolderAction("g", id)).ok, true);
  assert.deepEqual((await see("ona")).files.map((x) => x.folderId), [null]);
  assert.equal(store.size, 2);
});
test("el límit: el que hi cap just entra, i dues persones alhora no el passen", async () => {
  await db.query("insert into files (id, band_id, name, mime, size) values ('ple', 'g', 'x', 'audio/mpeg', $1)", [980 * MB - 10 * MB]);
  const two = await Promise.all([start({ name: "a.mp4", size: 6 * MB }), start({ name: "b.mp4", size: 6 * MB })]);
  assert.deepEqual(two.map((r) => r.ok).sort(), [false, true]);
  assert.match(two.find((r) => !r.ok).error, /No hi ha prou espai/);
  assert.equal((await start({ name: "c.mp4", size: 4 * MB })).ok, true, "just");
  assert.equal((await start({ name: "d.jpg", size: 1 })).ok, false);
  await act.cancelUploadAction("g", two.find((r) => r.ok).id);
  assert.equal((await start({ name: "d.mp4", size: 6 * MB })).ok, true, "cancel·lar allibera el lloc");
});
test("també es compta el que hi ha de debò al magatzem, encara que no tingui fitxa", async () => {
  store.set("files/perdut", 979.5 * MB);
  const { deleteFileBlob } = await load("lib/blob-storage.ts"); await deleteFileBlob("res"); // que el torni a comptar
  assert.equal((await start()).ok, false);
  store.clear(); await deleteFileBlob("res");
  assert.equal((await start()).ok, true);
});
test("les que es queden a mitges: no surten, no les acaba ningú altre i al cap d'unes hores s'esborren", async () => {
  const r = await start();
  store.set(r.path, 2 * MB);
  actAs("biel");
  assert.equal((await finish(r.id)).ok, false);
  await act.cancelUploadAction("g", r.id);
  assert.equal(store.has(r.path), true, "la d'un altre no es pot cancel·lar");
  await start({ size: 10 });
  assert.equal(store.has(r.path), true, "encara és recent");
  await db.query("update drive_files set created_at = now() - interval '3 hours' where id=$1", [r.id]);
  await start({ size: 10 });
  assert.equal(store.has(r.path), false);
  assert.equal((await db.query("select 1 from drive_files where id=$1", [r.id])).rows.length, 0);
});
test("cancel·lar: el fitxer marxa i ja no es pot acabar", async () => {
  const r = await start();
  store.set(r.path, 2 * MB);
  await act.cancelUploadAction("g", r.id);
  assert.equal(store.size, 0);
  store.set(r.path, 2 * MB); // arribava just ara
  assert.equal((await finish(r.id)).ok, false);
  assert.equal((await see("ona")).files.length, 0);
});
test("eliminar una cançó, un rider o el grup també n'esborra els fitxers; els que algú fa servir, no", async () => {
  const file = async (id, x) => { store.set("u/" + id, 10); await db.query("insert into files (id, band_id, song_id, name, mime, size, blob_url) values ($1, 'g', $2, 'x', 'application/pdf', 10, $3)", [id, x || null, "u/" + id]); };
  await db.query("insert into songs (id, workspace_id, band_id, title) values ('s', 'ws', 'g', 'Cançó'), ('s2', 'ws', 'g', 'Una altra')");
  await file("canco", "s"); await file("canco2", "s2"); await file("rider"); await file("comu"); await file("portada");
  const rider = (...ids) => JSON.stringify({ pages: ids.map((id) => ({ title: "", body: "", fileUrl: "/api/file/" + id })) });
  await db.query("insert into riders (id, workspace_id, band_id, name, content, public_token) values ('r', 'ws', 'g', 'R', $1, 't1'), ('r2', 'ws', 'g', 'R2', $2, 't2')", [rider("rider", "comu"), rider("comu")]);
  await songs.deleteSongAction("g", "s");
  assert.deepEqual([...store.keys()].sort(), ["u/canco2", "u/comu", "u/portada", "u/rider"]);
  await material.deleteRiderAction("g", "r");
  assert.deepEqual([...store.keys()].sort(), ["u/canco2", "u/comu", "u/portada"]);
  assert.equal((await db.query("select 1 from files where id='rider'")).rows.length, 0);
  await up();
  store.set("u/d-un-altre", 10);
  actAs("gestor");
  assert.deepEqual(await group.deleteBandAction("g", "Grup"), { ok: true });
  assert.deepEqual([...store.keys()], ["u/d-un-altre"]);
});
test("sense la taula nova, la pantalla surt igualment i diu que encara no està a punt", async () => {
  const real = globalThis._pgPool;
  globalThis._pgPool = { ...real, query: (s, p) => (/drive_/.test(s) ? Promise.reject(Object.assign(new Error("no hi és"), { code: "42P01" })) : real.query(s, p)) };
  try { const d = await see("ona"); assert.deepEqual([d.ready, d.files, d.usage.all], [false, [], 0]); } finally { globalThis._pgPool = real; }
});

test("què s'hi pot pujar", () => {
  assert.deepEqual(typeOf("A.B.JPG"), { kind: "foto", mime: "image/jpeg" });
  assert.deepEqual(["a.mov", "a.pdf", "a.docx", "a.svg", "logo.ai", "a.html", "a.exe", "a", "a.constructor"].map((n) => typeOf(n)?.kind || null), ["video", "document", "document", "document", "document", null, null, null, null]);
  assert.equal(typeOf("a.svg").mime, "application/octet-stream", "un SVG no s'obre mai: pot portar codi");
  assert.equal(uploadProblem("a.mp4", 50 * MB), "");
  assert.match(uploadProblem("a.mp4", 51 * MB), /Pesa 51 MB: el màxim són 50 MB/);
  for (const n of [0, -1, NaN, 1.5, Infinity]) assert.ok(uploadProblem("a.jpg", n), String(n));
  assert.deepEqual([plainName("Concert a l'Àgora (1).JPG"), plainName("日本.pdf"), plainName("../../x.png")], ["Concert-a-l-Agora-1.jpg", "fitxer.pdf", "x.png"]);
  assert.deepEqual([renamed("a.jpg", "Nit"), renamed("a.jpg", "Nit.JPG"), renamed("a.pdf", "  "), renamed("a.pdf", "x.exe")], ["Nit.jpg", "Nit.JPG", "a.pdf", "x.exe.pdf"]);
  assert.deepEqual([fitSide(4000, 3000, 2560), fitSide(100, 50, 480), fitSide(9000, 1, 480)], [[2560, 1920], [100, 50], [480, 1]]);
});

// ---- La cua ----
const tick = () => new Promise((r) => setTimeout(r, 5));
function fake(over = {}) {
  const log = [], open = [];
  const q = uploadQueue({
    prepare: async (file) => ({ file, name: file.name }), start: async (i) => ({ ok: true, id: "id-" + i.name, path: "p", mime: "m", pass: "x" }),
    send: (i) => new Promise((ok, ko) => { open.push({ ...i, ok, ko }); i.signal.addEventListener("abort", () => ko(new Error("aturada"))); }),
    finish: async () => ({ ok: true }), cancel: async (_, id) => { log.push(id); }, preview: () => "blob:1", forget() {}, ...over,
  });
  return { q, log, open, states: () => q.jobs().map((j) => j.state).join(" ") };
}
const pics = (n) => Array.from({ length: n }, (_, i) => new File(["abc"], `f${i}.jpg`));
test("vint alhora: van de tres en tres, i si una falla les altres continuen", async () => {
  const { q, open, log } = fake();
  q.add("g", null, pics(20)); await tick();
  assert.equal(open.length, 3);
  open[0].onPart(0.5);
  assert.equal(q.jobs()[0].part, 0.5);
  open[1].ko(new Error("sense connexió"));
  for (let i = 0; i < 60; i++) { open.forEach((o) => o.ok()); await tick(); }
  const s = q.jobs().map((j) => j.state);
  assert.deepEqual([s.filter((x) => x === "fet").length, s[1], q.jobs()[1].canRetry, log], [19, "error", true, ["id-f1.jpg"]]);
  q.retry(q.jobs()[1].key); await tick(); open.forEach((o) => o.ok()); await tick();
  assert.equal(q.jobs()[1].state, "fet"); assert.equal(q.busy(), false);
  q.seen(["id-f0.jpg"]); assert.equal(q.jobs().length, 19);
});
test("cancel·lar-ne una l'atura, allibera el lloc i deixa passar la següent", async () => {
  const { q, open, log } = fake();
  q.add("g", null, pics(4)); await tick();
  q.cancel(q.jobs()[0].key); await tick();
  assert.equal(open[0].signal.aborted, true);
  assert.deepEqual([log, q.jobs().length, open.length], [["id-f0.jpg"], 3, 4]);
});
test("el que no pot ser es diu de seguida, sense pujar res", async () => {
  const { q, open } = fake();
  q.add("g", null, [new File(["x"], "a.exe"), new File([], "b.pdf"), new File(["x"], "c.pdf")]); await tick();
  assert.deepEqual(q.jobs().map((j) => [j.state, !!j.canRetry]), [["error", false], ["error", false], ["puja", false]]);
  assert.equal(open.length, 1);
  const full = fake({ start: async () => ({ ok: false, error: "No hi cap" }) });
  full.q.add("g", null, pics(1)); await tick();
  assert.deepEqual([full.q.jobs()[0].error, full.open.length, full.log.length], ["No hi cap", 0, 0]);
});

test("les carpetes de tots els grups de l'agència: a cada grup, només el que és seu", async () => {
  await db.query("insert into bands (id, name, workspace_id, join_code, members, crew) values ('b', 'Buit', 'ws', 'c3', '[]', '[]')");
  actAs("gestor");
  await up(); await act.saveDriveFolderAction("g", null, "Fotos del bolo"); await act.saveDriveFolderAction("b", null, "Del buit");
  const all = await getDrives(["g", "b"], { id: "gestor", admin: true, canAdd: true });
  assert.deepEqual(Object.keys(all).sort(), ["b", "g"]);
  assert.deepEqual(all.g, await see("gestor", true), "igual que entrant al grup");
  assert.deepEqual([all.g.files.length, all.g.folders.map((f) => f.name), all.b.files.length, all.b.folders.map((f) => f.name)], [1, ["Fotos del bolo"], 0, ["Del buit"]]);
  assert.deepEqual(await getDrives([], { id: "gestor", admin: true, canAdd: true }), {});
});
