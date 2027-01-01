// «Documents», el drive del grup: src/lib/drive.ts, src/lib/drive-data.ts i la pantalla.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { load } from "./support/app.mjs";
const { inFolder, coverOf, spaceState, usageOf, megas, clock } = await load("lib/drive.ts");
const F = [["a", "foto", "x"], ["b", "video", null], ["c", "document", "x"], ["d", "foto", null]].map(([id, kind, folderId]) => ({ id, kind, folderId }));
const ids = (r) => [r.media, r.docs].map((l) => l.map((f) => f.id).join("")).join("|");

test("cada carpeta ensenya el seu: fotos i vídeos junts, en ordre, i els documents a part; el solt, a fora", () => {
  assert.equal(ids(inFolder(F, "x")), "a|c");
  assert.equal(ids(inFolder(F, null)), "bd|");
  assert.equal(ids(inFolder(F, "buida")), "|");
});
test("la portada d'una carpeta: quatre fotos o una, mai un mosaic a mitges", () => {
  const pics = (n) => Array.from({ length: n }, (_, i) => ({ folderId: "x", thumb: "t" + i })).concat({ folderId: "y", thumb: "aliena" }, { folderId: "x" });
  assert.deepEqual([0, 1, 3, 4, 9].map((n) => coverOf(pics(n), "x").length), [0, 1, 1, 4, 4]);
});
test("l'avís de l'espai mira el de tota l'app, que és el que Vercel compta", () => {
  const u = (all) => ({ audios: 1, scores: 2, other: 3, all, limit: 100 });
  assert.deepEqual([79, 80, 99, 100, 120].map((n) => spaceState(u(n))), ["good", "low", "low", "full", "full"]);
  assert.equal(usageOf(u(50)), 6);
});
test("les mides i les durades es llegeixen bé", () => {
  assert.deepEqual([0, 20000, 600000, 2e6, 244e6, 1.25e9].map(megas), ["0 MB", "0,1 MB", "0,6 MB", "2 MB", "244 MB", "1,3 GB"]);
  assert.deepEqual([9, 32, 75].map(clock), ["0:09", "0:32", "1:15"]);
});
test("tothom del grup en rep el contingut, i només els admins el poden tocar tot", () =>
  assert.match(readFileSync("src/app/(artist)/artista/grup/page.tsx", "utf8"), /getDrive\(bandId, \{ id: profile\.clerkUserId, admin: caps\.admin, canAdd: caps\.drive \}\)/));
