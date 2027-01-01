"use client";

import Icon from "@/components/Icon";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { Band, Concert } from "@/lib/types";
import type { LinkedMember, BackupRequest } from "@/lib/group-data";
import type { Rider, Setlist } from "@/lib/material-types";
import type { Song } from "@/lib/songs";
import { generateJoinCodeAction } from "@/app/(app)/grups/actions";
import { memberPerms, groupTabs, DEFAULT_PERMS, ALL_PERMS, type GroupTab } from "@/lib/perms";
import type { MemberPerms, Vehicle, SocialStats, Formation, Contact } from "@/lib/types";
import type { ContactInteraction } from "@/lib/contacts-data";
import ContactesView from "@/components/ContactesView";
import { normalizeRouteSheet, type RouteSheet } from "@/lib/route-sheet";
import GroupEvents from "@/components/GroupEvents";
import type { LiveTrips } from "@/lib/now-playing";
import { GroupBar, GroupCards, GroupHero, type SectionCard, GROUP_TABS, type HomeTab } from "@/components/GroupHome";
import { songDurationSecs, formatTotalDuration, isFileRider } from "@/lib/material-types";
import GroupDrive from "@/components/GroupDrive";
import type { DriveData } from "@/lib/drive";
import type { LeaveAsk } from "@/components/SaveInBar";
import GroupDetails from "@/components/GroupDetails";
import GroupDefaults, { DEFAULTS_HELP } from "@/components/GroupDefaults";
import { GroupExits, GroupMoney, LeaveDialog, SETTINGS, SettingsList } from "@/components/GroupSettings";
import GroupPerms, { PERMS_HELP } from "@/components/GroupPerms";
import GroupTeam from "@/components/GroupTeam";
import GroupVehicles from "@/components/GroupVehicles";
import { vehicleName } from "@/lib/vehicles";
import { RidersPanel, SetlistsPanel } from "@/components/MaterialPanels";
import SetlistEditor from "@/components/SetlistEditor";
import { setConcertMaterialAction } from "@/app/(app)/grup/material-actions";
import SongsPanel from "@/components/SongsPanel";
import { slides } from "@/components/shell/slides";
import { screenIn } from "@/lib/motion";
import { useIsomorphicLayoutEffect } from "@/lib/layout-effect";
import type { MainTab } from "@/lib/my-groups";
import { markStage } from "@/lib/stage-return";
import { normalize } from "@/lib/text";
import { mostDone, timesAttended } from "@/lib/callup";
import { addDays, today } from "@/lib/format";

function SetlistIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle>
    </svg>
  );
}
function PencilIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"></path></svg>
  );
}
// Botó de la setlist d'un bolo (pàgina de convocatòria): amb setlist assignada
// obre'n el PDF/públic (el mateix camí que "Obre / PDF" a la fitxa del
// concert); sense cap assignada, un avís explica que en falta una en
// comptes de no fer res — igual de desplegable que el menú de compartir.
export function SetlistButton({ c, band, setlists, songs, canEdit, iconBtnClass }: {
  c: Concert; band: Band; setlists: Setlist[]; songs: Song[]; canEdit: boolean; iconBtnClass: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [showSwitch, setShowSwitch] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const setlist = setlists.find((s) => s.id === c.setlistId);

  useEffect(() => {
    if (!open) return;
    function onDocClick(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) { setOpen(false); setShowSwitch(false); }
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open]);

  // Assigna sense sortir d'aquí (mai redirigint a la fitxa del concert) —
  // mateixa acció que ja fa servir la fitxa del concert per triar setlist.
  async function assign(id: string) {
    setAssigning(true);
    await setConcertMaterialAction(c.id, "setlist", id);
    setAssigning(false);
    setOpen(false);
    setShowSwitch(false);
    router.refresh();
  }

  return (
    <div className="dia-share-wrap setlist-menu-wrap" ref={wrapRef}>
      <button
        type="button" className={iconBtnClass}
        title={setlist ? `Setlist: ${setlist.name}` : "Sense setlist assignada"}
        onClick={() => { setOpen((v) => !v); setShowSwitch(false); }}
      >
        <SetlistIcon />
      </button>
      {open && (
        <div className="dia-share-menu" style={{ minWidth: 220, padding: 10 }}>
          {setlist ? (
            <>
              <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "3px 6px 7px" }}>
                <span style={{ fontSize: 11, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--text-ghost)", fontWeight: 700 }}>Setlist</span>
                {canEdit && setlists.filter((s) => s.id !== setlist.id).length > 0 && (
                  <button type="button" className="pv-stat-edit" title="Tria una altra setlist" onClick={() => setShowSwitch((v) => !v)}><PencilIcon /></button>
                )}
              </div>
              <button type="button" className="dia-share-menu-item" onClick={() => { setOpen(false); router.push(markStage(`/escenari-mode/${setlist.id}?concert=${c.id}`)); }}><Icon name="play" /> {setlist.name}</button>
              {showSwitch && setlists.filter((s) => s.id !== setlist.id).map((s) => (
                <button key={s.id} type="button" className="dia-share-menu-item" disabled={assigning} onClick={() => assign(s.id)}>{s.name}</button>
              ))}
              {canEdit && (
                <button type="button" className="dia-share-menu-item" onClick={() => { setEditorOpen(true); setOpen(false); }}>+ Crea una setlist nova</button>
              )}
            </>
          ) : (
            <>
              <div style={{ fontSize: 12, color: "var(--text-dim)", padding: "3px 6px 7px" }}>
                Sense setlist assignada{setlists.length > 0 ? ", tria-la:" : "."}
              </div>
              {setlists.map((s) => (
                <button key={s.id} type="button" className="dia-share-menu-item" disabled={assigning} onClick={() => assign(s.id)}>
                  {assigning ? "…" : s.name}
                </button>
              ))}
              {canEdit && (
                <button type="button" className="dia-share-menu-item" onClick={() => { setEditorOpen(true); setOpen(false); }}>+ Crea una setlist nova</button>
              )}
              {!canEdit && setlists.length === 0 && (
                <div style={{ fontSize: 12, color: "var(--text-faint)", padding: "0 6px" }}>Encara no hi ha cap setlist al grup.</div>
              )}
            </>
          )}
        </div>
      )}
      {editorOpen && (
        <SetlistEditor
          band={band} setlist={null} librarySongs={songs}
          onClose={() => { setEditorOpen(false); router.refresh(); setOpen(true); }}
        />
      )}
    </div>
  );
}
// El resum de cada secció per a les fitxes de l'Inici. A Contactes surten
// primer els de fora del grup: la gent del grup ja és a Equip.
function sectionCards({ band, can, songs, setlists, riders, vehicles, contacts }: {
  band: Band; can: MemberPerms; songs: Song[]; setlists: Setlist[]; riders: Rider[]; vehicles: Vehicle[]; contacts: Contact[];
}) {
  const n = (x: number, one: string, many: string) => `${x} ${x === 1 ? one : many}`;
  const some = (...list: [number, string, string][]) => list.filter(([x]) => x > 0).map((a) => n(...a)); // els zeros no compten
  const people = [...new Map([...band.members, ...band.crew].map((p) => [normalize(p.name), p])).values()];
  const team = new Set(people.map((p) => normalize(p.name)));
  const all: Partial<Record<HomeTab, Omit<SectionCard, "tab">>> = {
    cancons: {
      short: (can.songs && songs.length ? [setlists.length ? String(songs.length) : n(songs.length, "cançó", "cançons")] : [])
        .concat(setlists.length ? [n(setlists.length, "setlist", "setlists")] : []).join(" · ") || "Cap encara",
      pills: some([can.songs ? songs.length : 0, "cançó", "cançons"], [setlists.length, "setlist", "setlists"]),
      rows: setlists.length
        ? setlists.slice(0, 2).map((l) => {
          const secs = l.songs.reduce((a, x) => a + songDurationSecs(x.duration), 0);
          return { t: l.name, s: n(l.songs.filter((x) => x.title.trim()).length, "cançó", "cançons") + (secs ? " · " + formatTotalDuration(secs) : "") };
        })
        : songs.slice(0, can.songs ? 2 : 0).map((x) => ({ t: x.title, s: x.artist })),
      empty: can.songs ? "Encara no hi ha cap cançó." : "Encara no hi ha cap setlist.",
    },
    documents: {
      short: riders.length ? n(riders.length, "rider", "riders") : "Cap encara",
      pills: some([riders.length, "rider", "riders"]),
      rows: riders.slice(0, 2).map((r) => ({ t: r.name, s: isFileRider(r.content) ? "PDF" : "Rider" })),
      empty: "Encara no hi ha cap rider.",
    },
    cotxes: {
      short: vehicles.length ? n(vehicles.length, "vehicle", "vehicles") : "Cap encara",
      pills: some([vehicles.length, "vehicle", "vehicles"]),
      rows: vehicles.slice(0, 2).map((v) => ({ t: vehicleName(v), s: v.plate })),
      empty: "Encara no hi ha cap vehicle.",
    },
    contactes: {
      short: contacts.length ? n(contacts.length, "persona", "persones") : "Cap encara",
      pills: some([contacts.length, "contacte", "contactes"]),
      rows: [...contacts].sort((a, b) => +team.has(normalize(a.name)) - +team.has(normalize(b.name))).slice(0, 2).map((c) => ({ t: c.name, s: c.company || c.role })),
      empty: "Encara no hi ha cap contacte.",
    },
  };
  // Riders, cotxes i contactes, amb una fitxa cadascun, són dins de «Documents»; a l'Inici hi van en una de sola.
  const sections = groupTabs(can), pick = (tabs: HomeTab[]) => tabs.flatMap((tab) => (all[tab] ? [{ tab, ...all[tab]! }] : []));
  const resources = pick([...(sections.includes("documents") ? ["documents", "cotxes"] as const : []), ...(sections.includes("contactes") ? ["contactes"] as const : [])]);
  all.recursos = { // les carpetes, les veu tothom del grup
    short: ["Carpetes", ...resources.map((r) => GROUP_TABS[r.tab].label.toLowerCase())].join(", ").replace(/, ([^,]*)$/, " i $1"),
    pills: resources.flatMap((r) => r.pills),
    rows: resources.flatMap((r) => r.rows.slice(0, 1)),
    empty: "Les carpetes del grup: fotos, logos, premsa…",
  };
  return { home: pick([...sections.filter((t) => t !== "documents" && t !== "contactes" && t !== "permisos"), "recursos"]), resources };
}

