// Els suggeriments de contactes d'un esdeveniment: per qualsevol camp, sense esborrar mai res.
import test from "node:test";
import assert from "node:assert/strict";
import "./support/app.mjs";

const { bits, enough, filledFrom, findContacts, formContact, phoneDigits, pickContact } = await import("../src/lib/contact-search.ts");
let n = 0;
const ct = (name, x = {}) => ({ id: "ct" + ++n, name, kinds: [], role: "", phone: "", email: "", company: "", cif: "", address: "", iban: "", notes: "", ...x });
const joanA = ct("Joan Martí Inventat", { role: "Regidor", phone: "612 345 678", email: "joan@vilaclara.prova", company: "Ajuntament de Vilaclara" });
const joanB = ct("Joan Pujol Inventat", { phone: "+34 699 111 222", company: "So i Llum" });
const marta = ct("Marta Soler Inventada", { role: "Tècnica de so", phone: "0034 655 44 33 22", company: "Ajuntament de Vilaclara" });
const pep = ct("Pep Roca Inventat", { role: "Regidor", email: "pep@prova.test", company: "Ajuntament de Vilaclara" }); // sense telèfon
const all = [joanA, joanB, marta, pep];
const empty = { name: "", role: "", company: "", phone: "", email: "" };
const names = (fields, typing, filled) => findContacts(all, { ...empty, ...fields }, typing, filled).map((f) => f.contact.name.split(" ")[0] + " " + f.contact.name.split(" ")[1]);
const text = (b) => b.filter((x) => x.hit).map((x) => x.t).join("|");

test("cada camp busca tot sol", () => {
  assert.deepEqual(names({ name: "marta" }, "name"), ["Marta Soler"]);
  assert.deepEqual(names({ phone: "699" }, "phone"), ["Joan Pujol"]);
  assert.deepEqual(names({ email: "pep@" }, "email"), ["Pep Roca"]);
  assert.deepEqual(names({ company: "llum" }, "company"), ["Joan Pujol"]);
  assert.deepEqual(names({ role: "tecnica" }, "role"), ["Marta Soler"]);
});

test("cal prou escrit: 2 lletres o 3 xifres", () => {
  assert.deepEqual(names({ name: "m" }, "name"), []);
  assert.deepEqual(names({ phone: "61" }, "phone"), []);
  assert.ok(enough("name", "ma") && enough("phone", "612") && !enough("phone", "+34 6") && !enough("name", " a "));
});

test("sense accents ni majúscules, per qualsevol part i amb les paraules en qualsevol ordre", () => {
  assert.deepEqual(names({ name: "marti" }, "name"), ["Joan Martí"]);
  assert.deepEqual(names({ name: "SOLER marta" }, "name"), ["Marta Soler"]);
  assert.deepEqual(names({ name: "ujol" }, "name"), ["Joan Pujol"]);
});

test("el telèfon, escrit com sigui", () => {
  for (const p of ["655443322", "655 44 33 22", "655-44-33", "+34 655 44", "0034655", "34655443322"]) assert.deepEqual(names({ phone: p }, "phone"), ["Marta Soler"], p);
  for (const p of ["699111222", "+34699111222", "111 222"]) assert.deepEqual(names({ phone: p }, "phone"), ["Joan Pujol"], p);
  assert.equal(phoneDigits("+34"), "");
  assert.equal(phoneDigits("+3"), "");
  assert.equal(phoneDigits("00"), "");
  assert.equal(phoneDigits("345 678"), "345678"); // comença per 34, però no és cap prefix
  assert.deepEqual(names({ phone: "345" }, "phone"), ["Joan Martí"]);
});

test("amb més d'un camp escrit, compten tots, i un camp buit del contacte hi és compatible", () => {
  assert.deepEqual(names({ name: "Joan", company: "Ajuntament" }, "name"), ["Joan Martí"]);
  assert.deepEqual(names({ name: "Joan", company: "Ajuntament" }, "company"), ["Joan Martí"]);
  assert.deepEqual(names({ company: "Ajuntament", phone: "600 000 000" }, "company"), ["Pep Roca"]);
  assert.deepEqual(names({ company: "ajuntament" }, "company"), ["Joan Martí", "Marta Soler", "Pep Roca"]);
});

