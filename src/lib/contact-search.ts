import type { Contact } from "./types";
import { normalize } from "./text";

// Els contactes desats que encaixen amb el que hi ha escrit a qualsevol camp del
// contacte d'un esdeveniment (nom, telèfon, correu, empresa o càrrec), i què en queda
// en triar-ne un. Tot aquí, sense pantalla: vegeu ContactField.tsx, ContactInput.tsx i tests/contactes.test.mjs.

export type ContactKey = "name" | "role" | "company" | "phone" | "email";
export type ContactFields = Partial<Record<ContactKey, string>>;
// El que se n'envia al formulari. «here»: ja surt en algun esdeveniment d'aquest grup.
export type SavedContact = Contact & { here?: boolean };
export type Bit = { t: string; hit: boolean };
export type Found = { contact: SavedContact; name: Bit[]; meta: Bit[][] };

export const MAX_FOUND = 8;
const KEYS: ContactKey[] = ["name", "role", "company", "phone", "email"];
const wordsOf = (s: string) => normalize(s).split(/[\s,.;·/()«»"'’-]+/).filter(Boolean);
const digitsOf = (s: string) => s.replace(/\D/g, "");

// Un telèfon sense el prefix d'aquí. Amb «34» i prou no se sap si és el prefix o el principi del número.
export function phoneDigits(s: string): string {
  const d = digitsOf(s);
  if (/^\s*\+\s*3?$/.test(s) || /^\s*00(3)?$/.test(d)) return "";
  if (/^\s*\+/.test(s) && d.startsWith("34")) return d.slice(2);
  if (d.startsWith("0034")) return d.slice(4);
  return d.length === 11 && d.startsWith("34") ? d.slice(2) : d;
}

// Prou escrit per buscar: 3 xifres, si és un telèfon; si no, 2 lletres.
export const enough = (key: ContactKey, s = "") => (key === "phone" ? phoneDigits(s).length >= 3 : normalize(s).replace(/\s/g, "").length >= 2);

// 0: hi coincideix des del principi. 1: des del principi d'una paraula. 2: per dins. -1: no hi coincideix.
function fit(key: ContactKey, written: string, saved: string): number {
  if (key === "phone") {
    const at = phoneDigits(saved).indexOf(phoneDigits(written));
    return at < 0 ? -1 : at ? 2 : 0;
  }
  const has = normalize(saved), all = normalize(written).trim();
  if (key === "email") { const at = has.indexOf(all); return at < 0 ? -1 : at ? 2 : 0; }
  const words = wordsOf(written), there = wordsOf(saved);
  if (!words.length || !words.every((w) => has.includes(w))) return -1;
  if (has.startsWith(all)) return 0;
  return words.every((w) => there.some((t) => t.startsWith(w))) ? 1 : 2;
}

// Les dades escrites que surten d'un contacte desat: el que es diu igual. Serveix per no
// buscar-hi quan després es canvia el nom per un altre.
export function filledFrom(contacts: SavedContact[], fields: ContactFields): ContactFields | null {
  const n = normalize(fields.name || "").trim(), c = n && contacts.find((x) => normalize(x.name).trim() === n);
  if (!c) return null;
  return Object.fromEntries(KEYS.filter((k) => c[k] && c[k] === fields[k]).map((k) => [k, c[k]]));
}
const isFilled = (k: ContactKey, fields: ContactFields, filled: ContactFields) => !!fields[k] && filled[k] === fields[k];

export function findContacts(contacts: SavedContact[], fields: ContactFields, typing: ContactKey, filled: ContactFields = {}): Found[] {
  if (!enough(typing, fields[typing])) return [];
  const others = KEYS.filter((k) => k !== typing && k !== "role" && enough(k, fields[k]) && !isFilled(k, fields, filled));
  const role = typing !== "role" && enough("role", fields.role) ? fields.role! : "";
  return contacts.map((contact) => {
    const rank = fit(typing, fields[typing]!, contact[typing] || "");
    const ok = rank >= 0 && others.every((k) => !contact[k] || fit(k, fields[k]!, contact[k]) >= 0);
    return { contact, ok, rank, role: role && contact.role && fit("role", role, contact.role) >= 0 ? 0 : 1 };
  })
    // Si triar-lo no hi canviaria res, no cal oferir-lo.
    .filter((x) => x.ok && KEYS.some((k) => k in fields && (fields[k] || "") !== pickContact(fields, x.contact, typing, filled)[k]))
    .sort((a, b) => a.rank - b.rank || Number(!!b.contact.here) - Number(!!a.contact.here) || a.role - b.role || a.contact.name.localeCompare(b.contact.name, "ca"))
    .slice(0, MAX_FOUND)
    .map(({ contact }) => {
      const written = (k: ContactKey) => (k === typing || others.includes(k) ? fields[k]! : "");
      const reach: ContactKey = contact.email && (written("email") || !contact.phone) ? "email" : "phone";
      const shown = (["role", "company", reach] as ContactKey[]).filter((k) => contact[k]);
      if (reach === "email" && contact.phone && written("phone")) shown.push("phone");
      return { contact, name: bits("name", contact.name, written("name")), meta: shown.map((k) => bits(k, contact[k], written(k))) };
    });
}

/** Un contacte que ja ve triat d'una cerca del servidor, per ensenyar-lo com els altres. */
export const asFound = (contact: SavedContact, written: string): Found => ({
  contact, name: bits("name", contact.name, written), meta: [contact.role, contact.company, contact.phone].filter(Boolean).map((t) => [{ t, hit: false }]),
});

// El text partit en trossos, amb els que coincideixen marcats. Compara lletra a lletra, sense
// accents ni majúscules (o xifra a xifra), i conserva el text tal com està desat.
export function bits(key: ContactKey, text: string, written: string): Bit[] {
  if (!written || !text) return [{ t: text, hit: false }];
  const chars = [...text], plain: string[] = [], from: number[] = [];
  chars.forEach((ch, i) => { for (const c of key === "phone" ? digitsOf(ch) : normalize(ch)) { plain.push(c); from.push(i); } });
  const all = plain.join(""), hit = new Set<number>();
  for (const w of key === "phone" ? [phoneDigits(written)] : key === "email" ? [normalize(written).trim()] : wordsOf(written)) {
    // Al nom, l'empresa i el càrrec, abans al principi d'una paraula que a dins.
    let at = -1;
    if (key !== "phone" && key !== "email") for (let i = all.indexOf(w); i >= 0; i = all.indexOf(w, i + 1)) if (!i || /[^\p{L}\p{N}]/u.test(all[i - 1])) { at = i; break; }
    if (at < 0) at = key === "phone" ? all.indexOf(w, all.length - phoneDigits(text).length) : all.indexOf(w);
    if (at >= 0 && w) for (let i = at; i < at + w.length; i++) hit.add(from[i]);
  }
  const out: Bit[] = [];
  chars.forEach((ch, i) => {
    const on = hit.has(i) || (key === "phone" && /\s/.test(ch) && hit.has(i - 1) && hit.has(i + 1)), last = out[out.length - 1];
    if (last?.hit === on) last.t += ch; else out.push({ t: ch, hit: on });
  });
  return out;
}

// Els camps, un cop triat un contacte: el que té desat i, on no té res, el que ja hi havia
// escrit. El càrrec escrit a mà es queda (el mateix pot fer una altra feina en un altre bolo),
// i el que havia omplert el contacte d'abans no compta com a escrit.
export function pickContact<T extends ContactFields>(fields: T, contact: SavedContact, typing: ContactKey, filled: ContactFields = {}): T {
  const out = { ...fields };
  for (const k of KEYS) {
    if (!(k in fields)) continue;
    const own = k === typing || isFilled(k, fields, filled) ? "" : fields[k] || "";
    const next = k === "role" && own.trim() ? own : contact[k] || own;
    (out as ContactFields)[k] = next || (k === typing ? fields[k] || "" : "");
  }
  return out;
}

// El que en rep qui no és admin del grup: només el que es fa servir aquí.
export const formContact = (c: SavedContact): SavedContact => ({ ...c, cif: "", address: "", iban: "", notes: "" });
