"use client";

import { useState, type ReactNode } from "react";
import DeleteButton from "@/components/DeleteButton";
import FoldTitle from "@/components/FoldTitle";
import Icon from "@/components/Icon";
import Sheet from "@/components/Sheet";

export type PhoneShareLink = {
  id: string; scope: string; percent: number; state: "respost" | "obert" | "pendent";
  track: ReactNode; who: ReactNode; code: ReactNode;
  email: { on: boolean; note: string };
  onShare: () => void; onCopy: () => void; onWhatsApp: () => void; onEmail: () => void; onOpen: () => void; onRemove: () => void;
};

const STATE = { respost: "Respost", obert: "Obert, sense resposta", pendent: "Encara no s'ha obert" };

// Compartir el formulari del promotor, al mòbil: com està, compartir i copiar.
// La resta (codi, destinatari, correu, un altre enllaç...) va plegada, i
// l'explicació, a la «i». A l'ordinador, vegeu «Comparteix» a ConcertDetailView.
export default function SharePhone({ info, links, copied, created, more, form, onCloseForm }: {
  info: ReactNode; links: PhoneShareLink[]; copied: string | null;
  created: { url: string; code?: string } | null; // l'últim enllaç generat
  more: ReactNode; // generar un altre enllaç
  form: ReactNode | null; onCloseForm: () => void;
}) {
  const [help, setHelp] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <section className="cd-fsec sh-phone" id="cd-comparteix">
      <div className="cd-fsec-head">
        <FoldTitle>Formulari del promotor</FoldTitle>
        <button type="button" className="sh-info" aria-label="Què és el formulari del promotor" aria-haspopup="dialog" onClick={() => setHelp(true)}>i</button>
      </div>
      <div className="cd-fbox">
        {!links.length && <div className="t-dim">Generant l&apos;enllaç…</div>}
        {links.map((l, i) => (
          <div key={l.id} className="sh-link">
            {links.length > 1 && <div className="sh-scope">{l.scope === "Tot" ? "Tot el formulari" : l.scope}</div>}
            <div className="sh-state">
              <span className={"sh-dot " + l.state} aria-hidden="true" />
              <b>{STATE[l.state]}</b><span>{l.percent}% emplenat</span>
              <div className="pf-progress-track" aria-hidden="true"><div className="pf-progress-fill" style={{ width: l.percent + "%" }} /></div>
            </div>
            <button type="button" className="btn-save sh-main" onClick={l.onShare}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 15V3" /><path d="M7.5 7.5 12 3l4.500 4.500" /><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" /></svg>
              Compartir
            </button>
            <button type="button" className="btn-outline sh-main" aria-live="polite" onClick={l.onCopy}>{copied === l.id ? <><Icon name="check" /> Enllaç copiat</> : "Copiar enllaç"}</button>
            {i === 0 && <p className="sh-note">Envia&apos;l només a gent de l&apos;organització.</p>}
            <button type="button" className="sh-more" aria-expanded={open === l.id} onClick={() => setOpen(open === l.id ? null : l.id)}>
              Més opcions
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
            </button>
            {open === l.id && (
              <div className="sh-options">
                <div className="sh-block"><h4>Seguiment</h4><div>{l.track}</div></div>
                <div className="sh-block"><h4>Destinatari</h4><div>{l.who}</div></div>
                <div className="sh-block"><h4>Codi de seguretat</h4>{l.code}</div>
                <button type="button" className="btn-outline sh-row" onClick={l.onWhatsApp}><Icon name="whatsapp" /><span>Enviar per WhatsApp</span></button>
                <button type="button" className="btn-outline sh-row" disabled={!l.email.on} onClick={l.onEmail}><Icon name="mail" /><span>Enviar per correu<small>{l.email.note}</small></span></button>
                <button type="button" className="btn-outline sh-row" onClick={l.onOpen}><Icon name="file" /><span>Obrir el formulari</span></button>
                {i === links.length - 1 && more}
                <DeleteButton onClick={l.onRemove}>Eliminar l&apos;enllaç</DeleteButton>
              </div>
            )}
          </div>
        ))}
        {!links.length && more}
        {created && (
          <div className="cd-created-banner">
            Enllaç creat: <code>{created.url}</code>
            {created.code && <> · codi: <code className="cd-access-code">{created.code}</code></>}
          </div>
        )}
      </div>
      {help && (
        <Sheet alone title="Formulari del promotor" onClose={() => setHelp(false)}>
          <p className="sh-help">{info}</p>
          <div className="te-sheet-foot"><button type="button" className="btn-save" onClick={() => setHelp(false)}>Entesos</button></div>
        </Sheet>
      )}
      {form && <Sheet alone title="Nou enllaç" onClose={onCloseForm}>{form}</Sheet>}
    </section>
  );
}
