import { getArtistBandsFull, getArtistConcertsFull } from "./artist-data";
import { db } from "./db";
import { getFormations } from "./formation-data";
import type { Profile } from "./current-user";
import type { GroupArea } from "./my-groups";
import { permsIn } from "./perms";

/** Què es pot fer amb els esdeveniments d'un grup: amb quines pantalles s'hi entra,
 * si se'n poden crear i canviar, i si se n'és admin (els bolos i importar-ne). */
export type EventRights = { area: GroupArea; events: boolean; admin: boolean };
export const MANAGES: EventRights = { area: "manager", events: true, admin: true };

// El seu nom a cada grup del qual forma part, com a músic o crew.
export async function myNamesIn(profile: Profile): Promise<Record<string, string>> {
  const { rows } = await db().query("select band_id, member_name from band_members where clerk_user_id=$1", [profile.clerkUserId]);
  return Object.fromEntries(rows.map((r) => [r.band_id, r.member_name]));
}

// Els esdeveniments dels grups on es toca o s'és crew, amb el que cadascú hi pot veure
// i fer. «only»: només els d'aquests grups.
export async function memberEvents(profile: Profile, opts: { monthsBack?: number; only?: string[] } = {}) {
  const mine = (id: string) => !opts.only || opts.only.includes(id);
  const [allBands, allConcerts, names] = await Promise.all([
    getArtistBandsFull(profile.clerkUserId),
    getArtistConcertsFull(profile.clerkUserId, opts.monthsBack ? { monthsBack: opts.monthsBack } : undefined),
    myNamesIn(profile),
  ]);
  const bands = allBands.filter((b) => mine(b.id)), rights: Record<string, EventRights> = {}, myNames: Record<string, string> = {};
  let seeAll = false; // en algun hi veu també els esdeveniments on no està convocat
  for (const b of bands) {
    myNames[b.id] = names[b.id] || "";
    const can = permsIn(b, myNames[b.id]);
    rights[b.id] = { area: "artist", events: can.events, admin: can.admin };
    seeAll ||= can.seeAllEvents;
  }
  // Per al total de l'assistència quan un esdeveniment té una formació.
  const formations = (await Promise.all(bands.map((b) => getFormations(b.id)))).flat();
  return { bands, concerts: allConcerts.filter((c) => mine(c.bandId)), rights, myNames, formations, seeAll };
}
