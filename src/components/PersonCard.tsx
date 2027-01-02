"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Icon, { type IconName } from "@/components/Icon";
import BandLogo from "@/components/BandLogo";
import Sheet, { useDragToClose } from "@/components/Sheet";
import VerifiedTick from "@/components/VerifiedTick";
import CrewField from "@/components/CrewField";
import InstrumentPicker, { InstrumentsSheet } from "@/components/InstrumentPicker";
import ProfileEditor from "@/app/persona/[token]/ProfileEditor";
import ProfileShareModal from "@/app/persona/[token]/ProfileShareModal";
import { updateBandCrewAction, updateBandInstrumentsAction } from "@/app/p/profile-actions";
import { goGroup } from "@/lib/band-cookie";
import { CrewRoleSvg, crewRoleIconKey } from "@/lib/crewRoles";
import type { CardGroup, PersonCardData } from "@/lib/person-card";
import { waNumber } from "@/lib/phone";
import { socialLink } from "@/lib/social-links";
import { bandColor, instrumentIconFor } from "@/lib/tags";
import { paths } from "@/lib/paths";

// La fitxa d'una persona, com un cartell: la foto, el nom, què fa, com contactar-hi, les
// xifres i els grups, tot d'un cop d'ull. La mateixa al teu perfil, des d'Equip i als enllaços /persona/….

const one = (n: number, un: string, molts: string) => (n === 1 ? un : molts);
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
const colors = (g: { id: string; color1: string; color2: string }) =>
  ({ "--c1": g.color1 || bandColor(g.id).color, "--c2": g.color2 || bandColor(g.id + "x").color }) as CSSProperties;

// «Crew» sol vol dir que encara no se sap què hi fa.
const crewOf = (g: CardGroup) => g.crew.filter((x) => x !== "Crew");

function Chip({ name, crew }: { name: string; crew?: boolean }) {
  return <span className="per-chip">{crew ? <CrewRoleSvg icon={crewRoleIconKey(name)} size={17} /> : <img src={instrumentIconFor(name)} alt="" />}{name}</span>;
}
const Face = ({ g }: { g: CardGroup }) => g.logo ? <BandLogo className="per-logo" src={g.logo} alt="" /> : <span className="per-logo none" style={colors(g)} aria-hidden="true">{initials(g.name)}</span>;

function Figures({ list }: { list: [number | string | null, string, boolean?][] }) {
  const some = list.filter(([n]) => n);
  return some.length ? <div className="per-nums">{some.map(([n, label, big]) => <div key={label} className={big ? "big" : undefined}><b>{n}</b>{label}</div>)}</div> : null;
}