const NO_DRIVE: DriveData = { files: [], folders: [], usage: null };

export default function GroupHomeView({ band, allBands, concerts, linkedMembers, backupRequests, riders, setlists, songs, formations = [], contacts = [], contactInteractions = [], hiddenBandsByName = {}, photosByName = {}, igByName = {}, viewer = "manager", caps, editsContacts = viewer === "manager", myName = "", member = "", myFullName = "", socialPrev = {}, agencyOwner = false, liveTrips = {}, navApp, drive = NO_DRIVE, day }: {
  band: Band;
  allBands: Band[];
  concerts: Concert[];
  linkedMembers: LinkedMember[];
  backupRequests: BackupRequest[];
  riders: Rider[];
  setlists: Setlist[];
  songs: Song[];
  formations?: Formation[];
  // Contactes de l'agència — vegeu el permís "Contactes".
  contacts?: Contact[];
  contactInteractions?: ContactInteraction[];
  // Grups que cada persona ha amagat del seu propi perfil (per nom
  // normalitzat) — per filtrar els grups que es mostren a Contactes.
  hiddenBandsByName?: Record<string, string[]>;
  photosByName?: Record<string, string>;
  igByName?: Record<string, string>; // l'Instagram de cadascú, del seu perfil
  viewer?: "manager" | "artist";
  caps?: MemberPerms;
  editsContacts?: boolean; // la llista de contactes és de tota l'agència: només la toca el gestor
  myName?: string;
  member?: string; // el seu nom al grup, només si en forma part
  myFullName?: string; // el nom del compte de qui mira
  // Xifres de xarxes del mes passat (per als "+123 aquest mes" d'Inici).
  socialPrev?: Partial<SocialStats>;
  // Admin de l'agència: pot eliminar el grup sencer.
  agencyOwner?: boolean;
  // Els esdeveniments d'aquests dies, amb els seus viatges, per a «Ara».
  liveTrips?: Record<string, LiveTrips>;
  navApp?: string;
  drive?: DriveData; // «Documents»: les carpetes, els fitxers i l'espai ocupat
  day: string; // avui
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isMgr = viewer === "manager";
  const base = isMgr ? "" : "/artista"; // rutes de l'àrea d'artista
  const [leaveOpen, setLeaveOpen] = useState(false);
  const leaving: LeaveAsk = useRef(null); // «Dades del grup» i «Valors per defecte», amb canvis sense desar
  const can: MemberPerms = isMgr ? { ...ALL_PERMS } : (caps || { ...DEFAULT_PERMS });
  // Què fa més cadascú, segons les convocatòries de l'últim any i les que vindran.
  const byMost = useMemo(() => mostDone(band, concerts.filter((c) => c.date >= addDays(today(), -365)), formations), [band, concerts, formations]);
  const attended = useMemo(() => timesAttended(concerts, day), [concerts, day]);
  // Pestanya Contactes: només els relatius a aquest grup concret, no tot el
  // llistat de l'agència — músics i crew del grup, més qui s'hagi afegit al
  // full de ruta d'algun dels seus concerts.
  const bandContacts = useMemo(() => {
    const names = new Set<string>();
    (band.members || []).forEach((p) => names.add(normalize(p.name)));
    (band.crew || []).forEach((p) => names.add(normalize(p.name)));
    concerts.forEach((c) => {
      const rs = normalizeRouteSheet(c.routeSheet as RouteSheet | null, c);
      rs.contacts.forEach((ct) => { if (ct.name.trim()) names.add(normalize(ct.name)); });
    });
    return contacts.filter((ct) => names.has(normalize(ct.name)));
  }, [band, concerts, contacts]);
  // Un membre amb el permís "Admin" veu i pot editar exactament el mateix
  // que el gestor dins d'aquest grup (equip, aparença, codi d'unió,
  // suplents...) — mai fora d'ell (routing/"base" es queda lligat a
  // viewer, mai a isAdminLike). Les accions del servidor que desbloqueja
  // ja accepten un membre "admin" del grup, no només el gestor (vegeu
  // requireBandAccess(bandId, "admin") a grup/actions.ts i grups/actions.ts).
  const isAdminLike = isMgr || can.admin;
  // Un gestor pot ser a l'equip sense tenir-hi el compte vinculat (s'hi posa sol, de mànager).
  const teamName = myName || myFullName;
  const inTeam = !!teamName && [...band.members, ...band.crew].some((p) => normalize(p.name) === normalize(teamName));
  // La secció oberta viu a l'adreça (?tab=cancons): així el botó d'enrere del
  // mòbil torna a l'Inici i s'hi arriba des de l'editor d'una cançó. Una secció
  // que qui mira no pot veure es queda a l'Inici.
  const tabs = groupTabs(can);
  const at = searchParams.get("tab"), asked = at === "perill" ? "config" : at; // «perill»: l'adreça d'abans per sortir-ne o eliminar-lo
  const inConfig = asked === "config" || (SETTINGS as readonly (string | null)[]).includes(asked); // l'engranatge
  const tab: HomeTab = inConfig ? (isAdminLike ? asked as HomeTab : "inici")
    : tabs.find((t) => t === asked) || (asked === "cotxes" && tabs.includes("documents") ? asked : asked === "recursos" ? asked : "inici");
  // On es torna des d'una pantalla de dins d'una altra.
  const parent: HomeTab | undefined = tab === "config" ? "inici" : inConfig && tab !== "inici" ? "config" : tab === "documents" || tab === "cotxes" || tab === "contactes" ? "recursos" : undefined;
  function openTab(t: HomeTab) {
    if (t === tab) return;
    const url = window.location.pathname + (t === "inici" ? "" : "?tab=" + t);
    // «from»: d'on s'ha obert, per tornar enrere amb l'historial i no apilar-hi pantalles repetides.
    if (window.history.state?.from === t) return void window.history.back();
    if (tab === "inici" || tab === "recursos" || tab === "config") window.history.pushState({ from: tab }, "", url);
    else window.history.replaceState(null, "", url);
    window.scrollTo(0, 0);
  }
  // Entrar a una pantalla de dins i tornar-ne: un moviment curt de costat (lib/motion.ts).
  const screen = useRef<HTMLDivElement>(null), last = useRef({ tab, parent });
  useIsomorphicLayoutEffect(() => {
    const was = last.current;
    last.current = { tab, parent };
    if (was.tab !== tab && screen.current && (parent === was.tab || was.parent === tab)) screenIn(screen.current, was.parent === tab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);
  const [joinCopied, setJoinCopied] = useState(false);
  const [codeBusy, setCodeBusy] = useState(false);
  // El codi acabat de generar es mostra a l'instant amb el que retorna
  // l'action, sense esperar un router.refresh() — així mai depèn d'un
  // recarregat de la pàgina i et quedes exactament on eres.
  const [localJoinCode, setLocalJoinCode] = useState<string | null>(null);
  const effectiveJoinCode = localJoinCode ?? band.joinCode;
  const effectiveJoinActive = localJoinCode ? true : band.joinCodeActive;
  // Genera el codi d'unió (i el regenera: el codi anterior deixa de valer).
  async function handleGenerateCode() {
    setCodeBusy(true);
    const code = await generateJoinCodeAction(band.id);
    if (code) setLocalJoinCode(code);
    setCodeBusy(false);
  }
  const linkedNameSet = new Set(linkedMembers.map((m) => normalize(m.memberName)));

  const openRequests = backupRequests.filter((r) => r.status === "oberta");
  // Enllaç d'invitació (en comptes de fer escriure el codi a mà): si qui el
  // clica ja té compte, li mostra la pàgina com si hagués introduït el codi;
  // si no, li surt una pantalla per crear el perfil abans d'entrar-hi.
  const joinLink = () => (typeof window !== "undefined" ? window.location.origin : "") + `/u/${effectiveJoinCode}`;
  const joinMsg = () => `Uneix-te a ${band.name} a Escenari com a membre: ${joinLink()}`;

  async function copyJoin() {
    await navigator.clipboard.writeText(joinMsg());
    setJoinCopied(true);
    window.setTimeout(() => setJoinCopied(false), 1600);
  }

  // La pestanya del costat, posada un instant sense que es vegi, perquè en lliscar-hi ja
  // surti sencera (shell/slides.ts). Les dades ja hi són: no se'n demana cap més.
  const [peek, setPeek] = useState<HomeTab | null>(null), peeked = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const t = window.setTimeout(() => { if (!peek) setPeek((slides.now?.wants() ?? null) as HomeTab | null); }, 1200);
    return () => window.clearTimeout(t);
  }, [tab, peek]);
  useEffect(() => {
    if (!peek) return;
    const r = requestAnimationFrame(() => { if (peeked.current) slides.now?.peek(peek as MainTab, peeked.current); setPeek(null); });
    return () => cancelAnimationFrame(r);
  }, [peek]);

  const cards = tab === "inici" || tab === "recursos" || peek === "recursos" ? sectionCards({ band, can, songs, setlists, riders, vehicles: band.vehicles || [], contacts: bandContacts }) : null;

  // Les pestanyes que també es preparen per endavant (vegeu «peek», a sota).
  const part = (t: HomeTab): ReactNode => t === "recursos" ? (
        <GroupDrive bandId={band.id} drive={drive} tiles={cards!.resources} onOpen={openTab} />
  ) : t === "cancons" ? (
        <div className="gs gs-cols">
          {can.songs && <SongsPanel band={band} songs={songs} canEdit />}
          {can.setlists && <SetlistsPanel band={band} setlists={setlists} canEdit songs={songs} />}
        </div>
  ) : t === "equip" ? (
        <GroupTeam
          band={band} photosByName={photosByName} igByName={igByName} linkedMembers={linkedMembers} formations={formations} openRequests={openRequests} concerts={concerts} mostDone={byMost}
          can={can} isAdminLike={isAdminLike} findSubs={isMgr ? "/suplents" : undefined} onLeave={isAdminLike ? undefined : () => setLeaveOpen(true)}
          join={{
            code: (effectiveJoinActive && effectiveJoinCode) || "", copied: joinCopied, busy: codeBusy, copy: copyJoin, generate: handleGenerateCode,
            whatsapp: () => window.open(`https://wa.me/?text=${encodeURIComponent(joinMsg())}`, "_blank"),
          }}
        />
  ) : null;

  return (
    <>
    <div ref={screen} className="glow" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div className="glow-blooms" aria-hidden="true"></div>

      {tab === "inici" ? (
        <>
          <GroupHero band={band} onEdit={isAdminLike ? () => openTab("config") : undefined} />
          <GroupCards
            first={<GroupEvents concerts={concerts} trips={liveTrips} me={myName} member={member} band={band} formations={formations} navApp={navApp} today={day} base={base} sheet={band.defaultRouteSheet} />}
            band={band} photosByName={photosByName} backups={band.backups?.length || 0} mostDone={byMost} attended={attended} onOpen={openTab} cards={cards!.home}
            pending={isAdminLike ? openRequests.reduce((n, r) => n + r.applications.filter((a) => a.status === "pendent").length, 0) : 0}
            socialPrev={socialPrev} socialsHref={isMgr ? "/grup/xarxes" : undefined} editsSocials={isAdminLike}
          />
        </>
      ) : <GroupBar name={band.name} tab={tab} back={parent} info={tab === "valors" ? DEFAULTS_HELP : tab === "permisos" ? PERMS_HELP : undefined} onBack={parent && (() => { const go = () => openTab(parent); if (leaving.current) leaving.current(go); else go(); })} />}

      {tab === "documents" && (
        <div className="gs"><RidersPanel band={band} riders={riders} canEdit /></div>
      )}

      {tab === "cotxes" && (
        <div className="gs"><GroupVehicles band={band} canEdit={isAdminLike} me={teamName} /></div>
      )}

      {tab === "config" && (
        <SettingsList band={band} onOpen={openTab}>
          {(inTeam || (isMgr && agencyOwner)) && <GroupExits band={band} inTeam={inTeam} manages={isMgr} canDelete={isMgr && agencyOwner} photosByName={photosByName} onInvite={() => openTab("equip")} />}
        </SettingsList>
      )}
      {tab === "dades" && <GroupDetails band={band} about={isMgr} leaving={leaving} />}
      {tab === "valors" && <GroupDefaults band={band} isManager={isMgr} leaving={leaving} />}
      {tab === "diners" && <GroupMoney band={band} isManager={isMgr} />}
      {tab === "permisos" && (
        <GroupPerms band={band} photosByName={photosByName} linkedNames={linkedNameSet} isManager={isMgr} myName={myName} />
      )}

      {tab === "contactes" && (
        <ContactesView canEdit={editsContacts} contacts={bandContacts} allBands={allBands} photosByName={photosByName} bandId={band.id} interactions={contactInteractions} hiddenBandsByName={hiddenBandsByName} embedded />
      )}

      {part(tab)}

      {leaveOpen && <LeaveDialog band={band} manages={false} onClose={() => setLeaveOpen(false)} />}

    </div>
    {peek && (
      <div ref={peeked} className="glow peek" style={{ display: "flex", flexDirection: "column", gap: 20 }} aria-hidden="true" inert>
        <GroupBar name={band.name} tab={peek} />
        {part(peek)}
      </div>
    )}
    </>
  );
}
