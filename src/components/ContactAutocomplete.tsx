"use client";

import { useEffect, useState } from "react";
import ContactInput from "@/components/ContactInput";
import { asFound, enough, findContacts, type Found } from "@/lib/contact-search";
import { normalize } from "@/lib/text";
import type { Contact } from "@/lib/types";

// El nom d'un contacte quan només suggereix el nom i qui l'omple és qui el fa servir (riders, i el full de ruta del
// formulari d'un organitzador). Els contactes són una llista o, al formulari, una cerca («searchAction»).
export default function ContactAutocomplete({ value, onNameChange, onPick, contacts = [], searchAction, onCreate, placeholder = "Nom", className }: {
  value: string; onNameChange: (v: string) => void; onPick: (contact: Contact) => void; contacts?: Contact[];
  searchAction?: (q: string) => Promise<Contact[]>; onCreate?: (name: string) => void | Promise<void>; placeholder?: string; className?: string;
}) {
  const [remote, setRemote] = useState<Found[]>([]), written = value.trim(), q = enough("name", written) ? written : "";
  useEffect(() => {
    if (!searchAction) return;
    let here = true;
    if (!q) { setRemote([]); return; }
    const t = window.setTimeout(() => void searchAction(q).then((list) => { if (here) setRemote(list.map((c) => asFound(c, q))); }, () => {}), 250);
    return () => { here = false; window.clearTimeout(t); };
  }, [q, searchAction]);
  const same = (c: Contact) => normalize(c.name).trim() === normalize(written);
  // Amb el camp ple d'un contacte desat encara surt: qui l'ha escrit sencer ha de poder omplir la resta.
  const find = () => (searchAction ? (q ? remote : []) : findContacts(contacts, { name: value, phone: "" }, "name"));
  return (
    <ContactInput field="name" value={value} placeholder={placeholder} label={placeholder || "Nom"} className={className} find={find} onText={onNameChange} onPick={(f) => onPick(f.contact)}
      creates={!!q && !(searchAction ? remote.map((f) => f.contact) : contacts).some(same)} onCreate={onCreate} />
  );
}
