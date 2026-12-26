"use client";

import { useState } from "react";
import Icon, { type IconName } from "@/components/Icon";
import Sheet from "@/components/Sheet";

// Una acció de compartir: només la icona, en un botó petit. "done" hi posa un ✓
// un moment (enllaç copiat, correu enviat).
export function ShareButton({ icon, label, done = "", tone = "", disabled, onClick, help }: {
  icon: IconName; label: string; done?: string; tone?: "" | "wa"; disabled?: boolean; onClick: () => void; help?: string;
}) {
  return (
    <button type="button" className={"sh-ico" + (tone ? " " + tone : "") + (done ? " done" : "")} title={done || label} aria-label={done || label} disabled={disabled} onClick={onClick} data-help={help}>
      <Icon name={done ? "check" : icon} />
    </button>
  );
}

export type InfoRow = { icon: IconName; title?: string; text: string };

// La «i» del costat d'un títol: l'explicació, en unes quantes files curtes.
export function InfoButton({ title, rows }: { title: string; rows: InfoRow[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="sh-info" title="Com funciona" aria-label={`Com funciona: ${title}`} aria-haspopup="dialog" onClick={() => setOpen(true)}>i</button>
      {open && (
        <Sheet alone title={title} onClose={() => setOpen(false)}>
          <ul className="sh-tips">
            {rows.map((r) => <li key={r.text} className={r.title ? undefined : "plain"}><span className="sh-tip-ico"><Icon name={r.icon} /></span><div>{r.title && <b>{r.title}</b>}<p>{r.text}</p></div></li>)}
          </ul>
          <div className="te-sheet-foot"><button type="button" className="btn-save" onClick={() => setOpen(false)}>Entesos</button></div>
        </Sheet>
      )}
    </>
  );
}
