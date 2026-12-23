"use client";

import { useEffect, useRef, useState } from "react";
import Icon from "@/components/Icon";
import type { Rider } from "@/lib/material-types";

// Riders del bolo: un desplegable amb tots els del grup (se'n pot triar més
// d'un: tècnic, hospitality…) i, al costat, obrir-los i enviar-los.
export default function RiderPicker({ riders, value, onChange, message, subject, mailTo }: {
  riders: Rider[];
  value: string[];
  onChange: (ids: string[]) => void;
  message: string; // com comença el missatge; hi segueixen els enllaços
  subject: string;
  mailTo?: string;
}) {
  const [open, setOpen] = useState<"" | "tria" | "obre">("");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(""); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(""); } };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc, true);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc, true); };
  }, [open]);

  // En l'ordre en què s'han triat; els esborrats del grup no surten.
  const chosen = value.map((id) => riders.find((r) => r.id === id)).filter((r): r is Rider => !!r);
  const none = chosen.length === 0;
  const url = (r: Rider) => `${window.location.origin}/m/${r.publicToken}`;
  const text = () => `${message}\n\n${chosen.map((r) => `${r.name}: ${url(r)}`).join("\n")}`;
  const openPdf = (r: Rider) => { window.open(`/m/${r.publicToken}`, "_blank"); setOpen(""); };

  function toggle(id: string) {
    const now = chosen.map((r) => r.id);
    onChange(now.includes(id) ? now.filter((x) => x !== id) : [...now, id]);
  }

  return (
    <div className="rider-row" ref={ref}>
      <div className="cd-dropdown rider-row-pick">
        <button type="button" className="field-input cd-dropdown-trigger" aria-haspopup="true" aria-expanded={open === "tria"}
          disabled={!riders.length} onClick={() => setOpen((v) => (v === "tria" ? "" : "tria"))}>
          <span className={none ? "rider-row-empty" : ""}>
            {none ? (riders.length ? "Tria els riders" : "El grup encara no té riders") : chosen.map((r) => r.name).join(", ")}
          </span>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
        </button>
        {open === "tria" && (
          <div className="cd-dropdown-menu" role="group" aria-label="Riders del grup">
            {riders.map((r) => {
              const on = value.includes(r.id);
              return (
                <button key={r.id} type="button" role="checkbox" aria-checked={on} className={"cd-dropdown-item rider-row-item" + (on ? " active" : "")} onClick={() => toggle(r.id)}>
                  <span className={"rider-row-check" + (on ? " on" : "")}>{on && <Icon name="check" />}</span>{r.name}
                </button>
              );
            })}
          </div>
        )}
      </div>
      <div className="rider-row-actions">
        <div className="cd-dropdown">
          <button type="button" className="rider-icon-btn" disabled={none} title="Obre el PDF" aria-label="Obre el PDF"
            onClick={() => (chosen.length === 1 ? openPdf(chosen[0]) : setOpen((v) => (v === "obre" ? "" : "obre")))}><Icon name="file" /></button>
          {open === "obre" && (
            <div className="cd-dropdown-menu rider-row-open">
              {chosen.map((r) => <button key={r.id} type="button" className="cd-dropdown-item" onClick={() => openPdf(r)}>{r.name}</button>)}
            </div>
          )}
        </div>
        <button type="button" className="rider-icon-btn wa" disabled={none} title="Envia per WhatsApp" aria-label="Envia per WhatsApp"
          onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(text())}`, "_blank")}><Icon name="whatsapp" /></button>
        <button type="button" className="rider-icon-btn" disabled={none} title="Envia per correu" aria-label="Envia per correu"
          onClick={() => { window.location.href = `mailto:${encodeURIComponent(mailTo || "")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text())}`; }}><Icon name="mail" /></button>
      </div>
    </div>
  );
}
