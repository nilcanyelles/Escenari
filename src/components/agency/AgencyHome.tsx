"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { CSSProperties } from "react";
import Icon, { type IconName } from "@/components/Icon";
import GroupEvents, { type GroupOf } from "@/components/GroupEvents";
import { GroupHero } from "@/components/GroupHome";
import { GroupFace, type Agency } from "@/components/shell/GroupPicker";
import { goGroup } from "@/lib/band-cookie";
import { MONTH_FULL, formatCurrency } from "@/lib/format";
import { allComing, type MyGroup } from "@/lib/my-groups";
import type { LiveTrips } from "@/lib/now-playing";
import { paths } from "@/lib/paths";
import type { Band, Concert, Formation } from "@/lib/types";

const hue = (h: number) => ({ "--hue": h }) as CSSProperties;
const says = (n: number) => (n ? `${n} ${n === 1 ? "esdeveniment" : "esdeveniments"}` : "Res programat");
const COLORS = { color1: "#8b7bff", color2: "#3b3358" }; // els de l'app: l'agència no en té de propis

// L'Inici de l'agència, com el d'un grup: el que ve de tots els grups, els grups i quatre fitxes. La de «Grups» és
// l'única porta a la pantalla on hi són tots i se'n creen.
export default function AgencyHome({ agency, groups, canCreate, team, day, bands, concerts, trips, names, formations, navApp, billed }: {
  agency: Agency; groups: MyGroup[]; canCreate: boolean; team: number; day: string;
  bands: Band[]; concerts: Concert[]; trips: Record<string, LiveTrips>; formations: Formation[]; navApp?: string;
  names: Record<string, string>; // com es diu qui mira a cada grup on toca
  billed: number; // el que es preveu facturar aquest mes
}) {
  const router = useRouter(), name = agency.name || "La teva agència";
  const of: Record<string, GroupOf> = Object.fromEntries(bands.map((band) => [band.id, { band, member: names[band.id] || "", formations: formations.filter((f) => f.bandId === band.id) }]));
  const month = MONTH_FULL[+day.slice(5, 7) - 1], cards: [string, string, IconName, number, string, string][] = [
    [paths.home("cancons"), "Cançons", "music", 155, "La teva biblioteca", "grup-tab-cancons"],
    [paths.home("equip"), "Equip", "users", 290, team === 1 ? "1 persona" : `${team} persones`, "grup-tab-equip"],
    [paths.home("recursos"), "Documents", "file", 75, "De tots els grups", "grup-tab-recursos"],
    [paths.invoices(), "Facturació", "euro", 230, `${formatCurrency(billed)} ${/^[aeiou]/.test(month) ? "a l'" : "al "}${month}`, "agencia-facturacio"],
  ];
  return (
    <div className="glow" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div className="glow-blooms" aria-hidden="true"></div>
      <GroupHero band={{ id: "agencia", name, logo: agency.logo, ...COLORS }} edit="Configuració de l'agència" help="agencia-config" onEdit={() => router.push(paths.home("config"))} />
      <div className="gr-home one">
        {groups.length > 0 ? <>
          <GroupEvents concerts={concerts} trips={trips} me="" groups={of} navApp={navApp} today={day} />
          <section className="gr-card ag-groups" style={hue(290)}>
            <Link href={paths.groups} className="gr-hit" aria-label="Obre Grups" data-help="agencia-grups" />
            <div className="gr-card-head"><span className="gr-ic"><Icon name="grid" size={18} /></span><h2>Grups</h2><span className="gr-grow" /><small>{groups.length}</small><Icon name="next" size={18} /></div>
            <div className="ag-row">
              {groups.map((g) => <button key={g.id} type="button" onClick={() => goGroup(g.id, paths.home())}><GroupFace group={g} /><span>{g.name}</span><small>{says(allComing(g))}</small></button>)}
            </div>
          </section>
        </> : (
          <section className="gr-card ag-first" style={hue(290)}>
            <span className="gr-ic"><Icon name="grid" size={26} /></span>
            <h2>Encara no hi ha cap grup</h2>
            {canCreate ? <Link href={paths.newGroupHere} className="ag-new" data-help="agencia-grup-crea"><Icon name="plus" size={18} />Crea un grup</Link> : <p>Qui porta l&apos;agència te n&apos;ha d&apos;assignar algun.</p>}
          </section>
        )}
        <div className="ag-cards">
          {cards.map(([href, label, icon, h, says, help]) => (
            <Link key={href} href={href} className="gr-card" style={hue(h)} data-help={help}>
              <span className="gr-ic"><Icon name={icon} size={19} /></span><span><b>{label}</b><small>{says}</small></span>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
