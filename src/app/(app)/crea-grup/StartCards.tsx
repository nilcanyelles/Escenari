"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import Icon, { type IconName } from "@/components/Icon";
import CreateGroupModal from "@/components/CreateGroupModal";
import { paths } from "@/lib/paths";

function Card({ icon, hue, title, who, children }: { icon: IconName; hue: number; title: string; who: string; children: ReactNode }) {
  return (
    <section className="gs-card st-card" style={{ "--hue": hue } as React.CSSProperties}>
      <span className="gr-ic"><Icon name={icon} size={20} /></span>
      <div className="st-t"><h2>{title}</h2><p>{who}</p></div>
      <div className="st-do">{children}</div>
    </section>
  );
}

// Per on es comença: unir-se a un grup, crear-ne un o crear una agència. Cada
// opció diu per a qui és. «join» és el formulari del codi.
export default function StartCards({ join, create, agency, selfName, selfInstruments }: {
  join: ReactNode;
  create: "own" | "agency" | null; // un músic el crea per a ell; qui té agència, a l'agència
  agency: boolean;                 // encara en pot crear una
  selfName: string;
  selfInstruments: string[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="st">
      <Card icon="userplus" hue={290} title="Uneix-te a un grup" who="Si toques o treballes en un grup que ja és a Escenari i te n'han passat el codi.">{join}</Card>
      {create && (
        <Card icon="users" hue={155} title="Crea un grup" who={create === "own" ? "Si tens un grup i el portes tu: en tens el control i hi convides la resta." : "Per afegir un grup nou a la teva agència."}>
          {create === "own"
            ? <button type="button" className="glow-cta" onClick={() => setOpen(true)} data-help="music-grup-crea">+ Crea un grup</button>
            : <Link className="glow-cta" href={paths.agency("grups")}>+ Crea un grup</Link>}
        </Card>
      )}
      {agency && (
        <Card icon="building" hue={75} title="Crea una agència" who="Si portes diversos grups, encara que no hi toquis: contractació, factures i contactes.">
          <Link className="glow-cta" href={paths.newAgency} data-help="agencia-nova">+ Crea una agència</Link>
        </Card>
      )}
      {open && <CreateGroupModal mode="musician" selfName={selfName} selfInstruments={selfInstruments} onClose={() => setOpen(false)} />}
    </div>
  );
}
