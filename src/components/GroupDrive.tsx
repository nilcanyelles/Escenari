"use client";

import { useState, type CSSProperties } from "react";
import DriveViewer from "@/components/DriveViewer";
import Icon, { type IconName } from "@/components/Icon";
import Sheet from "@/components/Sheet";
import { showSoon } from "@/components/Soon";
import { GROUP_TABS, helpMark, type HomeTab, type SectionCard } from "@/components/GroupHome";
import { VIDEO_MAX, clock, megas, shown, spaceState, usageOf, type DriveData, type DriveFile, type DriveFilter, type DriveUsage } from "@/lib/drive";

const hue = (h: number) => ({ "--hue": h }) as CSSProperties;
const FILTERS: [DriveFilter, string, IconName, number, string][] = [
  ["tot", "Tot", "grid", 290, "Encara no hi ha res"],
  ["foto", "Fotos", "image", 290, "Encara no hi ha cap foto"],
  ["video", "Vídeos", "film", 340, "Encara no hi ha cap vídeo"],
  ["premsa", "Premsa", "news", 215, "Encara no hi ha cap document de premsa"],
];
// El que es podrà afegir. Encara no està connectat: cada opció avisa que arribarà aviat.
const ADD: [string, string, IconName, number, string][] = [
  ["Fotos", "Unes quantes alhora", "image", 290, "Pujar fotos"],
  ["Vídeos curts", `Fins a ${megas(VIDEO_MAX)} cadascun`, "film", 340, "Pujar vídeos"],
  ["Premsa", "PDF o document", "file", 215, "Pujar documents de premsa"],
  ["Carpeta", "Per a un bolo o una sessió", "folder", 75, "Fer carpetes"],
];

