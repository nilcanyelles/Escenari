"use client";

import { useEffect, useRef } from "react";
import ContactInput from "@/components/ContactInput";
import { enough, filledFrom, findContacts, pickContact, type ContactFields, type ContactKey, type SavedContact } from "@/lib/contact-search";
import { normalize } from "@/lib/text";

// Els camps d'un contacte en un esdeveniment: s'escrigui on s'escrigui, a sota surten els
// contactes desats que hi encaixen i, en triar-ne un, s'omple la resta (contact-search.ts).

export type ContactForm<T extends ContactFields> = {
  fields: T; contacts: SavedContact[];
  onChange: (patch: Partial<T>) => void;
  onCreate?: (name: string) => void | Promise<void>; // «Crea «nom»», al camp del nom
};

// El que hi ha escrit que ve d'un contacte desat, encara que després se'n canviï el nom.
export function useContactForm<T extends ContactFields>(form: ContactForm<T>) {
  const filled = useRef<ContactFields>({}), now = filledFrom(form.contacts, form.fields);
  useEffect(() => { if (now) filled.current = now; });
  return { ...form, filled };
}

export default function ContactField<T extends ContactFields>({ form, field, id, label, placeholder }: {
  form: ReturnType<typeof useContactForm<T>>; field: ContactKey; id?: string; label?: string; placeholder?: string;
}) {
  const { fields, contacts, onChange, onCreate, filled } = form, value = fields[field] || "", same = normalize(value).trim();
  return (
    <ContactInput field={field} value={value} id={id} label={label} placeholder={placeholder} find={() => findContacts(contacts, fields, field, filled.current)}
      creates={field === "name" && enough("name", value) && !contacts.some((c) => normalize(c.name).trim() === same)} onCreate={onCreate}
      onText={(v) => onChange({ [field]: v } as Partial<T>)} onPick={(f) => onChange(pickContact(fields, f.contact, field, filled.current))} />
  );
}
