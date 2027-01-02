// L'enllaç d'un perfil: què en rep qui no és la persona ni qui porta l'agència (tot inventat).
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime.js";
import { actAs, freshDb, load } from "./support/app.mjs";

const { default: Page } = await load("app/persona/[token]/page.tsx");
let db;
const open = async (user) => {
  actAs(user);
  const el = await Page({ params: Promise.resolve({ token: "p_ana" }) });
  return { props: el.props, html: renderToStaticMarkup(createElement(AppRouterContext.Provider, { value: { refresh() {}, push() {}, prefetch() {} } }, el)) };
};

before(async () => {
  db = await freshDb();
  await db.query("insert into workspaces (id, name, plan) values ('ws', 'Agència de prova', 'grup'), ('altra', 'Una altra agència', 'grup')");
  const ana = { name: "Ana Prova", role: "Veu", instruments: ["Veu"], phone: "600111222", email: "ana@secret.test", perms: { admin: true } };
  const team = JSON.stringify([ana, { name: "Biel Prova", role: "Baix", instruments: ["Baix"] }]);
  await db.query("insert into bands (id, name, workspace_id, join_code, rate, members, crew) values ('g1', 'Alfa', 'ws', 'A', 0, $1, '[]'), ('g2', 'Grup Amagat', 'ws', 'B', 0, $1, '[]')", [team]);
  for (const [id, name, role, ws] of [["compte_secret_ana", "Ana Prova", "artist", null], ["biel", "Biel Prova", "artist", null], ["gestora", "Gemma Prova", "manager", "ws"], ["aliena", "Aina Prova", "manager", "altra"]])
    await db.query("insert into profiles (clerk_user_id, email, role, name, username, workspace_id) values ($1, $1 || '@prova.test', $3, $2, $5, $4)", [id, name, role, ws, "u_" + name.split(" ")[0].toLowerCase()]);
  await db.query("insert into band_members (band_id, clerk_user_id, member_name) values ('g1', 'compte_secret_ana', 'Ana Prova'), ('g1', 'biel', 'Biel Prova')");
  await db.query("insert into person_profiles (id, workspace_id, person_name, clerk_user_id, bio, ig_handle, hidden_bands) values ('p_ana', 'ws', 'Ana Prova', 'compte_secret_ana', 'Canto', 'anaprova', '[\"g2\"]')");
  const gig = (id, date, kind, answer) => db.query("insert into concerts (id, workspace_id, date, time, city, venue, band_id, band_name, status, kind, attendance) values ($1, 'ws', $2, '21:00', 'Vila Secreta', 'Sala Secreta', 'g1', 'Alfa', 'confirmat', $3, $4)", [id, date, kind, JSON.stringify({ "Ana Prova": answer })]);
  await gig("c1", "2020-05-01", "bolo", "yes"); await gig("c2", "2020-06-01", "bolo", "yes"); await gig("c3", "2020-07-01", "bolo", "no");
  await gig("c4", "2020-05-02", "assaig", "yes"); await gig("c5", "2099-05-01", "bolo", "yes");
});
after(() => db.close());

const SECRET = ["600111222", "ana@secret.test", "Grup Amagat", "g2", "Secreta", "2099", "2020-0", "compte_secret_ana", "perms", "\"ws\""];

test("qui només té l'enllaç i una altra agència no reben cap dada privada; un company, només el contacte que ja veu a Equip", async () => {
  for (const user of [null, "biel", "aliena"]) {
    const { props, html } = await open(user), sent = JSON.stringify(props);
    const mate = user === "biel", contact = ["600111222", "ana@secret.test"];
    if (mate) assert.deepEqual([props.card.phone, props.card.email], contact);
    for (const s of SECRET.filter((x) => !mate || !contact.includes(x))) {
      assert.ok(!sent.includes(s), `${user}: s'envia ${s}`);
      if (s !== "\"ws\"") assert.ok(!html.includes(s), `${user}: es veu ${s}`);
    }
    assert.ok((mate || (!html.includes("tel:") && !html.includes("wa.me"))) && !html.includes("a la vista") && !html.includes("Permisos"));
  }
});

test("però sí el que és públic, amb les xifres de cada grup", async () => {
  const { props, html } = await open(null);
  for (const s of ["Ana Prova", "Canto", "anaprova", "u_ana", "Alfa", "Veu"]) assert.ok(html.includes(s), s);
  assert.deepEqual(props.card.groups.map((g) => [g.id, g.done, g.rehearsals, g.upcoming, g.open]), [["g1", 2, 1, 0, null]]);
  assert.deepEqual([props.card.done, props.card.rehearsals, props.card.since, props.card.full], [2, 1, "2020", null]);
  assert.match(html, /<b>2<\/b>bolos fets/);
  assert.ok(!html.includes("Edita el perfil") && !html.includes("Comparteix"));
});

test("la persona mateixa i qui porta l'agència ho veuen tot com fins ara", async () => {
  for (const user of ["compte_secret_ana", "gestora"]) {
    const { props, html } = await open(user);
    assert.equal(props.card.phone, "600111222");
    assert.equal(props.card.email, "ana@secret.test");
    assert.deepEqual(props.card.groups.map((g) => [g.id, g.done, g.upcoming, g.hidden]), [["g1", 2, 1, false], ["g2", 0, 0, true]]);
    assert.deepEqual([props.card.mine, props.card.edits, props.card.editsGroups], user === "gestora" ? [false, false, true] : [true, true, true]); // té compte: qui porta l'agència no l'edita
    assert.ok(html.includes("tel:600111222") && html.includes("Comparteix") && html.includes("Edita el perfil") === (user !== "gestora"));
  }
});
