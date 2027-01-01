// Contactes: qui té compte d'Escenari porta les seves dades, i l'agència no les hi pot canviar.
import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { actAs, freshDb, load } from "./support/app.mjs";

const { saveContactAction } = await load("app/(app)/contactes/actions.ts"), { getContacts } = await load("lib/data.ts");
let db;
before(async () => { db = await freshDb(); await db.query("insert into workspaces (id, name, plan) values ('ws', 'Agència', 'grup'), ('ws2', 'Altra', 'grup')"); });
after(() => db.close());
const P = (name) => ({ name, role: "", phone: "600" });
beforeEach(async () => {
  for (const t of ["contacts", "person_profiles", "band_members", "bands", "profiles"]) await db.query("delete from " + t);
  await db.query("insert into bands (id, name, workspace_id, join_code, members, crew) values ('g', 'Grup', 'ws', 'c1', $1, $2), ('h', 'Altre', 'ws2', 'c2', $1, '[]')", [JSON.stringify([P("Ònia Prova"), P("Sense Compte")]), JSON.stringify([P("Tec Prova")])]);
  for (const [id, role, ws] of [["onia", "artist", null], ["tec", "artist", null], ["ex", "artist", null], ["gestor", "manager", "ws"]]) await db.query("insert into profiles (clerk_user_id, role, name, username, workspace_id, agency_owner) values ($1, $2, $1, $1, $3, $4)", [id, role, ws, role === "manager"]);
  await db.query("insert into band_members (band_id, clerk_user_id, member_name) values ('g', 'onia', 'ònia prova'), ('g', 'ex', 'Ja No Hi És'), ('h', 'ex', 'Sense Compte')");
  await db.query("insert into person_profiles (id, workspace_id, person_name, clerk_user_id) values ('p_t', 'ws', 'Tec Prova', 'tec'), ('p_s', 'ws', 'Sense Compte', null)");
  for (const [i, n] of ["Ònia Prova", "Sense Compte", "Tec Prova", "Ja No Hi És", "Promotora"].entries()) await db.query("insert into contacts (id, name, kinds, phone, workspace_id) values ($1, $2, '[]', '600', 'ws')", ["c" + i, n]);
  actAs("gestor");
});
const input = (id, name, x = {}) => ({ id, name, role: "", phone: "699", email: "", company: "", cif: "", address: "", iban: "", notes: "", ...x });
const phone = async (id) => (await db.query("select phone from contacts where id=$1", [id])).rows[0]?.phone;

test("només surten com a vinculats els que són a l'equip i tenen compte", async () => {
  assert.deepEqual((await getContacts("ws")).filter((c) => c.linked).map((c) => c.name).sort(), ["Tec Prova", "Ònia Prova"]);
});
test("als vinculats no se'ls pot canviar res, ni saltant-se la pantalla; als altres sí", async () => {
  for (const [id, name, ok] of [["c0", "Ònia Prova", false], ["c2", "Un altre nom", false], ["c1", "Sense Compte", true], ["c3", "Ja No Hi És", true], ["c4", "Promotora", true]]) {
    assert.equal((await saveContactAction(input(id, name))).ok, ok, name);
    assert.equal(await phone(id), ok ? "699" : "600", name);
  }
});
test("un contacte nou no en trepitja cap que ja hi sigui", async () => {
  for (const n of ["Promotora", "ònia Prova", "PROMOTORA"]) assert.equal((await saveContactAction(input(null, n))).ok, false, n);
  assert.deepEqual([await phone("c0"), await phone("c4")], ["600", "600"]);
  assert.equal((await saveContactAction(input(null, "Nova"))).ok, true);
  assert.equal((await saveContactAction(input("c4", "Nova"))).ok, false, "ni canviant-li el nom");
  assert.equal((await saveContactAction(input(null, "  "))).ok, false);
});
test("només el gestor, i només els seus", async () => {
  await db.query("insert into contacts (id, name, kinds, phone, workspace_id) values ('fora', 'De fora', '[]', '600', 'ws2')");
  assert.equal((await saveContactAction(input("fora", "De fora"))).ok, false);
  actAs("onia");
  await assert.rejects(saveContactAction(input("c4", "Promotora")));
});
