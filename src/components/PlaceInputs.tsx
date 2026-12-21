"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { searchAddressesAction } from "@/app/(app)/rutes/actions";
import { addressFromMapsLinkAction } from "@/app/(app)/concerts/actions";
import { MAPS_LINK_TEXT } from "@/lib/maps-url";
import { normalize } from "@/lib/text";
import { isVerified, type TripPlace } from "@/lib/trips";

const Tick = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>;

export type Suggestion = { key: string; label: string; sub?: string; icon?: ReactNode; pick: () => void };

// Camp de text lliure amb suggeriments a sota. El que s'hi escriu val sempre;
// els suggeriments només estalvien feina.
function SuggestInput({ label, placeholder, value, items: allItems, filter = false, message, ok = false, onText }: {
  label: string; placeholder: string; value: string; items: Suggestion[]; filter?: boolean; message?: string; onText: (v: string) => void;
  ok?: boolean; // adreça comprovada: un tic verd just després del text, com a la resta de l'app
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  // "filter": en entrar al camp surten tots els suggeriments; en escriure, només
  // els que hi coincideixen, perquè la llista no tapi el camp de sota.
  const [typed, setTyped] = useState(false);
  const q = normalize(value).trim();
  const items = (filter && typed ? allItems.filter((s) => q && normalize(s.label + " " + (s.sub || "")).includes(q)) : allItems).slice(0, 12);
  const shown = open && (items.length > 0 || !!message);
  function pick(s: Suggestion) { s.pick(); setOpen(false); setActive(-1); }
  return (
    <div className="trip-suggest">
      <input className={"field-input form-field" + (ok ? " rs-address-ok" : "")} type="text" autoComplete="off" role="combobox" aria-expanded={shown} aria-label={label}
        title={ok ? "Adreça comprovada" : undefined}
        placeholder={placeholder} value={value}
        onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onBlur={() => { setOpen(false); setActive(-1); setTyped(false); }}
        onChange={(e) => { onText(e.target.value); setTyped(true); setOpen(true); setActive(-1); }}
        onKeyDown={(e) => {
          if (!shown || !items.length) return;
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setActive((i) => (e.key === "ArrowDown" ? (i + 1) % items.length : i <= 0 ? items.length - 1 : i - 1));
          } else if (e.key === "Enter" && items[active]) { e.preventDefault(); pick(items[active]); }
        }} />
      {ok && <span className="rs-address-tick" aria-hidden="true"><span className="rs-address-tick-text">{value}</span><Tick /></span>}
      {ok && <span className="sr-only">Adreça comprovada</span>}
      {shown && (
        // Sense el preventDefault, clicar un suggeriment faria perdre el focus
        // i la llista es tancaria abans de triar-lo.
        <div className="year-dropdown cf-band-dropdown trip-suggest-list" onMouseDown={(e) => e.preventDefault()}>
          {items.map((s, i) => (
            <button key={s.key} type="button" tabIndex={-1} className={"year-option" + (s.icon ? " trip-suggest-ic" : "") + (i === active ? " active" : "")} onClick={() => pick(s)}>
              {s.icon}<span>{s.label}{s.sub && <span className="t-dim trip-suggest-sub">{s.sub}</span>}</span>
            </button>
          ))}
          {!items.length && <div className="cf-band-noresults">{message}</div>}
        </div>
      )}
    </div>
  );
}

// Un lloc d'un viatge: títol lliure ("Casa del Josep") i adreça real, triada
// del cercador o d'un enllaç de Google Maps enganxat. "known": l'adreça ja és
// bona encara que no vingui del cercador (la d'un esdeveniment).
export default function PlaceInputs({ place, places, extra = [], lead = [], known = false, hint, onChange }: {
  place: TripPlace; places: TripPlace[]; extra?: Suggestion[]; known?: boolean; hint?: ReactNode; onChange: (p: TripPlace) => void;
  lead?: Suggestion[]; // els primers de la llista (els llocs del full de ruta)
}) {
  const [query, setQuery] = useState(""); // només el que s'ha teclejat, mai el valor inicial
  const [hits, setHits] = useState<{ label: string; lat: number; lon: number }[]>([]);
  const [state, setState] = useState<"" | "busy" | "fail">("");
  const [link, setLink] = useState(""); // l'enllaç de Google Maps enganxat
  const [linkState, setLinkState] = useState<"" | "busy" | "fail">("");
  const seq = useRef(0);
  // Sempre el lloc d'ara, per si l'enllaç es llegeix després d'haver-ne canviat el títol.
  const now = useRef({ place, onChange });
  now.current = { place, onChange };

  useEffect(() => {
    const n = ++seq.current;
    setHits([]);
    if (query.trim().length < 3) { setState(""); return; }
    setState("busy");
    const timer = window.setTimeout(async () => {
      try {
        const r = await searchAddressesAction(query);
        if (n === seq.current) { setHits(r); setState(""); }
      } catch { if (n === seq.current) setState("fail"); }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  // Un enllaç enganxat no es busca com a text: se'n llegeix l'adreça i el punt.
  useEffect(() => {
    if (!link) { setLinkState(""); return; }
    let alive = true;
    setLinkState("busy");
    const timer = window.setTimeout(() => addressFromMapsLinkAction(link).then((p) => {
      if (!alive) return;
      if (!p) { setLinkState("fail"); return; }
      const { place: was, onChange: set } = now.current;
      set({ name: was.name.trim() ? was.name : p.name || "", address: p.address, city: "", lat: p.lat, lon: p.lon });
      setLink(""); setLinkState("");
    }).catch(() => { if (alive) setLinkState("fail"); }), 300);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [link]);

  const saved: Suggestion[] = places.map((p) => ({
    key: "p" + p.name + p.address, label: p.name || p.address, sub: p.name ? p.address : undefined,
    pick: () => { setQuery(""); onChange(p); },
  }));
  const ok = known || isVerified(place);

  return (
    <>
      <SuggestInput label="Títol del lloc" placeholder="Títol" value={place.name}
        items={[...lead, ...saved, ...extra]} filter onText={(name) => onChange({ ...place, name })} />
      <SuggestInput label="Adreça" placeholder="Adreça o enllaç de Google Maps" value={place.address} ok={!!place.address && ok && !link}
        items={hits.map((h) => ({ key: h.label, label: h.label, pick: () => { setQuery(""); onChange({ name: place.name, address: h.label, city: "", lat: h.lat, lon: h.lon }); } }))}
        message={state === "busy" ? "Cercant…" : state === "fail" ? "El cercador no respon. Torna-ho a provar."
          : query.trim().length >= 3 ? "Cap adreça hi coincideix. Prova-ho amb el carrer i la població." : undefined}
        onText={(address) => {
          const isLink = MAPS_LINK_TEXT.test(address.trim());
          setLink(isLink ? address.trim() : ""); setQuery(isLink ? "" : address);
          onChange({ name: place.name, address, city: "" });
        }} />
      <div className={"trip-place-hint" + ((place.address && !ok && linkState !== "busy") ? " warn" : "")}>
        {linkState === "busy" ? "Llegint l'enllaç de Google Maps…"
          : linkState === "fail" ? "No s'ha pogut treure l'adreça de l'enllaç. Escriu-la i tria-la de la llista."
          : place.address && !ok ? "Tria l'adreça de la llista, o enganxa-hi un enllaç de Google Maps." : null}
        {hint}
      </div>
    </>
  );
}
