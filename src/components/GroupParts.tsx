"use client";

import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";
import Icon, { type IconName } from "@/components/Icon";

// Peces comunes de les seccions del grup (Equip, Cançons, Documents,
// Contactes i Permisos): els títols, els botons i els avisos de «no hi ha
// res», perquè totes s'assemblin a Esdeveniments.

// Títol d'una llista, amb quants n'hi ha i els seus botons a la dreta.
export function GsHead({ title, n, busy, children }: { title: string; n?: number; busy?: boolean; children?: ReactNode }) {
  return (
    <div className="gs-head">
      <h2>{title}</h2>
      {!!n && <span className="gs-n">{n}</span>}
      {busy && <small role="status">desant…</small>}
      {children && <div className="gs-acts">{children}</div>}
    </div>
  );
}

type Look = { icon: IconName; label: string; text?: string; look?: "main" | "tint" | "danger" | "wa"; on?: boolean };
const looks = ({ text, look, on }: Look) =>
  "gs-btn" + (look === "main" ? " glow-cta" : look ? " " + look : "") + (text ? " with-text" : "") + (on ? " on" : "");

// Botó rodó amb una icona (el nom surt en passar-hi el cursor); amb «text»,
// una píndola. «main» és el botó principal de la secció, com «+ Nou».
export function GsBtn({ icon, label, text, look, on, ...rest }: Look & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className={looks({ icon, label, text, look, on })} title={label} aria-label={label} {...rest}>
      <Icon name={icon} />{text && <span>{text}</span>}
    </button>
  );
}
export function GsLink({ icon, label, text, look, on, ...rest }: Look & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <a className={looks({ icon, label, text, look, on })} title={label} aria-label={label} {...rest}>
      <Icon name={icon} />{text && <span>{text}</span>}
    </a>
  );
}

export function GsEmpty({ icon, children }: { icon: IconName; children: ReactNode }) {
  return <div className="gs-empty"><Icon name={icon} /><span>{children}</span></div>;
}
