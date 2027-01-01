import { db } from "./db";
import type { Profile } from "./current-user";
import type { NavApp } from "./nav-app";
import { profileFor, type PersonProfileData } from "./person-profile";
import { splitInstruments } from "./tags";
import { normalize } from "./text";
import type { BackupPerson } from "./types";
import { paths } from "./paths";

// La fitxa d'una persona, la mateixa des de tot arreu. Només porta el que pot veure qui
// la mira: el que no li toca no surt del servidor (vegeu profileFor).

export type CardGroup = {
  id: string; name: string; logo: string; color1: string; color2: string;
  instruments: string[]; crew: string[];
  done: number; rehearsals: number; upcoming: number;
  hidden: boolean;      // amagat als altres
  plays: boolean;       // hi és com a músic: se li pot canviar què hi toca
  runsCrew: boolean;    // hi és de crew i qui mira porta el grup: li pot canviar què hi fa
  open: string | null;  // on s'obre, si qui mira hi té accés
};
export type ShareCard = Pick<PersonCardData, "does" | "done" | "rehearsals" | "since"> & { groups: Pick<CardGroup, "id" | "name" | "logo" | "color1" | "color2" | "done">[] };
export type PersonCardData = {
  token: string; name: string; username: string; linked: boolean; photo: string;
  bio: string; ig: string; phone: string; email: string;
  does: { name: string; crew: boolean }[]; // el que fa més, al davant
  done: number; rehearsals: number; since: string | null;
  groups: CardGroup[];
  mine: boolean; edits: boolean; editsGroups: boolean;
  share: ShareCard | null; // el que surt a la imatge per compartir: mai més del que veu algú de fora
  full: PersonProfileData | null; // per editar: només la persona mateixa i qui porta l'agència
  navApp?: NavApp; accountUsername?: string;
  managerRole?: string; // si portes una agència, el càrrec amb què hi surts
};

type Viewer = Pick<Profile, "clerkUserId" | "role" | "workspaceId"> & Partial<Pick<Profile, "viewAllGroups" | "assignedBandIds" | "navApp" | "username">>;

function groupsOf(d: Pick<PersonProfileData, "bands" | "crewRoles" | "counts">, hidden: boolean): CardGroup[] {
  const by = new Map<string, CardGroup>();
  const at = (id: string, x: { logo: string; color1: string; color2: string }, name: string) => {
    if (!by.has(id)) by.set(id, {
      id, name, logo: x.logo, color1: x.color1, color2: x.color2, instruments: [], crew: [],
      done: d.counts[id]?.done || 0, rehearsals: d.counts[id]?.rehearsals || 0, upcoming: d.counts[id]?.upcoming || 0, hidden, plays: false, runsCrew: false, open: null,
    });
    return by.get(id)!;
  };
  d.bands.forEach((b) => { const g = at(b.id, b, b.name); g.plays = true; g.instruments = b.instruments; });
  d.crewRoles.forEach((c) => { const g = at(c.bandId, c, c.bandName); g.crew = splitInstruments(c.role); if (!g.crew.length) g.crew = ["Crew"]; });
  return [...by.values()];
}

// Què fa: cada cosa pesa pels bolos del grup on la fa, i més com més endavant la hi té.
function whatDoes(groups: CardGroup[], also: string[], crew: string[], spare?: BackupPerson) {
  const does = new Map<string, { name: string; crew: boolean; n: number }>();
  const add = (name: string, crew: boolean, n: number) => {
    const key = (crew ? "c" : "i") + normalize(name), was = does.get(key);
    if (was) was.n += n; else does.set(key, { name, crew, n });
  };
  groups.forEach((g) => {
    g.instruments.forEach((x, i) => add(x, false, (g.done + 1) / (i + 1)));
    g.crew.forEach((x, i) => add(x, true, (g.done + 1) / (i + 1 + g.instruments.length)));
  });
  (spare?.instruments || []).forEach((x) => add(x, false, 0.5));
  splitInstruments(spare?.role || "").forEach((x) => add(x, true, 0.5));
  also.forEach((x) => add(x, false, 0));
  crew.forEach((x) => add(x, true, 0));
  return [...does.values()].sort((a, b) => b.n - a.n).map(({ name, crew }) => ({ name, crew }));
}
const rehearsed = (counts: PersonProfileData["counts"]) => Object.values(counts).reduce((n, c) => n + c.rehearsals, 0);

