// Qui pot obrir un fitxer (src/app/api/file/[id]): les partitures d'una cançó
// pròpia, només qui la té; les d'un grup, com sempre. Tot amb gent inventada.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { actAs, freshDb, load } from "./support/app.mjs";

const { GET } = await load("app/api/file/[id]/route.ts");
let db;
before(async () => {
  db = await freshDb();
  await db.query("insert into workspaces (id, name, plan) values ('ws', 'Agència de prova', 'grup'), ('ws2', 'Una altra agència', 'grup')");
  await db.query(`insert into profiles (clerk_user_id, role, name, username, workspace_id, agency_owner) values
    ('mireia', 'artist', 'Mireia Prova', 'mireia', null, false), ('oriol', 'artist', 'Oriol Prova', 'oriol', null, false), ('sola', 'manager', 'Gestora sense agència', 'sola', null, false),
    ('gestor', 'manager', 'Gestor Prova', 'gestor', 'ws', true), ('gestor2', 'manager', 'Gestor de fora', 'gestor2', 'ws2', true)`);
  await db.query("insert into bands (id, name, workspace_id, join_code, members, crew) values ('g', 'Grup de prova', 'ws', 'codi', '[]', '[]')");
  await db.query("insert into band_members (band_id, clerk_user_id, member_name) values ('g', 'oriol', 'Oriol Prova')");
  await db.query("insert into songs (id, workspace_id, band_id, owner_clerk_user_id, title) values ('p', null, null, 'mireia', 'Cançó pròpia'), ('s', 'ws', 'g', null, 'Cançó del grup')");
  await db.query(`insert into files (id, workspace_id, band_id, song_id, name, mime, size, data) values
    ('fp', null, null, 'p', 'propia.pdf', 'application/pdf', 4, 'abcd'), ('fg', 'ws', 'g', 's', 'grup.pdf', 'application/pdf', 4, 'abcd'), ('fs', null, null, null, 'solt.pdf', 'application/pdf', 4, 'abcd')`);
});
after(() => db.close());

const open = async (who, id) => { actAs(who); return (await GET(new Request("http://prova/api/file/" + id), { params: Promise.resolve({ id }) })).status; };

test("les partitures d'una cançó pròpia, les obre qui la té i ningú més", async () => {
  assert.equal(await open("mireia", "fp"), 200);
  for (const who of ["oriol", "gestor", "gestor2", "sola"]) assert.equal(await open(who, "fp"), 403, who);
  assert.equal(await open(null, "fp"), 401);
});

test("les d'un grup, els seus membres i la seva agència, com sempre", async () => {
  assert.deepEqual([await open("oriol", "fg"), await open("gestor", "fg")], [200, 200]);
  for (const who of ["mireia", "gestor2", "sola"]) assert.equal(await open(who, "fg"), 403, who);
  assert.equal(await open("oriol", "no-hi-es"), 404);
});

test("un fitxer sense grup ni cançó no s'obre a qui no té agència", async () => {
  for (const who of ["sola", "mireia", "gestor"]) assert.equal(await open(who, "fs"), 403, who);
});

test("la portada d'una cançó pròpia només la veu qui l'ha pujada", async () => {
  await db.query("insert into files (id, name, mime, size, data, uploaded_by) values ('fc', 'portada.jpg', 'image/jpeg', 4, 'abcd', 'mireia')");
  assert.equal(await open("mireia", "fc"), 200);
  for (const who of ["oriol", "gestor", "gestor2", "sola"]) assert.equal(await open(who, "fc"), 403, who);
});
