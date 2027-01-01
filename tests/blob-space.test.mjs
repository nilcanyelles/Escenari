// El límit d'espai de tota l'app: src/lib/blob-space.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { load } from "./support/app.mjs";
const { spaceKeeper, SPACE_LIMIT, NO_SPACE, SPACE_UNKNOWN } = await load("lib/blob-space.ts");

test("el límit és per sota del GB que dóna Vercel", () => assert.ok(SPACE_LIMIT < 1e9 && SPACE_LIMIT > 9e8));
test("hi cap fins al límit, i ni un byte més", async () => {
  const k = spaceKeeper(async () => 90, 100);
  assert.equal(await k.problem(10), "");
  assert.equal(await k.problem(11), NO_SPACE);
});
test("el que es va pujant compta, i no es torna a comptar el magatzem cada cop", async () => {
  let times = 0, real = 50;
  const k = spaceKeeper(async () => (times++, real), 100);
  await k.problem(30); k.add(30); real = 80;
  await k.problem(20);
  assert.equal(times, 1);
  assert.equal(await k.problem(21), NO_SPACE);
});
test("abans de dir que no, es torna a mirar: si s'ha eliminat alguna cosa, hi cap", async () => {
  let real = 95;
  const k = spaceKeeper(async () => real, 100);
  await k.problem(1); real = 20;
  assert.equal(await k.problem(50), "");
});
test("passada una estona es torna a comptar", async () => {
  let t = 0, real = 10;
  const k = spaceKeeper(async () => real, 100, () => t);
  await k.problem(1); real = 99; t = 11 * 60_000;
  assert.equal(await k.problem(5), NO_SPACE);
});
test("si no es pot comprovar, no es puja res", async () => {
  assert.equal(await spaceKeeper(async () => { throw new Error("x"); }).problem(1), SPACE_UNKNOWN);
});
test("tot el que puja fitxers mira abans si hi caben, i ningú no se salta el límit", () => {
  const files = execSync("grep -rlE 'uploadFileBlob\\(|@vercel/blob' src --include='*.ts' --include='*.tsx'").toString().trim().split("\n");
  assert.ok(files.length > 10);
  for (const f of files) {
    const s = readFileSync(f, "utf8");
    if (f.endsWith("blob-storage.ts")) continue;
    // Del navegador al magatzem només s'hi va des d'un lloc, i amb el permís que dona el servidor.
    if (f.endsWith("direct-upload.ts")) { assert.deepEqual(s.match(/@vercel\/blob[\w/]*/g), ["@vercel/blob/client"]); assert.match(s, /token: pass\b/); continue; }
    assert.ok(!s.includes("@vercel/blob"), f);
    assert.equal((s.match(/await spaceProblem\(/g) || []).length, (s.match(/await (uploadFileBlob|uploadPass)\(/g) || []).length - (f.endsWith("drive-actions.ts") ? 1 : 0), f); // la miniatura de Documents, tan petita, la mira uploadFileBlob mateix
  }
  // I el permís només es dona en dos llocs, sempre després de mirar l'espai i de reservar-lo.
  const pass = execSync("grep -rl 'uploadPass(' src --include='*.ts' --include='*.tsx'").toString().trim().split("\n").filter((f) => !f.endsWith("blob-storage.ts")).sort();
  assert.deepEqual(pass, ["src/app/(app)/grup/drive-actions.ts", "src/app/(app)/grup/songs-actions.ts"]);
  for (const f of pass) {
    const s = readFileSync(f, "utf8"), at = ["await spaceProblem(size)", "pg_advisory_xact_lock", "<= SPACE_LIMIT", "if (!fits) return", "await uploadPass("].map((x) => s.indexOf(x));
    assert.ok(at.every((n, i) => n > (i ? at[i - 1] : 0)), f + at.join());
    assert.equal(s.match(/uploadPass\(/g).length, 1, f);
  }
});
