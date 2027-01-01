"use client";

import { useEffect, useRef, type CSSProperties, type DragEvent, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import BackLink from "@/components/BackLink";
import { FileSheet, FolderSheet } from "@/components/DriveEdit";
import DriveViewer from "@/components/DriveViewer";
import Icon from "@/components/Icon";
import NotHere from "@/components/NotHere";
import Sheet from "@/components/Sheet";
import { showFail, showSoon } from "@/components/Soon";
import useDriveUploads, { uploads } from "@/components/useDriveUploads";
import { GROUP_TABS, helpMark, type HomeTab, type SectionCard } from "@/components/GroupHome";
import { ACCEPT, clock, coverOf, inFolder, isClear, megas, opens, spaceState, usageOf, type DriveData, type DriveFile, type DriveFolder, type DriveUsage } from "@/lib/drive";
import type { Job } from "@/lib/drive-upload";
import { screenIn } from "@/lib/motion";
import { folderAt, paths } from "@/lib/paths";

const hue = (h: number) => ({ "--hue": h }) as CSSProperties;
const files = (n: number) => (n ? `${n} ${n === 1 ? "fitxer" : "fitxers"}` : "Buida");

// «Documents», el drive del grup: les carpetes (els riders en són una de fixa) i el que hi ha solt.
// Els vehicles i els contactes no són fitxers: hi van a part, en dues targetes. A baix, l'espai.
export default function GroupDrive({ bandId, drive, tiles, onOpen }: { bandId: string; drive: DriveData; tiles: SectionCard[]; onOpen: (t: HomeTab) => void }) {
  const router = useRouter(), ready = !!drive.ready, canAdd = drive.canAdd !== false;
  // La carpeta oberta viu a l'adreça: així el botó d'enrere del mòbil en surt.
  const pathname = usePathname(), [fresh, setFresh] = useState<DriveFolder | null>(null);
  // «fresh»: la que s'acaba de crear, mentre la pàgina no la porta. Així el que s'hi puja de seguida ja hi va.
  const found = folderAt(pathname, drive.folders) || folderAt(pathname, fresh ? [fresh] : []), folder = found || null, at = folder?.id || null;
  // Si se n'ha canviat el nom, l'adreça es posa al dia; si s'ha eliminat mentre hi érem, la llista; si no hi ha estat mai, es diu.
  const seen = useRef(false), proper = folder ? paths.folder(folder.id, folder.name) : found === null && seen.current ? paths.home("recursos") : null;
  if (folder) seen.current = true;
  useEffect(() => { if (proper && proper !== window.location.pathname && pathname === window.location.pathname) window.history.replaceState(window.history.state, "", proper); }, [proper, pathname]);
  const [editing, setEditing] = useState<DriveFile | null>(null), [naming, setNaming] = useState<DriveFolder | "nova" | null>(null), [over, setOver] = useState(false);
  const [space, setSpace] = useState(false), [open, setOpen] = useState<DriveFile | null>(null);
  const jobs = useDriveUploads(bandId, drive.files.map((f) => f.id), () => router.refresh()), here = jobs.filter((j) => j.folderId === at);
  const { media, docs } = inFolder(drive.files, at), full = !!drive.usage && spaceState(drive.usage) === "full";
  const picker = useRef<HTMLInputElement>(null), box = useRef<HTMLDivElement>(null), was = useRef(at);
  useEffect(() => {
    if (was.current === at) return;
    was.current = at;
    if (box.current) screenIn(box.current, !at);
  }, [at]);

  function enter(f: { id: string; name: string }) { window.history.pushState({ carpeta: f.id }, "", paths.folder(f.id, f.name)); window.scrollTo(0, 0); }
  function leave() {
    if (window.history.state?.carpeta) window.history.back(); // s'hi ha entrat des d'aquí
    else window.history.replaceState(null, "", paths.home("recursos"));
  }
  const upload = (list: FileList | null) => { if (list?.length) uploads.add(bandId, at, [...list]); };
  const pick = () => (!ready ? showSoon("Pujar fitxers") : full ? showFail("No hi cap res més. Elimina algun fitxer per fer lloc.") : picker.current?.click());
  // A l'ordinador, també arrossegant-los a sobre.
  const drops = ready && canAdd ? {
    onDragOver: (e: DragEvent) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setOver(true); } },
    onDragLeave: (e: DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); },
    onDrop: (e: DragEvent) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setOver(false); upload(e.dataTransfer.files); } },
  } : {};
  const riders = tiles.find((t) => t.tab === "documents"), cards = tiles.filter((t) => t.tab !== "documents");

  if (found === null && !seen.current) return <NotHere />;
  const put = canAdd && <button type="button" className="es-btn main dv-add" data-help="drive-puja" onClick={pick}><Icon name="upload" size={19} /><span>Puja fitxers</span></button>;

  return (
    <div ref={box} className={"dv" + (over ? " over" : "")} {...drops}>
      <input ref={picker} type="file" multiple hidden accept={ACCEPT} onChange={(e) => { upload(e.target.files); e.target.value = ""; }} />
      {!folder && (cards.length > 0 || canAdd) && (
        <div className="dv-tiles">
          {cards.map((t) => {
            const m = GROUP_TABS[t.tab];
            return (
              <button key={t.tab} type="button" className="dv-tile" style={hue(m.hue)} data-help={helpMark[t.tab]} onClick={() => onOpen(t.tab)}>
                <span className="gr-ic"><Icon name={m.icon} size={18} /></span><b>{m.label}</b>
              </button>
            );
          })}
          {put}
        </div>
      )}

      {folder && <div className="dv-bar">
        <BackLink onClick={leave} className="icon-only"><span className="sr-only">Torna a Documents</span></BackLink>
        <h2 className="routes-title">{folder.name}</h2>
        {folder.mine && <button type="button" className="dv-pen" aria-label={`Edita la carpeta ${folder.name}`} title="Edita la carpeta" onClick={() => setNaming(folder)}><Icon name="edit" size={17} /></button>}
        {put}
      </div>}

      {!folder && (
        <div className="dv-folds">
          {riders && (
            <button type="button" className="dv-fold" style={hue(GROUP_TABS.documents.hue)} data-help={helpMark.documents} onClick={() => onOpen("documents")}>
              <span className="dv-cover"><Icon name={GROUP_TABS.documents.icon} size={30} /></span><b>Riders</b><small>{riders.short}</small>
            </button>
          )}
          {drive.folders.map((f) => {
            const cover = coverOf(drive.files, f.id), up = jobs.filter((j) => j.folderId === f.id && (j.state === "espera" || j.state === "puja")).length;
            return (
              <button key={f.id} type="button" className="dv-fold" style={hue(290)} onClick={() => enter(f)}>
                <span className={"dv-cover" + (cover.length > 1 ? " four" : "")}>{cover.length ? cover.map((x) => <img key={x.id} className={isClear(x.name) ? "clear" : undefined} src={x.thumb} alt="" loading="lazy" />) : <Icon name="folder" size={30} />}</span>
                <b>{f.name}</b><small>{up ? `Pujant-n'hi ${up}` : files(drive.files.filter((x) => x.folderId === f.id).length)}</small>
              </button>
            );
          })}
          {canAdd && (
            <button type="button" className="dv-fold new" data-help="drive-carpeta" onClick={() => (ready ? setNaming("nova") : showSoon("Fer carpetes"))}>
              <span className="dv-cover"><Icon name="plus" size={26} /></span><b>Carpeta nova</b>
            </button>
          )}
        </div>
      )}

      {here.length > 0 && <Uploading jobs={here} />}

      {media.length > 0 && (
        <div className="dv-grid">
          {media.map((f) => (
            <button key={f.id} type="button" aria-label={`Obre ${f.kind === "foto" ? "la foto" : "el vídeo"}: ${f.name}`} onClick={() => setOpen(f)}>
              {f.thumb ? <img className={isClear(f.name) ? "clear" : undefined} src={f.thumb} alt="" loading="lazy" /> : <Icon name={f.kind === "foto" ? "image" : "film"} size={26} />}
              {f.kind === "video" && <><i><Icon name="play" size={17} /></i>{f.seconds ? <em>{clock(f.seconds)}</em> : null}</>}
            </button>
          ))}
        </div>
      )}
      {docs.length > 0 && (
        <div className="dv-press">
          {docs.map((f) => (
            <div key={f.id} style={hue(215)}>
              <a href={f.url + (opens(f.name) ? "" : "?baixa")} target={opens(f.name) ? "_blank" : undefined} rel="noreferrer"><span className="gr-ic"><Icon name="file" size={18} /></span><span><b>{f.name}</b><small>{megas(f.size)}</small></span></a>
              {opens(f.name) && <a className="dv-pen" href={f.url + "?baixa"} download aria-label={`Descarrega ${f.name}`} title="Descarrega"><Icon name="download" size={17} /></a>}
              {f.mine && <button type="button" className="dv-pen" aria-label={`Edita ${f.name}`} title="Edita" onClick={() => setEditing(f)}><Icon name="edit" size={17} /></button>}
            </div>
          ))}
        </div>
      )}
      {folder && !media.length && !docs.length && !here.length && (
        <div className="dv-none" style={hue(290)}><span className="gr-ic"><Icon name="folder" size={22} /></span><p>Encara no hi ha res</p></div>
      )}

      {!folder && drive.usage && <SpaceBar usage={drive.usage} onOpen={() => setSpace(true)} />}
      {space && drive.usage && (
        <Sheet alone title="Espai del grup" sub={megas(usageOf(drive.usage))} onClose={() => setSpace(false)}><SpaceParts usage={drive.usage} /></Sheet>
      )}
      {open && <DriveViewer files={media} at={drive.files.find((f) => f.id === open.id) || open} onMove={setOpen} onClose={() => setOpen(null)} onEdit={setEditing} />}
      {editing && (
        <FileSheet bandId={bandId} file={editing} folders={drive.folders} onClose={() => setEditing(null)}
          onDone={() => { setEditing(null); setOpen(null); router.refresh(); }} />
      )}
      {naming && (
        <FolderSheet bandId={bandId} folder={naming === "nova" ? null : naming} onClose={() => setNaming(null)}
          onDone={(id, name) => { setNaming(null); if (!id) { setFresh(null); leave(); } else if (naming === "nova") { setFresh({ id, name, mine: true }); enter({ id, name }); } router.refresh(); }} />
      )}
    </div>
  );
}

