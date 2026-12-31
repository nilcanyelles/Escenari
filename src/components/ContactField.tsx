"use client";

import { Fragment, useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useIsomorphicLayoutEffect } from "@/lib/layout-effect";
import { enough, filledFrom, findContacts, pickContact, type Bit, type ContactFields, type ContactKey, type SavedContact } from "@/lib/contact-search";
import { normalize } from "@/lib/text";

// Els camps d'un contacte en un esdeveniment: s'escrigui on s'escrigui, a sota surten els
// contactes desats que hi encaixen i, en triar-ne un, s'omple la resta (contact-search.ts).
// La llista va fora del formulari (portal) perquè cap apartat la talli, i no hi ha cap capa
// a sobre de la pantalla: tocar un altre camp hi va directament.

export type ContactForm<T extends ContactFields> = {
  fields: T; contacts: SavedContact[];
  onChange: (patch: Partial<T>) => void;
  onCreate?: (name: string) => void | Promise<void>; // «Crea «nom» com a contacte nou», al camp del nom
};

// El que hi ha escrit que ve d'un contacte desat, encara que després se'n canviï el nom.
export function useContactForm<T extends ContactFields>(form: ContactForm<T>) {
  const filled = useRef<ContactFields>({}), now = filledFrom(form.contacts, form.fields);
  useEffect(() => { if (now) filled.current = now; });
  return { ...form, filled };
}

const Bits = ({ of }: { of: Bit[] }) => <>{of.map((b, i) => (b.hit ? <mark key={i}>{b.t}</mark> : b.t))}</>;
type Place = { left: number; width: number; max: number; top?: number; bottom?: number };

export default function ContactField<T extends ContactFields>({ form, field, id, label, placeholder = "" }: {
  form: ReturnType<typeof useContactForm<T>>; field: ContactKey; id?: string; label?: string; placeholder?: string;
}) {
  const { fields, contacts, onChange, onCreate, filled } = form, value = fields[field] || "", list = useId();
  const [open, setOpen] = useState(false), [active, setActive] = useState(-1), [creating, setCreating] = useState(false);
  const [place, setPlace] = useState<Place | null>(null);
  const input = useRef<HTMLInputElement>(null), box = useRef<HTMLDivElement>(null);

  const found = open ? findContacts(contacts, fields, field, filled.current) : [];
  const create = open && field === "name" && !!onCreate && enough("name", value) && !contacts.some((c) => normalize(c.name).trim() === normalize(value).trim());
  const total = found.length + (create ? 1 : 0), shown = open && total > 0;

  // A sota del camp o, si el teclat hi deixa poc lloc, a sobre; sempre dins del que es veu.
  const put = useCallback(() => {
    const r = input.current?.getBoundingClientRect(), vv = window.visualViewport;
    if (!r) return;
    const top = vv?.offsetTop || 0, end = top + (vv?.height || window.innerHeight), wide = document.documentElement.clientWidth;
    const below = end - r.bottom - 12, above = r.top - top - 12, up = below < 170 && above > below;
    const width = Math.min(Math.max(r.width, 300), wide - 16);
    setPlace({ width, left: Math.max(8, Math.min(r.left, wide - 8 - width)), max: Math.max(96, Math.min(330, up ? above : below)), ...(up ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }) });
  }, []);
  useIsomorphicLayoutEffect(() => {
    if (!shown) return;
    put();
    const vv = window.visualViewport;
    window.addEventListener("scroll", put, true);
    window.addEventListener("resize", put);
    vv?.addEventListener("resize", put);
    vv?.addEventListener("scroll", put);
    return () => {
      window.removeEventListener("scroll", put, true);
      window.removeEventListener("resize", put);
      vv?.removeEventListener("resize", put);
      vv?.removeEventListener("scroll", put);
    };
  }, [shown, put]);
  useEffect(() => { if (active >= 0) box.current?.children[active]?.scrollIntoView({ block: "nearest" }); }, [active]);

  const close = () => { setOpen(false); setActive(-1); };
  function choose(i: number) {
    if (i < found.length) { onChange(pickContact(fields, found[i].contact, field, filled.current)); close(); return; }
    if (creating) return;
    setCreating(true);
    void Promise.resolve(onCreate?.(value.trim())).finally(() => { setCreating(false); close(); });
  }
  function onKeyDown(e: React.KeyboardEvent) {
    if (!shown || e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (e.key === "ArrowDown" ? (i + 1) % total : i <= 0 ? total - 1 : i - 1));
    } else if (e.key === "Enter" && active >= 0) { e.preventDefault(); choose(active); }
    // Només la llista: ni el formulari ni la finestra d'on és.
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); close(); }
  }
  const option = (i: number) => ({
    id: `${list}-${i}`, type: "button" as const, role: "option", tabIndex: -1, "aria-selected": i === active,
    className: "year-option contact-ac-item" + (i === active ? " active" : ""), onClick: () => choose(i),
  });

  return (<>
    <input ref={input} id={id} className="field-input" type="text" inputMode={field === "phone" ? "tel" : field === "email" ? "email" : undefined}
      autoCapitalize={field === "email" ? "none" : undefined} autoComplete="off" autoCorrect="off" spellCheck={false} data-1p-ignore data-lpignore="true" data-form-type="other"
      role="combobox" aria-expanded={shown} aria-controls={shown ? list : undefined} aria-autocomplete="list" aria-activedescendant={shown && active >= 0 ? `${list}-${active}` : undefined}
      aria-label={label} placeholder={placeholder} value={value} onBlur={close} onKeyDown={onKeyDown}
      onChange={(e) => { onChange({ [field]: e.target.value } as Partial<T>); setOpen(true); setActive(-1); }} />
    {shown && place && createPortal(
      // Sense el preventDefault, tocar un suggeriment trauria el focus i la llista marxaria abans de triar-lo.
      <div ref={box} id={list} role="listbox" aria-label="Contactes desats" className="year-dropdown contact-ac-list found" onMouseDown={(e) => e.preventDefault()}
        style={{ left: place.left, width: place.width, maxHeight: place.max, top: place.top ?? "auto", bottom: place.bottom ?? "auto" }}>
        {found.map((f, i) => (
          <button key={f.contact.id} {...option(i)}>
            <span className="contact-ac-name"><Bits of={f.name} /></span>
            {f.meta.length > 0 && <span className="contact-ac-meta">{f.meta.map((m, j) => <Fragment key={j}>{j > 0 && " "}<span><Bits of={m} />{j < f.meta.length - 1 && "\u00a0·"}</span></Fragment>)}</span>}
          </button>
        ))}
        {create && (
          <button {...option(found.length)} className={option(found.length).className + " contact-ac-create"} disabled={creating}>
            <span className="contact-ac-name">＋ Crea «{value.trim()}» com a contacte nou</span>
            <span className="contact-ac-meta">{creating ? "Creant…" : "Es desa a Contactes de l'agència"}</span>
          </button>
        )}
      </div>, document.body)}
  </>);
}
