import type { ReactNode } from "react";
import { capitalize, formatDateWeekdayAbbr, statusColors } from "@/lib/format";

// Els mateixos noms i colors que KIND_META (CalendariView), sense carregar aquell component.
const KIND: Record<string, { label: string; color: string }> = {
  bolo: { label: "Bolo", color: "oklch(var(--tag-l) 0.16 290)" },
  assaig: { label: "Assaig", color: "oklch(var(--tag-l) 0.15 155)" },
  reunio: { label: "Reunió", color: "oklch(var(--tag-l) 0.14 70)" },
  altre: { label: "Altre", color: "oklch(var(--tag-l) 0.12 230)" },
  premsa: { label: "Premsa", color: "oklch(var(--tag-l) 0.16 10)" },
};

// La capçalera d'un esdeveniment: població, grup, data i, a sota, el títol. La
// mateixa a la fitxa (de gestor i de músic), mentre es carrega i en desplegar
// un bolo a l'inici del grup.
export default function EventHead({ city, venue, kind = "bolo", bandName, date, sub, beside, children }: {
  city?: string; venue?: string; kind?: string; bandName: string; date?: string;
  sub?: ReactNode;
  beside?: ReactNode; // al costat del títol (tipus i estat)
  children?: ReactNode; // fila de sota (accions)
}) {
  return (
    <div className="cd-head">
      <div className="cd-head-main">
        <div className="cd-head-line">
          <h1 className="cd-head-title">{(city || "").split(",")[0].trim() || venue || KIND[kind]?.label || "Esdeveniment"}</h1>
          <span className="cd-head-band">{bandName}</span>
          {date && <span className="cd-head-band">{formatDateWeekdayAbbr(date)}</span>}
          {beside}
        </div>
        {sub && <div className="cd-head-sub">{sub}</div>}
      </div>
      {children && <div className="cd-head-actions">{children}</div>}
    </div>
  );
}

// El tipus i l'estat quan només es miren (a la fitxa de gestor són desplegables).
// "where": com els desplegables, al costat del títol (cd-kind-desk, a
// l'ordinador) o en una fila a sota (cd-kind-mob, al mòbil).
export function EventPills({ kind = "bolo", status, where = "" }: { kind?: string; status: string; where?: "" | "cd-kind-desk" | "cd-kind-mob" }) {
  const k = KIND[kind] || KIND.altre, color = statusColors(status).color;
  return (
    <span className={"cd-head-pills " + where}>
      <span className="cd-head-pill" style={{ color: k.color, borderColor: k.color }}>{k.label}</span>
      <span className="cd-head-pill" style={{ color, borderColor: color }}>{capitalize(status)}</span>
    </span>
  );
}