test("el càrrec només descarta si és el que s'escriu; si no, ordena", () => {
  assert.deepEqual(names({ company: "ajuntament", role: "Tècnica" }, "company"), ["Marta Soler", "Joan Martí", "Pep Roca"]);
  assert.deepEqual(names({ company: "ajuntament", role: "regidor" }, "role"), ["Joan Martí", "Pep Roca"]);
});

test("primer els que hi coincideixen des del principi i, d'aquests, els del grup; 8 com a màxim", () => {
  const list = [ct("Anna Marc"), ct("Marc Zeta"), ct("Marc Alfa"), { ...ct("Marc Omega"), here: true }, ct("Demarcus X")];
  assert.deepEqual(findContacts(list, { name: "marc" }, "name").map((f) => f.contact.name), ["Marc Omega", "Marc Alfa", "Marc Zeta", "Anna Marc", "Demarcus X"]);
  assert.equal(findContacts(Array.from({ length: 20 }, (_, i) => ct("Marc " + i)), { name: "marc" }, "name").length, 8);
});

test("es ressalta el tros que coincideix, tal com està desat", () => {
  assert.equal(text(bits("name", "Joan Martí", "marti jo")), "Jo|Martí");
  assert.equal(text(bits("name", "Demarc Marc", "marc")), "Marc");
  assert.equal(text(bits("phone", "+34 655 44 33 22", "655443")), "655 44 3");
  assert.equal(text(bits("phone", "+34 340 11 22 33", "340")), "340");
  const [f] = findContacts(all, { ...empty, email: "joan@" }, "email");
  assert.deepEqual(f.meta.map(text), ["", "", "joan@"]); // surt el correu, que és el que es busca
});

test("en triar-ne un s'omple tot i no s'esborra res", () => {
  const f = { ...empty, name: "pep", phone: "600 123 123" };
  assert.deepEqual(pickContact(f, pep, "name"), { name: pep.name, role: "Regidor", company: pep.company, phone: "600 123 123", email: pep.email });
  assert.equal(pickContact({ ...empty, name: "pep", role: "Xofer" }, pep, "name").role, "Xofer");
  assert.equal(pickContact({ ...empty, role: "reg" }, pep, "role").role, "Regidor");
  assert.equal("email" in pickContact({ name: "pep", role: "", company: "", phone: "" }, pep, "name"), false); // el full de ruta no en té
});

test("canviar un contacte triat per un altre: el d'abans no filtra ni es barreja", () => {
  const was = pickContact({ ...empty, name: "joan" }, joanA, "name"), filled = filledFrom(all, was);
  assert.equal(filled.phone, joanA.phone);
  const next = { ...was, name: "pep" };
  assert.deepEqual(findContacts(all, next, "name", filled).map((f) => f.contact), [pep]);
  const out = pickContact(next, pep, "name", filled);
  assert.equal(out.phone, ""); // el del Joan no se'l queda en Pep
  assert.equal(out.email, pep.email);
  // El que s'ha retocat a mà sí que és seu.
  assert.equal(pickContact({ ...next, phone: "600 000 111" }, pep, "name", filled).phone, "600 000 111");
});

test("si ja hi és tot igual, no s'ofereix", () => {
  assert.deepEqual(findContacts(all, pickContact({ ...empty, name: "marta" }, marta, "name"), "name"), []);
});

test("a qui no és admin no li arriben el CIF, l'IBAN, l'adreça ni les notes", () => {
  const c = formContact(ct("X", { cif: "B1", iban: "ES1", notes: "privat", address: "c. Fals", phone: "1", email: "e" }));
  assert.deepEqual([c.cif, c.iban, c.notes, c.address, c.phone, c.email], ["", "", "", "", "1", "e"]);
});
