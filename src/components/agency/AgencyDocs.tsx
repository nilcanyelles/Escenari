"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import GroupDrive from "@/components/GroupDrive";
import { GROUP_TABS, GroupBar, helpMark, type HomeTab, type SectionCard } from "@/components/GroupHome";
import { GsEmpty } from "@/components/GroupParts";
import GroupVehicles from "@/components/GroupVehicles";
import Icon, { type IconName } from "@/components/Icon";
import { RidersPanel } from "@/components/MaterialPanels";
import NotHere from "@/components/NotHere";
import Sheet from "@/components/Sheet";
import { coverOf, isClear, type DriveData } from "@/lib/drive";
import { useIsomorphicLayoutEffect } from "@/lib/layout-effect";
import type { Rider } from "@/lib/material-types";
import { screenIn } from "@/lib/motion";
import { folderAt, paths, placeIn, withParams } from "@/lib/paths";
import type { Band } from "@/lib/types";
import GroupChips, { Face, useGroupFilter } from "./GroupChips";

const hue = (h: number) => ({ "--hue": h }) as CSSProperties;
const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;
const ADD: Partial<Record<HomeTab, [string, string]>> = { recursos: ["Puja fitxers", "drive-puja"], documents: ["Puja un rider", "grup-rider-puja"], cotxes: ["Afegeix un vehicle", "grup-vehicle-afegeix"] };

