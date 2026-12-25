"use client";

import Icon from "@/components/Icon";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter, useSearchParams } from "next/navigation";
import type { Band, Concert } from "@/lib/types";
import { formatDate } from "@/lib/format";
import { personPhotoDataUri, personPhotoDataUriColored, instrumentsFor, instrumentIconFor } from "@/lib/tags";
import type { LinkedMember, BackupRequest } from "@/lib/group-data";
import type { Rider, Setlist, BandEditor } from "@/lib/material-types";
import type { Song, BandFile } from "@/lib/songs";
import { saveBandBackupsAction, saveBandVehiclesAction, setBackupRequestStatusAction, respondBackupApplicationAction, addBandPersonAction, removeBandPersonAction, moveMemberToBackupsAction, invitePersonAction, setMemberPermAction, type BackupPerson } from "@/app/(app)/grup/actions";
import { openBandPublicPageAction } from "@/app/g/actions";
import { generateJoinCodeAction } from "@/app/(app)/grups/actions";
import { leaveBandAction } from "@/app/(artist)/actions";
import ConfirmDialog from "@/components/ConfirmDialog";
import { memberPerms, PERM_LABELS, DEFAULT_PERMS, ALL_PERMS } from "@/lib/perms";
import VerifiedTick from "@/components/VerifiedTick";
import type { MemberPerms, Vehicle, SocialStats, Formation, Contact } from "@/lib/types";
import type { ContactInteraction } from "@/lib/contacts-data";
import ContactesView from "@/components/ContactesView";
import { normalizeRouteSheet, type RouteSheet } from "@/lib/route-sheet";
import { GroupBar, GroupCards, GroupHero, GROUP_TABS, type GroupTab, type SectionCard } from "@/components/GroupHome";
import { songDurationSecs, formatTotalDuration, isFileRider } from "@/lib/material-types";
import GroupAppearanceModal from "@/components/GroupAppearanceModal";
import GroupTeam from "@/components/GroupTeam";
import { RidersPanel, SetlistsPanel } from "@/components/MaterialPanels";
import SetlistEditor from "@/components/SetlistEditor";
import { setConcertMaterialAction } from "@/app/(app)/grup/material-actions";
import SongsPanel from "@/components/SongsPanel";
import InstrumentPicker from "@/components/InstrumentPicker";
import { normalize } from "@/lib/text";
import { bandColor } from "@/lib/tags";
import type { Person } from "@/lib/types";
import { openPersonProfileAction } from "@/app/p/profile-actions";
import DeleteButton from "@/components/DeleteButton";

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
              <button type="button" className="dia-share-menu-item" onClick={() => { setOpen(false); router.push(`/escenari-mode/${setlist.id}?concert=${c.id}`); }}><Icon name="play" /> {setlist.name}</button>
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
      {editorOpen && createPortal(
        // Amunt del tot amb un portal, perquè cap targeta de fora no el retalli.
        <SetlistEditor
          band={band} setlist={null} librarySongs={songs}
          onClose={() => { setEditorOpen(false); router.refresh(); setOpen(true); }}
        />,
        document.body
      )}
    </div>
  );
}
// Pestanya Permisos (gestor): taula amb tothom del grup a les files i cada
// permís de l'app a les columnes — cada casella és un interruptor que dona
// o treu aquell permís a l'instant.
function PermsMatrix({ band, photosByName, linkedNames, isManager, myName }: {
  band: Band;
  photosByName: Record<string, string>;
  linkedNames: Set<string>; // noms normalitzats amb compte vinculat
  isManager: boolean;
  myName: string;
}) {
  const router = useRouter();
  const people = useMemo(() => {
    const seen = new Set<string>();
    const out: { p: Person; kind: "member" | "crew" }[] = [];
    band.members.forEach((p) => { const k = normalize(p.name); if (!seen.has(k)) { seen.add(k); out.push({ p, kind: "member" }); } });
    band.crew.forEach((p) => { const k = normalize(p.name); if (!seen.has(k)) { seen.add(k); out.push({ p, kind: "crew" }); } });
    return out;
  }, [band]);
  const [perms, setPerms] = useState<Record<string, MemberPerms>>(() => Object.fromEntries(people.map(({ p }) => [p.name, memberPerms(p)])));
  const [busy, setBusy] = useState<string | null>(null);
  const c1 = band.color1 || bandColor(band.id).color;
  const c2 = band.color2 || bandColor(band.id + "x").color;

  // Un membre amb el permís "Permisos" (no gestor) pot canviar els dels
  // altres, mai els seus — si no, es donaria tots els permisos a si mateix.
  function canEdit(name: string): boolean {
    return isManager || normalize(name) !== normalize(myName);
  }
  async function toggle(name: string, key: keyof MemberPerms) {
    if (!canEdit(name)) return;
    const v = !perms[name]?.[key];
    setPerms((prev) => ({ ...prev, [name]: { ...(prev[name] || memberPerms(null)), [key]: v } }));
    setBusy(name + key);
    await setMemberPermAction(band.id, name, key, v);
    setBusy(null);
    router.refresh();
  }

  return (
    <div className="panel">
      <div className="panel-title" style={{ marginBottom: 4 }}>Permisos</div>
      <div className="t-dim" style={{ fontSize: 12.5, marginBottom: 14 }}>
        Què pot fer cada persona del grup dins l&apos;app. Toca un interruptor per donar o treure el permís — s&apos;aplica a l&apos;instant.
        <strong> Admin</strong> ho inclou tot; <strong>Permisos</strong> deixa veure aquesta pestanya i canviar els permisos dels altres;
        <strong> Treure gent</strong> mostra el botó &ldquo;Edita membres&rdquo; a l&apos;equip.
      </div>
      {people.length === 0 ? (
        <div className="t-dim" style={{ fontSize: 13 }}>Aquest grup encara no té ningú a l&apos;equip.</div>
      ) : (
        <div className="perm-table-wrap">
          <table className="perm-table">
            <thead>
              <tr>
                <th>Persona</th>
                {PERM_LABELS.map((l) => <th key={l.key}>{l.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {people.map(({ p, kind }) => {
                const photoId = photosByName[normalize(p.name)];
                const sub = kind === "member" ? (instrumentsFor(p).join(", ") || "Músic") : (p.role || "Crew");
                const rowIsAdmin = !!perms[p.name]?.admin;
                return (
                  <tr key={p.name}>
                    <td>
                      <div className="perm-person">
                        <img src={photoId ? `/api/file/${photoId}` : personPhotoDataUriColored(p.name, c1, c2)} alt="" />
                        <div style={{ minWidth: 0 }}>
                          <div className="member-name">
                            {p.name}
                            {rowIsAdmin && (
                              <svg className="perm-admin-star" width="12" height="12" viewBox="0 0 24 24" fill="currentColor" stroke="none" aria-label="Admin">
                                <title>Admin</title>
                                <polygon points="12 2 15.09 8.63 22 9.24 16.5 13.97 18.18 21 12 17.27 5.82 21 7.5 13.97 2 9.24 8.91 8.63 12 2" />
                              </svg>
                            )}
                            {linkedNames.has(normalize(p.name)) && <VerifiedTick size={12} />}
                          </div>
                          <div className="t-dim" style={{ fontSize: 11 }}>{sub}</div>
                        </div>
                      </div>
                    </td>
                    {PERM_LABELS.map((l) => {
                      // "Admin" ho inclou tot: la resta d'interruptors es veuen
                      // encesos però no es poden tocar mentre sigui admin.
                      const isAdmin = !!perms[p.name]?.admin;
                      const implied = isAdmin && l.key !== "admin";
                      const on = implied || !!perms[p.name]?.[l.key];
                      const locked = implied || !canEdit(p.name);
                      return (
                        <td key={l.key}>
                          <button
                            type="button" role="switch" aria-checked={on}
                            className={"perm-switch" + (on ? " on" : "") + (implied ? " implied" : "")}
                            disabled={locked || busy === p.name + l.key}
                            title={implied ? "Inclòs a Admin" : !canEdit(p.name) ? "No pots canviar els teus propis permisos" : `${l.label}: ${on ? "sí (toca per treure)" : "no (toca per donar)"}`}
                            onClick={() => toggle(p.name, l.key)}
                          >
                            <span className="perm-switch-knob"></span>
                            <span className="perm-switch-text">{on ? "Sí" : "No"}</span>
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// El resum de cada secció per a les fitxes de l'Inici. A Contactes surten
// primer els de fora del grup: la gent del grup ja és a Equip.
function sectionCards({ band, tabs, songs, setlists, riders, vehicles, contacts }: {
  band: Band; tabs: GroupTab[]; songs: Song[]; setlists: Setlist[]; riders: Rider[]; vehicles: Vehicle[]; contacts: Contact[];
}): SectionCard[] {
  const n = (x: number, one: string, many: string) => `${x} ${x === 1 ? one : many}`;
  const some = (...list: [number, string, string][]) => list.filter(([x]) => x > 0).map((a) => n(...a)); // els zeros no compten
  const people = [...new Map([...band.members, ...band.crew].map((p) => [normalize(p.name), p])).values()];
  const team = new Set(people.map((p) => normalize(p.name)));
  const allowed = (k: keyof MemberPerms) => n(people.filter((p) => memberPerms(p)[k]).length, "persona", "persones");
  const admins = people.filter((p) => memberPerms(p).admin).length;
  const all: Partial<Record<GroupTab, Omit<SectionCard, "tab">>> = {
    cancons: {
      short: songs.length || setlists.length ? `${songs.length} · ${n(setlists.length, "setlist", "setlists")}` : "Cap encara",
      pills: some([songs.length, "cançó", "cançons"], [setlists.length, "setlist", "setlists"]),
      rows: setlists.length
        ? setlists.slice(0, 2).map((l) => {
          const secs = l.songs.reduce((a, x) => a + songDurationSecs(x.duration), 0);
          return { t: l.name, s: n(l.songs.filter((x) => x.title.trim()).length, "cançó", "cançons") + (secs ? " · " + formatTotalDuration(secs) : "") };
        })
        : songs.slice(0, 2).map((x) => ({ t: x.title, s: x.artist })),
      empty: "Encara no hi ha cap cançó.",
    },
    documents: {
      short: "Riders i vehicles",
      pills: some([riders.length, "rider", "riders"], [vehicles.length, "vehicle", "vehicles"]),
      rows: [
        ...riders.slice(0, vehicles.length ? 1 : 2).map((r) => ({ t: r.name, s: isFileRider(r.content) ? "PDF" : "Rider" })),
        ...vehicles.slice(0, riders.length ? 1 : 2).map((v) => ({ t: [v.type, v.brand].filter(Boolean).join(" · ") || "Vehicle", s: v.plate })),
      ],
      empty: "Encara no hi ha cap rider ni cap vehicle.",
    },
    contactes: {
      short: contacts.length ? n(contacts.length, "persona", "persones") : "Cap encara",
      pills: some([contacts.length, "contacte", "contactes"]),
      rows: [...contacts].sort((a, b) => +team.has(normalize(a.name)) - +team.has(normalize(b.name))).slice(0, 2).map((c) => ({ t: c.name, s: c.company || c.role })),
      empty: "Encara no hi ha cap contacte.",
    },
    permisos: {
      short: admins ? n(admins, "admin", "admins") : "Cap admin",
      pills: some([admins, "admin", "admins"]),
      rows: [{ t: "Editar esdeveniments", s: allowed("events") }, { t: "Afegir gent", s: allowed("members") }],
    },
  };
  return tabs.flatMap((tab) => (all[tab] ? [{ tab, ...all[tab]! }] : []));
}

export default function GroupHomeView({ band, allBands, concerts, linkedMembers, backupRequests, concertCountByPerson, riders, setlists, editors, songs, files, formations = [], contacts = [], contactInteractions = [], hiddenBandsByName = {}, photosByName = {}, igByName = {}, viewer = "manager", caps, myName = "", socialPrev = {}, agencyOwner = false }: {
  band: Band;
  allBands: Band[];
  concerts: Concert[];
  linkedMembers: LinkedMember[];
  backupRequests: BackupRequest[];
  concertCountByPerson: Record<string, number>;
  riders: Rider[];
  setlists: Setlist[];
  editors: BandEditor[];
  songs: Song[];
  files: BandFile[];
  formations?: Formation[];
  // Contactes de l'agència — vegeu el permís "Contactes".
  contacts?: Contact[];
  contactInteractions?: ContactInteraction[];
  // Grups que cada persona ha amagat del seu propi perfil (per nom
  // normalitzat) — per filtrar els grups que es mostren a Contactes.
  hiddenBandsByName?: Record<string, string[]>;
  photosByName?: Record<string, string>;
  igByName?: Record<string, string>;
  viewer?: "manager" | "artist";
  caps?: MemberPerms;
  myName?: string;
  // Xifres de xarxes del mes passat (per als "+123 aquest mes" d'Inici).
  socialPrev?: Partial<SocialStats>;
  // Admin de l'agència: pot eliminar el grup sencer des d'"Edita el grup".
  agencyOwner?: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isMgr = viewer === "manager";
  const base = isMgr ? "" : "/artista"; // rutes de l'àrea d'artista
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaveBusy, setLeaveBusy] = useState(false);
  const can: MemberPerms = isMgr ? { ...ALL_PERMS } : (caps || { ...DEFAULT_PERMS });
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
  // La secció oberta viu a l'adreça (?tab=cancons): així el botó d'enrere del
  // mòbil torna a l'Inici i s'hi arriba des de l'editor d'una cançó. Una secció
  // que qui mira no pot veure es queda a l'Inici.
  const tabs = (Object.keys(GROUP_TABS) as GroupTab[]).filter((t) => (t !== "contactes" || can.contacts) && (t !== "permisos" || isMgr || can.perms));
  const tab: GroupTab = tabs.find((t) => t === searchParams.get("tab")) || "inici";
  const fromHome = useRef(false); // s'hi ha entrat des de l'Inici: tancar-la és tirar enrere
  function openTab(t: GroupTab) {
    if (t === tab) return;
    if (t === "inici" && fromHome.current) { fromHome.current = false; window.history.back(); return; }
    const url = window.location.pathname + (t === "inici" ? "" : "?tab=" + t);
    if (tab === "inici") { fromHome.current = true; window.history.pushState(null, "", url); }
    else window.history.replaceState(null, "", url);
    window.scrollTo(0, 0);
  }
  // Pàgina pública del grup (es crea l'enllaç el primer cop que s'obre).
  const [shareBusy, setShareBusy] = useState(false);
  async function sharePublicPage() {
    setShareBusy(true);
    const { token } = await openBandPublicPageAction(band.id);
    router.push(`/g/${token}`);
  }
  const [editOpen, setEditOpen] = useState(false);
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
  const [vehicles, setVehicles] = useState<Vehicle[]>(() => (band.vehicles || []).map((v) => ({ type: v.type || "", brand: v.brand || "", color: v.color || "", owner: v.owner || "", plate: v.plate || "" })));
  const [vehicleDraft, setVehicleDraft] = useState<Vehicle | null>(null);
  const [editingVehicleIndex, setEditingVehicleIndex] = useState<number | null>(null);
  const [savingVehicles, setSavingVehicles] = useState(false);
  async function persistVehicles(next: Vehicle[]) {
    setSavingVehicles(true);
    setVehicles(next);
    await saveBandVehiclesAction(band.id, next);
    router.refresh();
    setSavingVehicles(false);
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
  // «Convida» copia el missatge amb l'enllaç; si el grup encara no té codi,
  // porta on es genera.
  const joinPanel = useRef<HTMLElement>(null), toJoin = useRef(false);
  function invite() {
    if (effectiveJoinActive && effectiveJoinCode) return void copyJoin();
    toJoin.current = true;
    openTab("equip");
  }
  useEffect(() => {
    if (tab !== "equip" || !toJoin.current) return;
    toJoin.current = false;
    joinPanel.current?.scrollIntoView({ block: "center" });
  }, [tab]);

  const head = { band, onShare: sharePublicPage, sharing: shareBusy, onEdit: isAdminLike ? () => setEditOpen(true) : undefined };
  const cards = tab === "inici" ? sectionCards({ band, tabs, songs, setlists, riders, vehicles, contacts: bandContacts }) : [];

  return (
    <div className="glow" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div className="glow-blooms" aria-hidden="true"></div>

      {tab === "inici" ? (
        <>
          <GroupHero {...head} />
          <GroupCards
            band={band} photosByName={photosByName} backups={band.backups?.length || 0} onOpen={openTab} cards={cards}
            pending={isAdminLike ? openRequests.reduce((n, r) => n + r.applications.filter((a) => a.status === "pendent").length, 0) : 0}
            invite={isAdminLike ? { copied: joinCopied, run: invite } : undefined}
            socialPrev={socialPrev} socialsHref={isMgr ? "/grup/xarxes" : undefined}
          />
        </>
      ) : <GroupBar {...head} tabs={tabs} tab={tab} onOpen={openTab} />}

      {tab === "cancons" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <SongsPanel band={band} songs={songs} canEdit={can.songs} />
          <SetlistsPanel band={band} setlists={setlists} linkedMembers={linkedMembers} editors={editors} canEdit={can.setlists} isManager={isAdminLike} songs={songs} concerts={concerts} />
        </div>
      )}

      {tab === "documents" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <RidersPanel band={band} riders={riders} linkedMembers={linkedMembers} editors={editors} canEdit={can.riders} isManager={isAdminLike} />

          {/* Vehicles del grup: es trien a "Matrícules autoritzades" del full
              de ruta en comptes d'escriure-les a mà cada cop. */}
          <div className="panel">
            <div className="panel-header-row" style={{ marginBottom: 14 }}>
              <div className="panel-title">Vehicles del grup{savingVehicles ? " · desant…" : ""}</div>
              {can.members && !vehicleDraft && (
                <button type="button" className="btn-outline" onClick={() => { setVehicleDraft({ type: "", brand: "", color: "", owner: "", plate: "" }); setEditingVehicleIndex(null); }}>+ Afegeix vehicle</button>
              )}
            </div>
            {vehicles.length === 0 && !vehicleDraft ? (
              <div className="t-dim" style={{ fontSize: 13 }}>
                Sense vehicles registrats. Un cop n&apos;hi hagi, els podràs triar directament a &quot;Matrícules autoritzades&quot; del full de ruta de cada bolo.
              </div>
            ) : (
              <div className="backup-list">
                {vehicles.map((v, i) => (
                  <div key={i} className="backup-row">
                    <div className="backup-row-main">
                      <div className="member-name">{[v.type, v.brand, v.color].filter(Boolean).join(" · ") || "—"}</div>
                      <div className="t-dim" style={{ fontSize: 12 }}>{[v.owner, v.plate].filter(Boolean).join(" · ")}</div>
                    </div>
                    {can.members && <div style={{ display: "flex", gap: 4 }}>
                      <button
                        type="button" className="row-rs-btn" title="Edita el vehicle"
                        onClick={() => { setVehicleDraft(v); setEditingVehicleIndex(i); }}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M12 20h9"></path><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"></path>
                        </svg>
                      </button>
                      <button
                        type="button" className="row-delete-btn" title="Treu el vehicle"
                        onClick={() => persistVehicles(vehicles.filter((_, j) => j !== i))}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                          <line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line>
                        </svg>
                      </button>
                    </div>}
                  </div>
                ))}
              </div>
            )}
            {vehicleDraft && (
              <div className="backup-add-form">
                <input className="field-input form-field compact-field" placeholder="Tipus de vehicle (p.ex. Furgoneta)" value={vehicleDraft.type}
                  onChange={(e) => setVehicleDraft({ ...vehicleDraft, type: e.target.value })} />
                <input className="field-input form-field compact-field" placeholder="Marca/model" value={vehicleDraft.brand}
                  onChange={(e) => setVehicleDraft({ ...vehicleDraft, brand: e.target.value })} />
                <input className="field-input form-field compact-field" placeholder="Color" value={vehicleDraft.color}
                  onChange={(e) => setVehicleDraft({ ...vehicleDraft, color: e.target.value })} />
                <input className="field-input form-field compact-field" placeholder="De qui és" value={vehicleDraft.owner}
                  onChange={(e) => setVehicleDraft({ ...vehicleDraft, owner: e.target.value })} />
                <input className="field-input form-field compact-field" placeholder="Matrícula" value={vehicleDraft.plate}
                  onChange={(e) => setVehicleDraft({ ...vehicleDraft, plate: e.target.value })} />
                <div style={{ display: "flex", gap: 8 }}>
                  <button type="button" className="btn-outline" onClick={() => { setVehicleDraft(null); setEditingVehicleIndex(null); }}>Cancel·la</button>
                  <button
                    type="button" className="btn-save"
                    disabled={!vehicleDraft.type.trim() && !vehicleDraft.brand.trim() && !vehicleDraft.color.trim() && !vehicleDraft.owner.trim() && !vehicleDraft.plate.trim()}
                    onClick={async () => {
                      const next = editingVehicleIndex !== null
                        ? vehicles.map((v, j) => (j === editingVehicleIndex ? vehicleDraft : v))
                        : vehicles.concat([vehicleDraft]);
                      await persistVehicles(next);
                      setVehicleDraft(null);
                      setEditingVehicleIndex(null);
                    }}
                  >Desa</button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "permisos" && (isMgr || can.perms) && (
        <PermsMatrix band={band} photosByName={photosByName} linkedNames={linkedNameSet} isManager={isAdminLike} myName={myName} />
      )}

      {tab === "contactes" && can.contacts && (
        <ContactesView contacts={bandContacts} allBands={allBands} concertCountByPerson={concertCountByPerson} interactions={contactInteractions} hiddenBandsByName={hiddenBandsByName} embedded />
      )}

      {tab === "equip" && (
        <GroupTeam
          band={band} photosByName={photosByName} linkedMembers={linkedMembers} formations={formations} openRequests={openRequests} concerts={concerts}
          can={can} isAdminLike={isAdminLike} onLeave={isMgr ? undefined : () => setLeaveOpen(true)}
          join={{
            code: (effectiveJoinActive && effectiveJoinCode) || "", copied: joinCopied, busy: codeBusy, copy: copyJoin, generate: handleGenerateCode, ref: joinPanel,
            whatsapp: () => window.open(`https://wa.me/?text=${encodeURIComponent(joinMsg())}`, "_blank"),
          }}
        />
      )}

      {leaveOpen && (
        <ConfirmDialog
          title="Abandonar el grup?"
          message={<>Deixaràs de ser membre de <strong>{band.name}</strong>. Només hi tornaràs a entrar si et conviden de nou.</>}
          confirmLabel="Abandona" busy={leaveBusy}
          onCancel={() => setLeaveOpen(false)}
          onConfirm={async () => {
            setLeaveBusy(true);
            await leaveBandAction(band.id);
            setLeaveBusy(false);
            setLeaveOpen(false);
            router.push("/els-meus-grups");
          }}
        />
      )}

      {editOpen && (
        <GroupAppearanceModal key={band.id} band={band} canDelete={isMgr && agencyOwner} onClose={() => setEditOpen(false)} />
      )}

    </div>
  );
}
