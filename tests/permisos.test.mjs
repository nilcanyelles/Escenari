// Els permisos del grup: quines pestanyes veu cadascú, què li deixa fer el
// servidor i què li arriba a la pàgina (tot amb gent i grups inventats).
import test, { before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { actAs, freshDb, load } from "./support/app.mjs";

const { groupTabs, memberPerms, permsIn, PERM_LABELS } = await load("lib/perms.ts");
const { requireBandAccess } = await load("lib/band-access.ts");
const { socialLink, socialName } = await load("lib/social-links.ts");
const team = await load("app/(app)/grup/actions.ts");
const material = await load("app/(app)/grup/material-actions.ts");
const songs = await load("app/(app)/grup/songs-actions.ts");
const social = await load("app/(app)/grup/social-actions.ts");
const contacts = await load("app/(app)/contactes/actions.ts");
const { currentSearchWho, searchAll } = await load("lib/search.ts");
const { default: GrupPage } = await load("app/(app)/(grup)/MemberGroup.tsx");
const { default: ContactesAll } = await load("app/(app)/documents/contactes/tots/page.tsx");
const ContactesPage = async () => { const view = await ContactesAll({ searchParams: Promise.resolve({}) }); return view.type(view.props); }; // la versió que toca a qui mira
const { default: MaterialPage } = await load("app/(app)/material/[bandId]/page.tsx");

// Cada persona, amb els permisos que té donats i les pestanyes que ha de veure.
const NONE = { songs: false, riders: false, setlists: false };
const PEOPLE = {
  admin: [{ admin: true }, "inici equip cancons documents contactes permisos"],
  tothom: [undefined, "inici equip cancons documents"], // els de sèrie
  res: [NONE, "inici equip"],
  cancons: [{ ...NONE, songs: true }, "inici equip cancons"],
  setlists: [{ ...NONE, setlists: true }, "inici equip cancons"],
  riders: [{ ...NONE, riders: true }, "inici equip documents"],
  contactes: [{ ...NONE, contacts: true }, "inici equip contactes"],
  gent: [{ ...NONE, members: true, removeMembers: true, events: true, seeAllEvents: true }, "inici equip"],
  antic: [{ ...NONE, perms: true }, "inici equip"], // tenia «Permisos» sense ser admin
};
const CREW = { crewadmin: [{ admin: true }, PEOPLE.admin[1]], crewres: [NONE, "inici equip"] };
const ALL = { ...PEOPLE, ...CREW };
const nom = (id) => "Prova " + id;
const person = ([id, [perms]]) => ({ name: nom(id), role: "", ...(perms ? { perms } : {}) });

let db;
before(async () => {
  db = await freshDb();
  await db.query("insert into workspaces (id, name, plan) values ('ws', 'Agència de prova', 'grup'), ('ws2', 'Una altra agència', 'grup')");
});
after(() => db.close());
beforeEach(async () => {
  for (const t of ["band_social_snapshots", "contacts", "songs", "setlists", "riders", "band_members", "bands", "profiles"]) await db.query(`delete from ${t}`);
  await db.query("insert into bands (id, name, workspace_id, join_code, members, crew) values ('g', 'Grup de prova', 'ws', 'codi', $1, $2), ('g2', 'Un altre grup', 'ws2', 'codi2', '[]', '[]')",
    [JSON.stringify(Object.entries(PEOPLE).map(person)), JSON.stringify(Object.entries(CREW).map(person))]);
  for (const id of Object.keys(ALL)) {
    await db.query("insert into profiles (clerk_user_id, role, name, username) values ($1, 'artist', $2, $1)", [id, nom(id)]);
    await db.query("insert into band_members (band_id, clerk_user_id, member_name) values ('g', $1, $2)", [id, nom(id)]);
  }
  await db.query(`insert into profiles (clerk_user_id, role, name, username, workspace_id, agency_owner) values
    ('gestor', 'manager', 'Gestor Prova', 'gestor', 'ws', true), ('gestor2', 'manager', 'Gestor de fora', 'gestor2', 'ws2', true), ('fora', 'artist', 'Algú de fora', 'fora', null, false)`);
  await db.query("insert into riders (id, workspace_id, band_id, name, content, public_token) values ('r', 'ws', 'g', 'Rider de prova', '{}', 'tr')");
  await db.query("insert into setlists (id, workspace_id, band_id, name, songs, public_token) values ('l', 'ws', 'g', 'Setlist de prova', '[]', 'tl')");
  await db.query("insert into songs (id, workspace_id, band_id, title) values ('s', 'ws', 'g', 'Cançó de prova')");
  await db.query("insert into contacts (id, workspace_id, name, kinds) values ('c', 'ws', 'Promotor de prova', '[\"ruta\"]'), ('c2', 'ws2', 'Contacte d''una altra agència', '[\"ruta\"]')");
});
const can = async (who, run) => { actAs(who); try { await run(); return true; } catch { return false; } };
const permsOf = async (id) => { const b = (await db.query("select members, crew from bands where id='g'")).rows[0]; return [...b.members, ...b.crew].find((p) => p.name === nom(id)).perms || {}; };
// Qui ho pot fer, d'entre tothom.
const EVERYONE = [...Object.keys(ALL), "gestor", "gestor2", "fora"];
async function whoCan(run) { const out = []; for (const who of EVERYONE) if (await can(who, run)) out.push(who); return out.join(" "); }

test("cadascú veu les pestanyes dels permisos que té, i Permisos només els admins", () => {
  for (const [id, [perms, tabs]] of Object.entries(ALL)) assert.equal(groupTabs(memberPerms({ name: id, role: "", perms })).join(" "), tabs, id);
  assert.equal(groupTabs(memberPerms(null)).join(" "), PEOPLE.tothom[1]);
  assert.ok(!PERM_LABELS.some((l) => l.key === "perms"), "«Permisos» ja no es dona a part");
});

test("«Dades econòmiques» ve apagat, i els admins i el gestor el tenen sempre", async () => {
  assert.equal(await whoCan(() => requireBandAccess("g", "finances")), "admin crewadmin gestor");
  assert.ok(PERM_LABELS.some((l) => l.key === "finances" && l.label === "Dades econòmiques"));
  actAs("gestor");
  await team.setMemberPermAction("g", nom("res"), "finances", true);
  await team.setMemberPermAction("g", nom("crewres"), "finances", true);
  assert.equal(await whoCan(() => requireBandAccess("g", "finances")), "admin res crewadmin crewres gestor");
});

test("un admin de la crew és tan admin com un músic", () => {
  const band = { members: [{ name: "Ana", role: "" }], crew: [{ name: "Tècnic Prova", role: "So", perms: { admin: true } }] };
  assert.equal(permsIn(band, "tecnic prova").admin, true);
  assert.equal(permsIn(band, "Ana").admin, false);
  assert.equal(permsIn(band, "Ningú").admin, false);
});

test("només el gestor i els admins poden canviar permisos", async () => {
  assert.equal(await whoCan(() => team.setMemberPermAction("g", nom("tothom"), "contacts", true)), "admin crewadmin gestor");
  assert.equal((await permsOf("tothom")).contacts, true);
});

test("ningú es pot donar permisos ni un admin treure's l'Admin a si mateix", async () => {
  for (const id of Object.keys(ALL)) assert.equal(await can(id, () => team.setMemberPermAction("g", nom(id), "admin", id !== "admin" && id !== "crewadmin")), false, id);
  assert.equal((await permsOf("antic")).admin, undefined);
  assert.equal((await permsOf("admin")).admin, true);
  assert.equal(await can("crewadmin", () => team.setMemberPermAction("g", nom("admin"), "admin", false)), true); // un altre admin, sí
  assert.equal(await can("admin", () => team.setMemberPermAction("g", nom("res"), "songs", true)), false); // i des d'ara ja no ho és
});

test("no s'hi pot colar cap permís inventat, ni el de «Permisos» d'abans", async () => {
  for (const key of ["perms", "tot", "__proto__"]) assert.equal(await can("gestor", () => team.setMemberPermAction("g", nom("res"), key, true)), false, key);
});

test("el servidor només deixa entrar a cada secció qui en té el permís", async () => {
  assert.equal(await whoCan(() => requireBandAccess("g", "songs")), "admin tothom cancons crewadmin gestor");
  assert.equal(await whoCan(() => requireBandAccess("g", "contacts")), "admin contactes crewadmin gestor");
  assert.equal(await whoCan(() => requireBandAccess("g", "perms")), "admin crewadmin gestor");
  assert.equal(await whoCan(() => material.saveRiderAction({ id: "r", bandId: "g", name: "Canviat", content: {} })), "admin tothom riders crewadmin gestor");
  assert.equal(await whoCan(() => material.saveSetlistAction({ id: "l", bandId: "g", name: "Canviada", songs: [] })), "admin tothom setlists crewadmin gestor");
  assert.equal(await whoCan(() => songs.reorderSongsAction("g", ["s"])), "admin tothom cancons crewadmin gestor");
  assert.equal(await whoCan(() => team.saveBandVehiclesAction("g", [])), "admin crewadmin gestor");
  assert.equal(await whoCan(() => team.saveBandBackupsAction("g", [])), "admin crewadmin gestor");
  let n = 0;
  assert.equal(await whoCan(() => team.addBandPersonAction("g", { name: "Nou " + n++, role: "So", instruments: [], phone: "", email: "" })), "admin gent crewadmin gestor");
});

test("qui s'afegeix és músic, crew o totes dues coses segons el que s'hi posa", async () => {
  actAs("gestor");
  const add = (name, instruments, role) => team.addBandPersonAction("g", { name, role, instruments, phone: "", email: "" });
  const where = async (name) => { const b = (await db.query("select members, crew from bands where id='g'")).rows[0]; return ["members", "crew"].filter((k) => b[k].some((p) => p.name === name)).join(" "); };
  await add("Toca", ["Guitarra"], ""); await add("Fa so", [], "So"); await add("Tot", ["Veu"], "So"); await add("Res", [], "");
  assert.deepEqual([await where("Toca"), await where("Fa so"), await where("Tot"), await where("Res")], ["members", "crew", "members crew", "members"]);
  await assert.rejects(add("tot", [], "Llums"), /aquest nom/);
});

// El que rep la pàgina de Grup de cadascú: del que no veu, no n'hi ha d'arribar res.
async function grup(who) { actAs(who); return (await GrupPage({ bandId: "g" })).props.children.find((c) => c.props.caps).props; }
test("a la pàgina de Grup no hi arriba res de les seccions que no es poden veure", async () => {
  for (const [id, [, tabs]] of Object.entries(ALL)) {
    const p = await grup(id), has = (t) => tabs.split(" ").includes(t);
    assert.equal(groupTabs(p.caps).join(" "), tabs, id);
    assert.equal(p.riders.length, has("documents") ? 1 : 0, id + " riders");
    assert.equal(p.songs.length, has("cancons") ? 1 : 0, id + " cançons");
    assert.equal(p.setlists.length, p.caps.setlists ? 1 : 0, id + " setlists");
    assert.deepEqual(p.contacts.map((c) => c.id), has("contactes") ? ["c"] : [], id + " contactes");
    assert.equal(p.editsContacts, false, id);
  }
});

test("les pàgines de contactes i de material segueixen els mateixos permisos", async () => {
  const seen = async (who) => { actAs(who); const el = await ContactesPage(); return el.props.contacts?.map((c) => c.id).join(" ") ?? "no"; };
  assert.deepEqual(await Promise.all(["admin"].map(seen)), ["c"]);
  assert.equal(await seen("contactes"), "c");
  assert.equal(await seen("tothom"), "no");
  // Els enllaços antics de material porten a la pestanya del grup que cadascú pot veure.
  const mat = async (who) => { actAs(who); try { await MaterialPage({ params: Promise.resolve({ bandId: "g" }) }); } catch (e) { return e.message.replace("redirect ", ""); } };
  assert.equal(await mat("tothom"), "/cancons?grup=g");
  assert.equal(await mat("riders"), "/documents?grup=g");
  assert.equal(await mat("setlists"), "/cancons?grup=g");
  assert.equal(await mat("res"), "/inici?grup=g");
  assert.equal(await mat("fora"), "notFound");
});

test("qui té «Contactes» en un grup no veu els d'una altra agència on també toca", async () => {
  await db.query("update bands set members=$1 where id='g2'", [JSON.stringify([{ name: nom("contactes"), role: "" }])]);
  await db.query("insert into band_members (band_id, clerk_user_id, member_name) values ('g2', 'contactes', $1)", [nom("contactes")]);
  actAs("contactes");
  assert.deepEqual((await ContactesPage()).props.contacts.map((c) => c.id), ["c"]);
  assert.equal((await ContactesPage()).props.canEdit, false);
  assert.equal(await whoCan(() => contacts.markInteractionDoneAction("cap", true)), "gestor gestor2");
});

test("la cerca de la capçalera tampoc ensenya res sense el permís, ni d'una altra agència", async () => {
  await db.query("update bands set name='A, primer de la llista', members=$1 where id='g2'", [JSON.stringify([{ name: nom("contactes"), role: "", perms: NONE }])]);
  await db.query("insert into band_members (band_id, clerk_user_id, member_name) values ('g2', 'contactes', $1)", [nom("contactes")]);
  const finds = async (id, q) => { actAs(id); const who = await currentSearchWho(); return who ? (await searchAll(q, who)).map((f) => f.kind + " " + f.id).join(", ") : "no"; };
  for (const [id, [, tabs]] of Object.entries(ALL)) {
    assert.equal(await finds(id, "canco de prova"), id !== "setlists" && tabs.includes("cancons") ? "canco s" : "", id + " cançons");
    assert.equal(await finds(id, "promotor de prova"), tabs.includes("contactes") ? "contacte c" : "", id + " contactes");
    assert.equal(await finds(id, "contacte d'una altra"), "", id + " contactes d'una altra agència");
  }
  assert.equal(await finds("gestor", "canco de prova"), "canco s");
  assert.equal(await finds("gestor", "promotor de prova"), "contacte c");
  assert.equal(await finds("fora", "de prova"), "");
});

test("les xarxes les connecten el gestor i els admins, sense perdre les altres", async () => {
  await db.query("update bands set social_links=$1, social_stats=$2 where id='g'", [JSON.stringify({ youtube: "https://www.youtube.com/@provagrup" }), JSON.stringify({ youtubeSubscribers: 7, instagramFollowers: 5 })]);
  assert.equal(await whoCan(() => social.connectSocialsAction("g", { instagram: "@prova.grup" }, 120)), "admin crewadmin gestor");
  let b = (await db.query("select social_links, social_tracking, social_stats from bands where id='g'")).rows[0];
  assert.deepEqual(b.social_links, { youtube: "https://www.youtube.com/@provagrup", instagram: "https://www.instagram.com/prova.grup/" });
  assert.deepEqual(b.social_tracking, { instagram: true });
  assert.deepEqual(b.social_stats, { youtubeSubscribers: 7, instagramFollowers: 120 });
  actAs("admin");
  assert.deepEqual(await social.connectSocialsAction("g", { tiktok: "@provagrup" }), { unread: ["tiktok"] }); // desada, encara que no se'n llegeixi la xifra
  await social.connectSocialsAction("g", { instagram: "@un.altre" }); // un altre compte: la xifra d'abans no val
  b = (await db.query("select social_links, social_stats from bands where id='g'")).rows[0];
  assert.deepEqual(b.social_stats, { youtubeSubscribers: 7 });
  await social.connectSocialsAction("g", { instagram: "" });
  b = (await db.query("select social_links from bands where id='g'")).rows[0];
  assert.deepEqual(Object.keys(b.social_links).sort(), ["tiktok", "youtube"]);
  assert.equal(await can("admin", () => social.connectSocialsAction("g", { tiktok: "https://exemple.test/@x" })), false);
});

test("de cada xarxa val el nom o l'enllaç, i cap adreça de fora", () => {
  const ok = (p, raw, to) => assert.equal(socialLink(p, raw), to, `${p} ${raw}`);
  ok("instagram", "", "");
  ok("instagram", " @prova.grup ", "https://www.instagram.com/prova.grup/");
  ok("instagram", "instagram.com/prova_grup?igsh=abc", "https://www.instagram.com/prova_grup/");
  ok("instagram", "https://www.instagram.com/p/Cabc/", null);
  ok("instagram", "instagram.com", null);
  ok("tiktok", "provagrup", "https://www.tiktok.com/@provagrup");
  ok("tiktok", "https://m.tiktok.com/@prova.grup?lang=ca", "https://www.tiktok.com/@prova.grup");
  ok("youtube", "https://www.youtube.com/@ProvaGrup/videos", "https://www.youtube.com/@ProvaGrup");
  ok("youtube", "youtube.com/channel/UCabc_1-2", "https://www.youtube.com/channel/UCabc_1-2");
  ok("youtube", "https://www.youtube.com/watch?v=abc", null);
  ok("spotify", "https://open.spotify.com/intl-es/artist/4abC9?si=x", "https://open.spotify.com/artist/4abC9");
  ok("spotify", "spotify:artist:4abC9", "https://open.spotify.com/artist/4abC9");
  ok("spotify", "@provagrup", null);
  ok("spotify", "https://open.spotify.com/track/4abC9", null);
  for (const p of ["instagram", "tiktok", "spotify", "youtube"]) for (const bad of ["http://localhost/@x", "https://instagram.com.exemple.test/x", "https://exemple.test/instagram.com/x", "http://169.254.169.254/artist/x", "javascript:alert(1)"]) ok(p, bad, null);
  assert.equal(socialName("instagram", "https://instagram.com/prova.grup"), "@prova.grup");
  assert.equal(socialName("spotify", "https://open.spotify.com/artist/4abC9"), "https://open.spotify.com/artist/4abC9");
});