function shareOf(d: PersonProfileData): ShareCard {
  const out = { ...d, ...d.share }, groups = groupsOf(out, false).sort((a, b) => b.done - a.done);
  return {
    does: whatDoes(groups, out.instruments, out.crew), done: out.totalConcerts, rehearsals: rehearsed(out.counts), since: out.since,
    groups: groups.map(({ id, name, logo, color1, color2, done }) => ({ id, name, logo, color1, color2, done })),
  };
}

/** «fromBand»: el grup des d'on s'obre. Qui crida ja ha comprovat que qui mira hi té accés. */
export async function personCard(token: string, me: Viewer | null, fromBand?: string): Promise<PersonCardData | null> {
  const seen = await profileFor(token, me);
  if (!seen) return null;
  const { data: d, isOwner, isManager } = seen, all = isOwner || isManager;
  const groups = [...groupsOf(d, false), ...(all && d.hiddenGroups ? groupsOf(d.hiddenGroups, true) : [])];
  const pool = db();

  if (me && groups.length) {
    const { rows } = await pool.query(
      "select b.id, b.workspace_id, (m.clerk_user_id is not null) as inside from bands b left join band_members m on m.band_id = b.id and m.clerk_user_id = $2 where b.id = any($1)",
      [groups.map((g) => g.id), me.clerkUserId]);
    groups.forEach((g) => {
      const b = rows.find((r) => r.id === g.id);
      const runs = me.role === "manager" && !!me.workspaceId && me.workspaceId === b?.workspace_id && (me.viewAllGroups !== false || !!me.assignedBandIds?.includes(g.id));
      g.runsCrew = runs && g.crew.length > 0;
      g.open = runs || b?.inside ? paths.home() : null;
    });
  }

  // Un suplent del grup des d'on s'obre: el contacte i què toca, com a la llista d'Equip.
  let spare: BackupPerson | undefined;
  if (fromBand && !groups.some((g) => g.id === fromBand)) {
    const band = (await pool.query("select backups from bands where id=$1", [fromBand])).rows[0];
    spare = ((band?.backups || []) as BackupPerson[]).find((b) => normalize(b.name) === normalize(d.name));
  }

  return {
    token: d.token, name: d.name, username: d.username, linked: !!d.clerkUserId, photo: d.photoFileId || "",
    bio: d.bio, ig: d.igHandle, phone: d.phone || spare?.phone || "", email: d.email || spare?.email || "",
    does: whatDoes(groups, d.instruments, d.crew, spare),
    done: d.totalConcerts, rehearsals: rehearsed(d.counts), since: d.since,
    groups: groups.sort((a, b) => Number(b.id === fromBand) - Number(a.id === fromBand) || b.done - a.done),
    mine: isOwner, edits: isOwner || (isManager && !d.clerkUserId), editsGroups: all,
    share: all ? shareOf(d) : null,
    // Ni bolos, ni cançons, ni dies ocupats: la fitxa no els fa servir.
    full: all ? { ...d, phone: d.phone || spare?.phone || "", email: d.email || spare?.email || "", instruments: [...d.instruments, ...(spare?.instruments || []).filter((x) => !d.instruments.some((i) => normalize(i) === normalize(x)))], concerts: [], songs: [], availability: {}, busyDays: {} } : null,
    ...(isOwner && me ? { navApp: me.navApp, accountUsername: me.username } : {}),
  };
}