// «Documents», el drive del grup: a dalt, petits, els riders, els vehicles i els contactes; a sota,
// les fotos, els vídeos i la premsa, tots a la vista, i l'espai que queda.
export default function GroupDrive({ drive, tiles, onOpen }: { drive: DriveData; tiles: SectionCard[]; onOpen: (t: HomeTab) => void }) {
  const [filter, setFilter] = useState<DriveFilter>("tot"), [folder, setFolder] = useState<string | null>(null);
  const [adding, setAdding] = useState(false), [space, setSpace] = useState(false), [open, setOpen] = useState<DriveFile | null>(null);
  const { media, press } = shown(drive.files, filter, folder), state = drive.usage ? spaceState(drive.usage) : "good";
  const now = FILTERS.find(([k]) => k === filter)!;
  const add = <button type="button" className="es-btn main dv-add" onClick={() => setAdding(true)}><Icon name="plus" size={20} /><span>Afegeix</span></button>;

  return (
    <div className="dv">
      <div className="dv-tiles">
        {tiles.map((t) => {
          const m = GROUP_TABS[t.tab];
          return (
            <button key={t.tab} type="button" className="dv-tile" style={hue(m.hue)} data-help={helpMark[t.tab]} onClick={() => onOpen(t.tab)}>
              <span className="gr-ic"><Icon name={m.icon} size={18} /></span><span><b>{m.label}</b><small>{t.short}</small></span>
            </button>
          );
        })}
      </div>

      <div className="dv-bar">
        <div className="dv-tabs" role="group" aria-label="Què es veu">
          {FILTERS.map(([k, label, icon, h]) => (
            <button key={k} type="button" style={hue(h)} aria-pressed={filter === k} onClick={() => setFilter(k)}><Icon name={icon} size={18} />{label}</button>
          ))}
        </div>
        {add}
      </div>

      {drive.folders.length > 0 && (
        <div className="dv-folders" role="group" aria-label="Carpetes">
          {[{ id: null, name: "Totes" }, ...drive.folders].map((f) => (
            <button key={f.id || "totes"} type="button" aria-pressed={folder === f.id} onClick={() => setFolder(f.id)}><Icon name="folder" size={16} />{f.name}</button>
          ))}
        </div>
      )}

      {media.length > 0 && (
        <div className={"dv-grid" + (filter === "video" ? " wide" : "")}>
          {media.map((f) => (
            <button key={f.id} type="button" aria-label={`Obre ${f.kind === "foto" ? "la foto" : "el vídeo"}: ${f.name}`} onClick={() => setOpen(f)}>
              {f.thumb ? <img src={f.thumb} alt="" loading="lazy" /> : <Icon name={f.kind === "foto" ? "image" : "film"} size={26} />}
              {f.kind === "video" && <><i><Icon name="play" size={17} /></i>{f.seconds ? <em>{clock(f.seconds)}</em> : null}</>}
            </button>
          ))}
        </div>
      )}
      {press.length > 0 && (
        <section>
          {filter === "tot" && media.length > 0 && <h2 className="dv-sub"><Icon name="news" size={17} />Premsa</h2>}
          <div className="dv-press">
            {press.map((f) => (
              <a key={f.id} href={f.url} target="_blank" rel="noreferrer" style={hue(215)}>
                <span className="gr-ic"><Icon name="file" size={18} /></span><span><b>{f.name}</b><small>{megas(f.size)}</small></span>
              </a>
            ))}
          </div>
        </section>
      )}
      {!media.length && !press.length && (
        <div className="dv-none" style={hue(now[3])}>
          {filter === "tot" ? <span className="dv-none-ics">{FILTERS.slice(1).map(([k, , icon, h]) => <span key={k} className="gr-ic" style={hue(h)}><Icon name={icon} size={20} /></span>)}</span>
            : <span className="gr-ic"><Icon name={now[2]} size={22} /></span>}
          <p>{now[4]}</p>
        </div>
      )}

      {drive.usage && <SpaceBar usage={drive.usage} onOpen={() => setSpace(true)} />}

      {adding && (
        <Sheet alone title="Afegeix" onClose={() => setAdding(false)}>
          {state === "full" && <p className="dv-full"><Icon name="alert" size={18} />No hi cap res més. El que ja hi ha es continua veient.</p>}
          <div className="gs-choices">
            {ADD.map(([label, sub, icon, h, what]) => (
              <button key={label} type="button" style={hue(h)} onClick={() => { setAdding(false); showSoon(what); }}>
                <span className="gr-ic"><Icon name={icon} size={18} /></span><span className="dv-opt"><b>{label}</b><small>{sub}</small></span><em>Ben aviat</em>
              </button>
            ))}
          </div>
        </Sheet>
      )}
      {space && drive.usage && (
        <Sheet alone title="Espai del grup" sub={megas(usageOf(drive.usage))} onClose={() => setSpace(false)}><SpaceParts usage={drive.usage} /></Sheet>
      )}
      {open && <DriveViewer files={media} at={open} onMove={setOpen} onClose={() => setOpen(null)} />}
    </div>
  );
}

const width = (bytes: number, of: number) => ({ width: `${Math.min(100, (bytes / of) * 100)}%` });

// L'espai: el color és el que ocupa el grup; en gris, la resta de l'app, que també compta per al límit.
function SpaceBar({ usage, onOpen }: { usage: DriveUsage; onOpen: () => void }) {
  const mine = usageOf(usage), state = spaceState(usage);
  return (
    <button type="button" className={"dv-space " + state} onClick={onOpen}>
      <span><b>{state === "full" ? "No hi cap res més" : state === "low" ? "Queda poc espai" : "Espai del grup"}</b><small>{megas(mine)}</small></span>
      <span className="dv-line" aria-hidden="true"><i style={width(mine, usage.limit)} /><u style={width(usage.all - mine, usage.limit)} /></span>
    </button>
  );
}

function SpaceParts({ usage }: { usage: DriveUsage }) {
  const parts = ([["Àudios", usage.audios, 155], ["Partitures", usage.scores, 290], ["Riders i portades", usage.other, 75]] as [string, number, number][]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  if (!parts.length) return <p className="te-sub">El grup encara no té cap fitxer.</p>;
  return (
    <div className="dv-parts">
      {parts.map(([label, n, h]) => (
        <div key={label} style={hue(h)}><span><b>{label}</b><small>{megas(n)}</small></span><span className="dv-line" aria-hidden="true"><i style={width(n, usageOf(usage))} /></span></div>
      ))}
    </div>
  );
}