// Els documents de tots els grups de l'agència: amb «Tots», grup per grup; triant-ne un, la mateixa pantalla que hi ha a
// dins d'aquell grup. Els contactes tenen la seva (AgencyContacts).
export default function AgencyDocs({ agency, bands, riders, drives, names, me, contacts, canCreate }: {
  agency: string; bands: Band[]; riders: Rider[]; drives: Record<string, DriveData>; names: Record<string, string>; me: string; contacts: number; canCreate: boolean;
}) {
  const router = useRouter(), path = usePathname(), tab = placeIn(path), [filter, pick] = useGroupFilter(bands);
  const [asking, setAsking] = useState(false), box = useRef<HTMLDivElement>(null);
  // Una carpeta oberta: és del grup que la té. Si s'acaba de crear o d'eliminar, del que es mirava.
  const inFolder = tab === "recursos" && path !== paths.home("recursos"), last = useRef("");
  const holder = inFolder ? bands.find((b) => folderAt(path, drives[b.id].folders))?.id || last.current : filter;
  last.current = holder;
  const band = bands.find((b) => b.id === holder);

  const was = useRef(tab);
  useIsomorphicLayoutEffect(() => { const from = was.current; was.current = tab; if (from !== tab && from && tab && box.current) screenIn(box.current, tab === "recursos"); }, [tab]);
  const at = (t: HomeTab) => withParams(paths.home(t), filter ? { filtre: filter } : {});
  function open(t: HomeTab) {
    if (t === "contactes") return router.push(at(t));
    window.history.pushState({ from: "recursos" }, "", at(t));
    window.scrollTo(0, 0);
  }
  const back = () => { if (window.history.state?.from === "recursos") window.history.back(); else window.history.replaceState(null, "", at("recursos")); };
  // Afegir des de «Tots»: primer de quin grup és; després, el mateix botó que té aquell grup.
  function addTo(id: string) {
    setAsking(false);
    pick(id);
    box.current?.querySelector<HTMLButtonElement>(`[data-help="${ADD[tab!]![1]}"]`)?.click();
  }

  if (inFolder && !band) return <NotHere />;
  if (tab !== "recursos" && tab !== "documents" && tab !== "cotxes") return null;
  const of = (b: Band) => riders.filter((r) => r.bandId === b.id), cars = bands.reduce((n, b) => n + (b.vehicles?.length || 0), 0);
  const tiles = (b: Band): SectionCard[] => ([["documents", of(b).length ? many(of(b).length, "rider", "riders") : "Cap encara"], ["cotxes", ""], ["contactes", ""]] as [HomeTab, string][]).map(([t, short]) => ({ tab: t, short, pills: [], rows: [] }));
  const head = (b: Band, n: string, go = true) => (
    <header className="ag-sec"><Face g={b} /><h2>{b.name}</h2>{n && <small>{n}</small>}{go && <button type="button" aria-label={`Tot el de ${b.name}`} title={`Tot el de ${b.name}`} onClick={() => { pick(b.id); window.scrollTo(0, 0); }}><Icon name="next" size={18} /></button>}</header>
  );
  const add = !band && bands.length > 0 && <button type="button" className="ag-new" onClick={() => (bands.length > 1 ? setAsking(true) : addTo(bands[0].id))} data-help="agencia-afegeix"><Icon name={tab === "cotxes" ? "plus" : "upload"} size={18} />{ADD[tab]![0]}</button>;
  const none = (icon: IconName, text: string) => <div className="gs"><GsEmpty icon={icon}>{text}</GsEmpty></div>;

  return (
    <div ref={box} className="glow ag ag-docs" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="glow-blooms" aria-hidden="true"></div>
      {tab === "recursos" ? !inFolder && <header className="ag-head"><h1>Documents</h1>{add}</header>
        : <div className="ag-head in"><GroupBar name={agency} tab={tab} back="recursos" onBack={back} />{add}</div>}
      {!inFolder && <GroupChips groups={bands} value={filter} onPick={pick} />}

      {tab === "recursos" && (band ? <GroupDrive key={band.id} bandId={band.id} drive={drives[band.id]} tiles={tiles(band)} onOpen={open} /> : (
        <div className="dv">
          <div className="ag-tiles">
            {([["documents", many(riders.length, "rider", "riders")], ["cotxes", many(cars, "vehicle", "vehicles")], ["contactes", many(contacts, "persona", "persones")]] as [HomeTab, string][]).map(([t, says]) => (
              <button key={t} type="button" className="dv-tile" style={hue(GROUP_TABS[t].hue)} data-help={helpMark[t]} onClick={() => open(t)}><span className="gr-ic"><Icon name={GROUP_TABS[t].icon} size={19} /></span><span><b>{GROUP_TABS[t].label}</b><small>{says}</small></span></button>
            ))}
            <Link href={paths.people} className="dv-tile" style={hue(290)} data-help="agencia-base"><span className="gr-ic"><Icon name="users" size={19} /></span><span><b>Base de dades</b><small>Tota la gent</small></span></Link>
          </div>
          {!bands.length && canCreate && <Link href={paths.newGroupHere} className="ag-new mid"><Icon name="plus" size={18} />Crea un grup</Link>}
          {bands.filter((b) => drives[b.id].folders.length || drives[b.id].files.length).map((b) => <section key={b.id}>{head(b, "")}<Folders drive={drives[b.id]} onAll={() => { pick(b.id); window.scrollTo(0, 0); }} /></section>)}
        </div>
      ))}

      {tab === "documents" && (band ? <div className="gs"><RidersPanel key={band.id} band={band} riders={of(band)} canEdit /></div>
        : riders.length ? <div className="gs">{bands.filter((b) => of(b).length).map((b) => <RidersPanel key={b.id} band={b} riders={of(b)} canEdit head={head(b, many(of(b).length, "rider", "riders"))} />)}</div>
        : none("file", "Encara no hi ha cap rider"))}

      {tab === "cotxes" && (band ? <div className="gs"><GroupVehicles key={band.id} band={band} canEdit me={names[band.id] || me} /></div>
        : cars ? <div className="gs">{bands.filter((b) => b.vehicles?.length).map((b) => <GroupVehicles key={b.id} band={b} canEdit me={names[b.id] || me} head={head(b, many(b.vehicles!.length, "vehicle", "vehicles"))} />)}</div>
        : none("van", "Encara no hi ha cap vehicle"))}

      {asking && (
        <Sheet alone title="De quin grup?" onClose={() => setAsking(false)}>
          <div className="ne-groups">{bands.map((b) => <button key={b.id} type="button" onClick={() => addTo(b.id)}><Face g={b} />{b.name}</button>)}</div>
        </Sheet>
      )}
    </div>
  );
}

// Les carpetes d'un grup, i el que hi té solt, a la llista de tots.
function Folders({ drive, onAll }: { drive: DriveData; onAll: () => void }) {
  const loose = drive.files.filter((f) => !f.folderId).length;
  const tile = (key: string, name: string, n: number, cover: ReturnType<typeof coverOf>, go: () => void): ReactNode => (
    <button key={key} type="button" className="dv-fold" style={hue(290)} onClick={go}>
      <span className={"dv-cover" + (cover.length > 1 ? " four" : "")}>{cover.length ? cover.map((x) => <img key={x.id} className={isClear(x.name) ? "clear" : undefined} src={x.thumb} alt="" loading="lazy" />) : <Icon name="folder" size={30} />}</span>
      <b>{name}</b><small>{n ? many(n, "fitxer", "fitxers") : "Buida"}</small>
    </button>
  );
  return (
    <div className="dv-folds">
      {drive.folders.map((f) => tile(f.id, f.name, drive.files.filter((x) => x.folderId === f.id).length, coverOf(drive.files, f.id), () => { window.history.pushState({ carpeta: f.id }, "", paths.folder(f.id, f.name)); window.scrollTo(0, 0); }))}
      {loose > 0 && tile("solts", "Sense carpeta", loose, [], onAll)}
    </div>
  );
}
