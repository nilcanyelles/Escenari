"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import BandLogo from "@/components/BandLogo";
import Icon, { type IconName } from "@/components/Icon";
import { useVisibleHeight } from "@/components/useVisibleHeight";
import { groupInitials } from "@/lib/nav";

// Les pantalles de crear una cosa pas a pas (un grup, una agència) i les dels enllaços d'invitació, totes iguals: a
// dalt, la fletxa i per on es va; la pregunta, ben gran, i el botó sempre a baix, també amb el teclat obert o amb una
// llista molt llarga, que es desplaça per dins. A l'ordinador, una columna estreta al mig, sense finestra.

/** «at» de «of»: per quin pas es va (sense, no surt la barra). «look», «home»: hi deixa la capçalera de l'app, per a qui
 * encara no té cap grup i comença aquí. «busy»: no se'n pot sortir. */
export default function StepScreen({ at, of = 3, onBack, backLabel = "Enrere", look, busy, foot, children }: {
  at?: number; of?: number; onBack?: () => void; backLabel?: string; look?: "home"; busy?: boolean; foot?: ReactNode; children: ReactNode;
}) {
  const screen = useVisibleHeight(), body = useRef<HTMLDivElement>(null), first = useRef(true), back = useRef(onBack);
  back.current = busy ? undefined : onBack;
  // En canviar de pas, el lector de pantalla hi va; a l'ordinador, si hi ha on escriure, el cursor ja hi és.
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    body.current?.scrollTo(0, 0);
    if (!body.current?.contains(document.activeElement)) body.current?.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
  }, [at]);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector(".te-scrim:not([data-leaving]), .cf-confirm-overlay:not([data-leaving]), .cmdk-overlay, .pmenu-panel")) return;
      back.current?.();
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);
  return (
    <div ref={screen} className={"me stp" + (look ? " " + look : "")}>
      {(onBack || at !== undefined) && (
        <div className="stp-top">
          {onBack && <button type="button" className="stp-back" aria-label={backLabel} title={backLabel} disabled={busy} onClick={onBack}><Icon name="back" size={20} /></button>}
          {at !== undefined && <div className="stp-bar" role="img" aria-label={`Pas ${at + 1} de ${of}`}>{Array.from({ length: of }, (_, i) => <i key={i} className={i <= at ? "on" : ""} />)}</div>}
        </div>
      )}
      <div className="stp-body" ref={body}><div key={at ?? "x"} className="stp-in">{children}</div></div>
      {foot && <div className="stp-foot">{foot}</div>}
    </div>
  );
}

export const StepAsk = ({ children, small }: { children: ReactNode; small?: boolean }) => <h1 className={"stp-ask" + (small ? " small" : "")} tabIndex={-1}>{children}</h1>;

/** El botó gran de baix. */
export function StepGo({ busy, disabled, icon, soft, help, onClick, children }: { busy?: boolean; disabled?: boolean; icon?: IconName; soft?: boolean; help?: string; onClick: () => void; children: ReactNode }) {
  return <button type="button" className={"stp-go" + (soft ? " soft" : "")} disabled={busy || disabled} aria-busy={busy || undefined} data-help={help} onClick={onClick}>{busy ? <span className="stp-wait" aria-hidden="true" /> : icon && <Icon name={icon} size={18} />}{children}</button>;
}
export const StepError = ({ children }: { children: ReactNode }) => <p className="stp-error" role="alert"><Icon name="alert" size={18} />{children}</p>;

const OCHRE: [string, string] = ["#8f5209", "#d08a24"]; // l'agència no té colors propis
/** El logo ben gran o, mentre no n'hi ha, les inicials sobre els seus colors. Sense colors, és d'una agència. */
export function StepLogo({ logo, name, colors, size = 118, done, empty }: { logo?: string; name: string; colors?: [string, string]; size?: number; done?: boolean; empty?: ReactNode }) {
  const [a, b] = colors || OCHRE;
  return (
    <span className="stp-logo" style={{ "--s": size + "px" } as CSSProperties}>
      {logo ? <BandLogo src={logo} alt="" /> : <i style={{ background: `linear-gradient(135deg, ${a}, ${b})` }} aria-hidden="true">{name.trim() ? groupInitials(name) : empty || "?"}</i>}
      {done && <span className="stp-done"><Icon name="check" size={24} /></span>}
    </span>
  );
}
/** El mateix, i tocant-lo es tria la imatge. */
export function PickLogo({ logo, photo, onPick, ...look }: { logo: string; photo?: boolean; onPick: (file: File) => void; name: string; colors?: [string, string]; size?: number; empty?: ReactNode }) {
  const file = useRef<HTMLInputElement>(null), label = photo ? (logo ? "Canvia la foto" : "Posa-hi la teva foto") : logo ? "Canvia el logo" : "Posa-hi el logo";
  return (
    <div className={"stp-pick" + (photo ? " photo" : "")}>
      <button type="button" aria-label={label} title={label} onClick={() => file.current?.click()}>
        <StepLogo logo={logo} {...look} /><span className="stp-cam"><Icon name="camera" size={20} /></span>
      </button>
      <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onPick(f); }} />
    </div>
  );
}
