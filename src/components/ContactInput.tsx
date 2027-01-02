"use client";

import { Fragment, useId, useRef, useState } from "react";
import Icon from "@/components/Icon";
import SuggestBox from "@/components/SuggestBox";
import type { Bit, ContactKey, Found } from "@/lib/contact-search";
import { personPhotoDataUri } from "@/lib/tags";

const Bits = ({ of }: { of: Bit[] }) => <>{of.map((b, i) => (b.hit ? <mark key={i}>{b.t}</mark> : b.t))}</>;

// Un camp d'un contacte i, a sota, els desats que hi encaixen («find» diu quins, amb la llista oberta). És el mateix a tot
// arreu: a l'esdeveniment, al full de ruta, als riders i al formulari d'un organitzador. «onCreate»: «Crea «nom»».
export default function ContactInput({ field, value, find, creates = false, id, label, placeholder = "", className = "field-input", onText, onPick, onCreate }: {
  field: ContactKey; value: string; find: () => Found[]; creates?: boolean; id?: string; label?: string; placeholder?: string; className?: string;
  onText: (v: string) => void; onPick: (found: Found) => void; onCreate?: (name: string) => void | Promise<void>;
}) {
  const list = useId(), input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false), [active, setActive] = useState(-1), [creating, setCreating] = useState(false);
  const found = open ? find() : [], create = open && creates && !!onCreate;
  const total = found.length + (create ? 1 : 0), shown = open && total > 0;
  const close = () => { setOpen(false); setActive(-1); };
  function choose(i: number) {
    if (i < found.length) { onPick(found[i]); close(); return; }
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
  const option = (i: number) => ({ id: `${list}-${i}`, type: "button" as const, role: "option", tabIndex: -1, "aria-selected": i === active, onClick: () => choose(i) });

  return (<>
    <input ref={input} id={id} className={className} type="text" inputMode={field === "phone" ? "tel" : field === "email" ? "email" : undefined}
      autoCapitalize={field === "email" ? "none" : undefined} autoComplete="off" autoCorrect="off" spellCheck={false} data-1p-ignore data-lpignore="true" data-form-type="other"
      role="combobox" aria-expanded={shown} aria-controls={shown ? list : undefined} aria-autocomplete="list" aria-activedescendant={shown && active >= 0 ? `${list}-${active}` : undefined}
      aria-label={label} placeholder={placeholder} value={value} onBlur={close} onKeyDown={onKeyDown}
      onChange={(e) => { onText(e.target.value); setOpen(true); setActive(-1); }} />
    {shown && (
      <SuggestBox field={input} id={list} label="Contactes desats" active={active}>
        {found.map((f, i) => (
          <button key={f.contact.id} {...option(i)}>
            <img src={personPhotoDataUri(f.contact.name)} alt="" />
            <span><b><Bits of={f.name} /></b>
              {f.meta.length > 0 && <small>{f.meta.map((m, j) => <Fragment key={j}>{j > 0 && " "}<span><Bits of={m} />{j < f.meta.length - 1 && " ·"}</span></Fragment>)}</small>}</span>
          </button>
        ))}
        {create && <button {...option(found.length)} className="new" disabled={creating}><i><Icon name="plus" size={19} /></i><span><b>{creating ? "Creant…" : <>Crea «{value.trim()}»</>}</b><small>A Contactes</small></span></button>}
      </SuggestBox>
    )}
  </>);
}
