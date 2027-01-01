"use client";

import type { ReactNode } from "react";
import type { Contact } from "@/lib/types";
import { personPhotoDataUri } from "@/lib/tags";
import { waNumber } from "@/lib/phone";
import Icon, { type IconName } from "@/components/Icon";
import Sheet from "@/components/Sheet";

// La fitxa d'un contacte que no és de cap grup (els dels grups obren la seva): qui és, i trucar-li,
// escriure-li o trobar-lo al mapa. "onEdit" només si es pot editar; llavors també es veuen les
// dades de l'agència (CIF, IBAN i notes), que a la resta no se'ls ensenyen.
export default function ContactCard({ contact: c, tags, onEdit, onClose }: { contact: Contact; tags: ReactNode; onEdit?: () => void; onClose: () => void }) {
  const wa = waNumber(c.phone);
  const reach = ([
    c.phone && ["phone", "Truca", c.phone, `tel:${c.phone.replace(/\s/g, "")}`],
    wa && ["whatsapp", "WhatsApp", c.phone, `https://wa.me/${wa}`],
    c.email && ["mail", "Correu", c.email, `mailto:${c.email}`],
    c.address && ["pin", "Mapa", c.address, `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c.address)}`],
  ].filter(Boolean)) as [IconName, string, string, string][];
  const rows = ([["Telèfon", c.phone], ["Correu", c.email], ["Adreça", c.address], ...(onEdit ? [["CIF o NIF", c.cif], ["IBAN", c.iban], ["Notes", c.notes]] : [])] as [string, string][]).filter(([, v]) => v);
  return (
    <Sheet alone title={c.name} sub={tags} onClose={onClose}>
      <div className="cc">
        {(c.company || c.role) && (
          <div className="cc-who"><img src={personPhotoDataUri(c.name)} alt="" /><div>{c.company && <b>{c.company}</b>}{c.role && <small>{c.role}</small>}</div></div>
        )}
        {reach.length > 0 && (
          <div className="cc-reach">
            {reach.map(([icon, label, what, href]) => <a key={label} href={href} title={what} aria-label={`${label}: ${what}`} {...(href.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {})}><Icon name={icon} size={20} />{label}</a>)}
          </div>
        )}
        {rows.length > 0 ? <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl> : <p className="te-sub">Encara no en tens cap dada</p>}
        {onEdit && <button type="button" className="btn-outline cc-edit" onClick={onEdit}><Icon name="pencil" size={16} />Edita</button>}
      </div>
    </Sheet>
  );
}