// El que s'està pujant: la miniatura amb el progrés a sobre, i el que no ha pogut ser, amb el motiu.
function Uploading({ jobs }: { jobs: Job[] }) {
  const bad = jobs.filter((j) => j.state === "error"), good = jobs.filter((j) => j.state !== "error"), left = good.filter((j) => j.state !== "fet").length;
  return (
    <section className="dv-up">
      {good.length > 0 && (
        <>
          <h2 className="dv-sub" role="status"><Icon name="upload" size={17} />{left ? `Pujant ${good.length - left + 1} de ${good.length}` : "Fet"}</h2>
          <div className="dv-grid">
            {good.map((j) => (
              <div key={j.key} className={"dv-job " + j.state}>
                {j.preview ? <img src={j.preview} alt="" /> : <><Icon name={j.kind === "video" ? "film" : j.kind === "foto" ? "image" : "file"} size={26} /><small>{j.name}</small></>}
                {j.state !== "fet" && (
                  <>
                    <span className="dv-ring" role="progressbar" aria-label={j.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(j.part * 100)}>
                      <svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="19" /><circle cx="22" cy="22" r="19" pathLength={100} strokeDasharray={`${Math.max(3, j.part * 100)} 100`} /></svg>
                    </span>
                    <button type="button" aria-label={`Cancel·la ${j.name}`} title="Cancel·la" onClick={() => uploads.cancel(j.key)}><Icon name="x" size={18} /></button>
                  </>
                )}
              </div>
            ))}
          </div>
        </>
      )}
      {bad.map((j) => (
        <div key={j.key} className="dv-bad" role="alert">
          <Icon name="alert" size={18} /><span><b>{j.name}</b><small>{j.error}</small></span>
          {j.canRetry && <button type="button" className="dv-pen" aria-label={`Torna a provar ${j.name}`} title="Torna-ho a provar" onClick={() => uploads.retry(j.key)}><Icon name="refresh" size={17} /></button>}
          <button type="button" className="dv-pen" aria-label={`Treu ${j.name}`} title="Treu-lo de la llista" onClick={() => uploads.cancel(j.key)}><Icon name="x" size={17} /></button>
        </div>
      ))}
    </section>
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
  const parts = ([["Fotos", usage.photos || 0, 290], ["Vídeos", usage.videos || 0, 340], ["Documents", usage.press || 0, 215], ["Àudios", usage.audios, 155], ["Partitures", usage.scores, 255], ["Riders i portades", usage.other, 75]] as [string, number, number][]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  if (!parts.length) return <p className="te-sub">El grup encara no té cap fitxer.</p>;
  return (
    <div className="dv-parts">
      {parts.map(([label, n, h]) => (
        <div key={label} style={hue(h)}><span><b>{label}</b><small>{megas(n)}</small></span><span className="dv-line" aria-hidden="true"><i style={width(n, usageOf(usage))} /></span></div>
      ))}
    </div>
  );
}