/** «here»: el grup des d'on s'obre, que surt ressaltat. «onClose»: si es pot tancar. «loading»: encara n'arriba la resta. «foot»: què s'hi pot fer, al final de tot. */
export default function PersonCard({ card: c, here, foot, loading, onClose, onChanged }: { card: PersonCardData; here?: string; foot?: React.ReactNode; loading?: boolean; onClose?: () => void; onChanged: () => void }) {
  const router = useRouter();
  const [groupId, setGroupId] = useState(""), [sheet, setSheet] = useState<"" | "bio" | "edit" | "share">("");
  // Al teu perfil, els grups que tens amagats només surten a l'edició.
  const groups = c.mine ? c.groups.filter((g) => !g.hidden) : c.groups;
  const group = groups.find((g) => g.id === groupId);
  const [plays, setPlays] = useState<{ g: CardGroup; list: string[]; crew: string[] } | null>(null);
  const root = useDragToClose(onClose), detail = useRef<HTMLDivElement>(null), bio = useRef<HTMLSpanElement>(null);

  const keys = useRef<() => boolean>(() => false);
  keys.current = () => {
    if (sheet || plays || document.querySelector(":is(.te-scrim, .modal-overlay):not([data-leaving])")) return false;
    if (group) setGroupId(""); else if (onClose) onClose(); else return false;
    return true;
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && keys.current()) e.stopPropagation(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => { if (groupId) detail.current?.scrollIntoView({ block: "nearest" }); }, [groupId]);

  // Tot en una sola pantalla, sense res per baixar: si no hi cap, s'estreny pas a pas («data-tight»).
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const info = el.querySelector<HTMLElement>(".per-info")!, fits = () => el.scrollHeight <= el.clientHeight + 1;
    const size = (z: number) => { info.style.zoom = z === 1 ? "" : String(z); info.style.setProperty("--z", String(z)); };
    const fit = () => {
      size(1); el.dataset.tight = "";
      for (const step of ["1", "1 2", "1 2 3"]) { if (fits()) return; el.dataset.tight = step; }
      // Encara no: una mica més petit i, si ni així, dels grups només el logo (en tocar-lo surt la resta).
      for (const [step, sizes] of [["1 2 3", [0.94, 0.88]], ["1 2 3 4", [1, 0.92, 0.84, 0.76, 0.68, 0.6, 0.52]]] as const)
        for (const z of sizes) { if (fits()) return; el.dataset.tight = step; size(z); }
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el); ro.observe(info);
    document.fonts?.ready.then(fit);
    return () => ro.disconnect();
  }, [c, groupId, loading, root]);

  // La bio només es pot obrir si no hi cap sencera.
  const [long, setLong] = useState(false);
  useEffect(() => {
    const el = bio.current;
    if (!el) return;
    const look = () => setLong(el.scrollHeight > el.clientHeight + 1);
    look();
    const ro = new ResizeObserver(look);
    ro.observe(el);
    return () => ro.disconnect();
  }, [c.bio, groupId]);

  async function savePlays() {
    const p = plays!;
    setPlays(null);
    const work = [
      p.list.length > 0 && p.list.join("\n") !== p.g.instruments.join("\n") && (() => updateBandInstrumentsAction(c.token, p.g.id, p.list)),
      p.crew.join("\n") !== crewOf(p.g).join("\n") && (() => updateBandCrewAction(c.token, p.g.id, p.crew.join(", "))),
    ].filter((w) => !!w);
    if (!work.length) return;
    for (const w of work) {
      const res = await w().catch(() => ({ ok: false, error: "No s'ha pogut desar. Torna-ho a provar." }));
      if (!res.ok) alert(res.error);
    }
    onChanged();
    router.refresh();
  }
  function openGroup(g: CardGroup) {
    goGroup(g.id, g.open!);
  }

  const wa = waNumber(c.phone), ig = c.ig && socialLink("instagram", c.ig);
  const reach = ([
    c.phone && ["phone", "Truca", c.phone, `tel:${c.phone.replace(/\s/g, "")}`],
    wa && ["whatsapp", "WhatsApp", c.phone, `https://wa.me/${wa}`],
    c.email && ["mail", "Correu", c.email, `mailto:${c.email}`],
    ig && ["instagram", "Instagram", "@" + c.ig.replace(/^@/, ""), ig],
  ].filter(Boolean)) as [IconName, string, string, string][];
  const look = groups[0] ? colors(groups[0]) : colors({ id: c.token || c.name, color1: "", color2: "" });
  const first = c.does.find((d) => !d.crew), k = groups.length, long_name = c.name.length > 24;
  const photo = c.photo && `/api/file/${c.photo}`;

  return (
    <section ref={root} className={"per" + (group ? " open" : "")} style={look} role={onClose ? "dialog" : undefined} aria-label={`Perfil de ${c.name}`} tabIndex={-1}>
      <div className="per-photo"><div className="per-sq">
        {photo ? <img src={photo} alt="" /> : <div className="per-none">{first ? <img src={instrumentIconFor(first.name)} alt="" /> : <b>{initials(c.name)}</b>}</div>}
      </div></div>
      <div className="per-top">
        {onClose && <button type="button" className="per-round close" aria-label="Tanca" title="Tanca" onClick={onClose}><Icon name="x" /></button>}
        <span />
        {c.share && <button type="button" className="per-round" aria-label="Comparteix" title="Comparteix" data-help="perfil-comparteix" onClick={() => setSheet("share")}><Icon name="share" /></button>}
        {c.full && c.edits && <button type="button" className="per-round" aria-label="Edita el perfil" title="Edita el perfil" data-help="perfil-editar" onClick={() => setSheet("edit")}><Icon name="pencil" /></button>}
      </div>

      <div className="per-info">
        <div className={"per-name" + (long_name ? " long" : "")}>
          <h1>{c.name}{c.linked && <VerifiedTick />}</h1>
          {c.username && <p>@{c.username}</p>}
        </div>
        {c.does.length > 0 && <div className="per-row">{c.does.map((d) => <Chip key={d.name + d.crew} {...d} />)}</div>}
        {reach.length > 0 && (
          <div className="per-row">
            {reach.map(([icon, label, what, href]) => <a key={icon} className="per-reach" href={href} title={`${label}: ${what}`} aria-label={`${label}: ${what}`} {...(href.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {})}><Icon name={icon} /></a>)}
          </div>
        )}
        {c.done || c.rehearsals ? (
          <Figures list={[[c.done, one(c.done, "bolo fet", "bolos fets"), true], [c.rehearsals, one(c.rehearsals, "assaig fet", "assajos fets")], [c.since, "primer bolo"]]} />
        ) : k > 0 && !loading && <p className="per-yet">Encara no {c.mine ? "has" : "ha"} fet cap bolo.</p>}

        {c.mine && !c.groups.length && !loading && <Link className="per-join" href={paths.newGroup}><Icon name="users" /><b>Crea un grup<small>Si t&apos;han convidat, obre l&apos;enllaç que t&apos;han passat</small></b><Icon name="next" /></Link>}
        {k > 0 && (
          <div className={"per-groups" + (group ? " mini" : k === 1 ? " one" : k > 3 ? " many" : "")} style={{ "--k": k === 1 ? 1 : k > 3 ? 4 : 3, "--kd": k > 4 ? 4 : k } as CSSProperties}>
            {groups.map((g) => (
              <button key={g.id} type="button" className={"per-group" + (g.id === here ? " here" : "") + (g === group ? " on" : "")} aria-expanded={g === group}
                aria-label={`${g.name}: ${g.done ? `${g.done} ${one(g.done, "bolo fet", "bolos fets")}` : "cap bolo encara"}${g.hidden ? " (amagat als altres)" : ""}`} title={g.name} onClick={() => setGroupId(g === group ? "" : g.id)}>
                <Face g={g} /><b>{g.name}</b><small>{g.done ? `${g.done} ${one(g.done, "bolo", "bolos")}` : "Cap bolo encara"}</small>
                {g.hidden && <Icon name="lock" className="per-lock" />}
              </button>
            ))}
          </div>
        )}
        {group && (
          <div className="per-detail" ref={detail}>
            <div className="per-detail-head">
              <h2>{group.name}</h2>
              {((c.editsGroups && group.plays) || group.runsCrew) && <button type="button" className="per-small" aria-label={`Canvia què hi ${c.mine ? "toques" : "toca"}`} title={`Canvia què hi ${c.mine ? "toques" : "toca"}`} onClick={() => setPlays({ g: group, list: group.instruments, crew: crewOf(group) })}><Icon name="pencil" /></button>}
              <button type="button" className="per-small" aria-label="Tanca el grup" title="Tanca el grup" onClick={() => setGroupId("")}><Icon name="x" /></button>
            </div>
            {group.instruments.length + group.crew.length > 0 && <div className="per-row">{group.instruments.map((x) => <Chip key={x} name={x} />)}{group.crew.map((x) => <Chip key={"c" + x} name={x} crew />)}</div>}
            {group.done || group.rehearsals || group.upcoming
              ? <Figures list={[[group.done, one(group.done, "bolo fet", "bolos fets")], [group.rehearsals, one(group.rehearsals, "assaig fet", "assajos fets")], [group.upcoming, one(group.upcoming, "bolo a la vista", "bolos a la vista")]]} />
              : <p className="per-yet">Encara no hi {c.mine ? "has" : "ha"} fet cap bolo.</p>}
            {group.hidden && <p className="per-note"><Icon name="lock" /><span>Amagat: només el veu la persona i qui porta l&apos;agència</span></p>}
            {group.open && <div className="per-row"><button type="button" className="per-btn" onClick={() => openGroup(group)}>Obre el grup<Icon name="next" /></button></div>}
          </div>
        )}
        {c.bio && !group && <button type="button" className="per-bio" disabled={!long} aria-label={long ? "Llegeix la bio sencera" : undefined} onClick={() => setSheet("bio")}><span ref={bio}>{c.bio}</span></button>}
        {foot && !group && <div className="per-foot">{foot}</div>}
      </div>

      {sheet === "bio" && <Sheet alone title={c.name} onClose={() => setSheet("")}><p className="per-bio-all">{c.bio}</p></Sheet>}
      {plays?.g.runsCrew && (
        <Sheet alone title={`Què ${c.mine ? "fas" : "fa"} a ${plays.g.name}`} onClose={savePlays}>
          <div className="gs-form">
            {plays.g.plays && <InstrumentPicker value={plays.list} onChange={(list) => setPlays({ ...plays, list })} />}
            <CrewField value={plays.crew} onChange={(crew) => setPlays({ ...plays, crew })} />
          </div>
        </Sheet>
      )}
      {plays && !plays.g.runsCrew && <InstrumentsSheet title={`Què ${c.mine ? "toques" : "toca"} a ${plays.g.name}`} value={plays.list} onChange={(list) => setPlays({ ...plays, list })} onClose={savePlays} />}
      {sheet === "edit" && c.full && <ProfileEditor card={c} onSaved={onChanged} onClose={() => setSheet("")} />}
      {sheet === "share" && c.share && <ProfileShareModal card={c} onClose={() => setSheet("")} />}
    </section>
  );
}
