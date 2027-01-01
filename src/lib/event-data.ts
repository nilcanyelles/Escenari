import { cache } from "react";
import { ensureShareLinkForConcert } from "@/app/(app)/concerts/share-actions";
import { getArtistBandsFull, getArtistConcertsFull } from "./artist-data";
import { requireConcertAccess } from "./band-access";
import { requireAccount, requireArtist, requireManager } from "./current-user";
import { getBands, getConcertById } from "./data";
import { db } from "./db";
import { eventTitle, type EventData } from "./event-screen";
import { getClaims, moneyReady } from "./event-money";
import { getTransactions } from "./finance";
import { today } from "./format";
import { normalize } from "./text";
import { getFormations } from "./formation-data";
import { formationsFor } from "./formations";
import { getBackupRequests, getLinkedMembers } from "./group-data";
import { getRiderApprovals, getRiders, getSetlists } from "./material-data";
import { bandFor, concertFor } from "./money-for";
import { calledPeople } from "./callup";
import { computePayouts, expensePayer, myPayout } from "./payouts";
import { ALL_PERMS, permsIn } from "./perms";
import { getTeamPhotosAndIg } from "./person-profile";
import { getShareLinks } from "./share-data";
import { carStarts, getBandTrips } from "./trips-data";
import { tripsOf } from "./cars";
import { getUnavailabilityTitlesOnDate } from "./unavailability";
import { eventArea } from "./my-groups-data";
import type { GroupArea } from "./my-groups";

