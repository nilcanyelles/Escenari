"use client";

import { addressFromMapsLinkAction } from "@/app/(app)/concerts/actions";
import type { LinkPlace } from "@/lib/maps-link";
import { useMapsLink, type ReadMapsLink } from "@/components/useMapsLink";

// Casella d'adreça de text lliure que també entén un enllaç de Google Maps.
export default function AddressInput({ value, onText, onPlace, onBlur, className = "field-input form-field", placeholder = "Adreça o enllaç de Google Maps", read = addressFromMapsLinkAction }: {
  value: string; onText: (v: string) => void; onPlace: (p: LinkPlace) => void; onBlur?: () => void;
  className?: string; placeholder?: string; read?: ReadMapsLink;
}) {
  const state = useMapsLink(value, read, onPlace);
  return (
    <>
      <input className={className} type="text" autoComplete="off" aria-label="Adreça" placeholder={placeholder} value={value}
        onChange={(e) => onText(e.target.value)} onBlur={state === "busy" ? undefined : onBlur} />
      {state && <div className={"rs-address-hint" + (state === "fail" ? " warn" : "")}>{state === "busy" ? "Llegint l'enllaç de Google Maps…" : "No s'ha pogut treure l'adreça de l'enllaç. Escriu-la a mà."}</div>}
    </>
  );
}