// Tot el que ensenya la pantalla d'un esdeveniment, per a qui la mira. La
// mateixa per a qui porta el grup i per a qui hi toca (eventArea): el que canvia
// són els permisos, i el que cadascú no pot veure no surt d'aquí. Torna null si
// l'esdeveniment no hi és, o si no és dels que veu.
export const getEventData = cache(async (id: string, area: GroupArea): Promise<EventData | null> => {
  const member = area === "artist", profile = await (member ? requireArtist() : requireManager());
  const link = (await db().query(
    "select m.member_name from band_members m join concerts c on c.band_id = m.band_id where c.id=$1 and m.clerk_user_id=$2",
    [id, profile.clerkUserId]
  )).rows[0];
  const me: string = link?.member_name || "";

  // El músic, només els esdeveniments que ja veu a la seva llista.
  const seen = member ? (await getArtistConcertsFull(profile.clerkUserId, { id }))[0] : await getConcertById(profile.workspaceId!, id);
  if (!seen) return null;
  const workspaceId: string = member ? (await db().query("select workspace_id from bands where id=$1", [seen.bandId])).rows[0]?.workspace_id : profile.workspaceId;
  const full = (await (member ? getArtistBandsFull(profile.clerkUserId) : getBands(workspaceId))).find((b) => b.id === seen.bandId) || null;
  const perms = member ? permsIn(full, me) : { ...ALL_PERMS };
  // Un admin del grup hi veu el mateix que el gestor.
  const whole = member && perms.admin ? await getConcertById(workspaceId, id) || seen : seen;
  // El contacte principal, només a qui el pot veure a Contactes o al formulari.
  const mine = concertFor(whole, perms, me), concert = perms.contacts || perms.events ? mine : { ...mine, contact: { email: "", name: "", phone: "", company: "" } }, band = full && bandFor(full, perms);
  const bolo = (concert.kind || "bolo") === "bolo", regidor = perms.events && !perms.admin && bolo;
  if (regidor) await ensureShareLinkForConcert(id, workspaceId);

  const [formations, linked, team, riders, approvals, setlists, requests, links, raw, expenses] = await Promise.all([
    band ? getFormations(band.id).then((all) => formationsFor(all, id)) : [],
    band ? getLinkedMembers(band.id) : [],
    band ? getTeamPhotosAndIg(workspaceId, [band.id]) : { photosByName: {} as Record<string, string> },
    band && concert.riderIds?.length ? getRiders(band.id) : [],
    bolo ? getRiderApprovals(workspaceId, id) : [],
    band && (perms.setlists || concert.setlistId) ? getSetlists(band.id) : [],
    perms.admin ? getBackupRequests(workspaceId, { concertId: id }) : [],
    regidor ? getShareLinks(workspaceId, id) : [],
    bolo ? db().query("select amount, agency_pct, agency_assumes_expenses, payouts from concerts where id=$1", [id]).then((r) => r.rows[0]) : null,
    bolo ? getTransactions(workspaceId, id) : [],
  ]);

  // Els viatges, amb les mateixes regles de sempre (qui no edita, només els seus i publicats).
  const all = band ? await getBandTrips(band.id, { ...(await requireConcertAccess(id)), memberName: me }) : null;
  const starts = all && band ? await carStarts(band.id, all.trips, me) : [];

  const unavail: Record<string, string> = {};
  if (perms.admin && linked.length) {
    const titles = await getUnavailabilityTitlesOnDate(linked.map((m) => m.clerkUserId), concert.date);
    linked.forEach((m) => { if (titles[m.clerkUserId]) unavail[m.memberName] = titles[m.clerkUserId]; });
  }

  // El repartiment es calcula aquí, amb els números de veritat; després, a cadascú el que li toca.
  const formation = formations.find((f) => f.id === concert.formationId);
  const money = raw ? computePayouts(
    {
      attendance: concert.attendance, substitutes: concert.substitutes, convocatoriaExcluded: concert.convocatoriaExcluded,
      amount: Number(raw.amount) || 0, payouts: raw.payouts || {},
      agencyPct: raw.agency_pct == null ? undefined : Number(raw.agency_pct), agencyAssumesExpenses: raw.agency_assumes_expenses !== false,
    },
    full, expenses.filter((t) => t.kind === "despesa"), formation ? { formation, assignments: concert.formationAssignments || {} } : null
  ) : null;

  // La seva part, només si hi va: un repartiment desat pot dur encara qui ja ha dit que no.
  const goes = !!me && calledPeople(full, concert, formation?.slots, concert.formationAssignments).some((p) => normalize(p.name) === normalize(me));
  const ready = bolo ? await moneyReady() : null;

  const setlist = setlists.find((s) => s.id === concert.setlistId), regidorLink = links.find((l) => l.isDefault && !l.revoked) || links[0];
  return {
    concert, band, navApp: profile.navApp, today: today(), me, who: profile.clerkUserId,
    can: { form: perms.events, admin: perms.admin, events: perms.events, finances: perms.finances, setlists: perms.setlists, riders: perms.riders, members: perms.members, contacts: perms.contacts },
    formations, photos: team.photosByName, linked: linked.map((m) => m.memberName), unavail, requests,
    riders: riders.filter((r) => concert.riderIds?.includes(r.id)).map((r) => ({ id: r.id, name: r.name, token: r.publicToken })),
    riderAnswer: approvals[0]?.status || "",
    setlist: setlist ? { id: setlist.id, name: setlist.name, cover: setlist.coverUrl || undefined, songs: setlist.songs.map((s) => s.title.trim()).filter(Boolean), token: setlist.publicToken } : null,
    setlists: perms.setlists ? setlists.map((s) => ({ id: s.id, name: s.name })) : [],
    shareLink: regidorLink ? { id: regidorLink.id, code: regidorLink.accessCode || "" } : null,
    trips: all && tripsOf(all, id), starts,
    money: perms.finances ? money : null, mine: money && goes ? myPayout(money.payouts, me) : null, cents: !!ready?.cents,
    expenses: perms.finances ? expenses.filter((t) => t.kind === "despesa").reverse().map((t) => ({
      id: t.id, title: t.category, notes: t.notes, amount: t.amount, payer: expensePayer(t, raw?.agency_assumes_expenses !== false), third: t.payerThirdParty || "",
      removable: perms.admin || (!!t.createdBy && t.createdBy === profile.clerkUserId),
    })) : [],
    claims: ready?.claims ? await getClaims(id, profile.clerkUserId, perms.finances) : null,
  };
});

/** El que mira qui ha entrat, amb la seva versió. */
export const getOwnEvent = async (id: string) => getEventData(id, await eventArea(await requireAccount(), id));
/** El nom que porta la finestra del navegador: el de l'esdeveniment, si el pot veure. */
export const eventWindow = async (id: string) => { const d = await getOwnEvent(id); return d ? eventTitle(d.concert).title : "Esdeveniment"; };
