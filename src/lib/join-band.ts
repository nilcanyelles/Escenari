import { db } from "./db";
import type { Profile } from "./current-user";
import { crewOf, linkPersonProfile } from "./person-profile";
import { placeOf, type Place } from "./logo";
import { instrumentsFor, splitInstruments } from "./tags";
import { normalize } from "./text";
import type { Person } from "./types";

// Entrar a un grup des d'un enllaç: el d'una persona (/invitacio/…) o el de tothom (/uneix-te/…).
// Qui l'obre ja hi és: només es pregunta quan no està clar qui és. Obrir la pàgina no canvia res;
// l'hi posa la pantalla, amb la sessió iniciada (WhatsApp la carrega només per ensenyar-ne la previsualització).

const key = (name: string) => normalize(name).trim().replace(/\s+/g, " ");
export const sameName = (a: string, b: string) => !!key(a) && key(a) === key(b);
const sameEmail = (a: string | undefined, b: string | undefined) => !!a?.trim() && a.trim().toLowerCase() === b?.trim().toLowerCase();

export type JoinLink = { token: string } | { code: string };
export type JoinGroup = { id: string; name: string; logo: string; color1: string; color2: string };
/** Algú del grup: què hi fa i si ja té compte (i, per tant, ningú més no el pot triar). */
export type JoinPerson = { name: string; does: string[]; crew: boolean; taken: boolean };
export type JoinState =
  | { at: "gone" }                                            // l'enllaç no val, o ja no val
  | { at: "used"; group: JoinGroup }
  | { at: "in"; group: JoinGroup }                            // ja n'és: s'obre i prou
  | { at: "enter"; group: JoinGroup; person: JoinPerson | null } // se sap qui és
  | { at: "sure"; group: JoinGroup; person: JoinPerson }      // l'enllaç és d'algú que es diu d'una altra manera
  | { at: "who"; group: JoinGroup; people: JoinPerson[] };
/** Qui diu que és: un nom del grup o, amb null, «No hi surto». Sense, encara no s'ha preguntat. */
export type JoinPick = string | null | undefined;
export type JoinResult =
  | { ok: true; group: JoinGroup; me: JoinPerson | null }     // sense «me», ja n'era
  | { ok: false; ask: JoinState }                             // cal preguntar-ho
  | { ok: false; error: string };

type Row = JoinGroup & { workspace_id: string; members: Person[] | null; crew: Person[] | null };
type Invite = { id: string; name: string; email: string; status: string; as_crew: boolean; role_label: string };

const BAND = "b.id, b.name, b.logo, b.color1, b.color2, b.workspace_id, b.members, b.crew";
const groupOf = (r: Row): JoinGroup => ({ id: r.id, name: r.name, logo: r.logo || "", color1: r.color1 || "", color2: r.color2 || "" });
const doesOf = (p: Person, crew: boolean) => (crew ? splitInstruments(p.role) : instrumentsFor(p));

/** Tothom que hi ha al grup, una vegada cadascú encara que hi toqui i sigui de la crew. */
function rosterOf(band: Pick<Row, "members" | "crew">, linked: string[]): JoinPerson[] {
  const out: JoinPerson[] = [];
  for (const [list, crew] of [[band.members, false], [band.crew, true]] as const) for (const p of list || []) {
    const was = out.find((x) => sameName(x.name, p.name));
    if (was) was.does.push(...doesOf(p, crew).filter((d) => !was.does.includes(d)));
    else if (key(p.name)) out.push({ name: p.name, does: doesOf(p, crew), crew, taken: linked.some((n) => sameName(n, p.name)) });
  }
  return out;
}

async function linkAt(link: JoinLink): Promise<{ band: Row; inv: Invite | null } | null> {
  if ("code" in link) {
    const code = link.code.trim().toUpperCase();
    const r = code && (await db().query(`select ${BAND} from bands b where upper(b.join_code)=$1 and b.join_code_active`, [code])).rows[0];
    return r ? { band: r, inv: null } : null;
  }
  const r = link.token && (await db().query(
    `select ${BAND}, i.id as inv_id, i.name as inv_name, i.email as inv_email, i.status, i.as_crew, i.role_label from invitations i join bands b on b.id=i.band_id where i.token=$1`, [link.token])).rows[0];
  return r ? { band: r, inv: { id: r.inv_id, name: r.inv_name || "", email: r.inv_email || "", status: r.status, as_crew: !!r.as_crew, role_label: r.role_label || "" } } : null;
}

/** De quin grup és un enllaç i de qui: el que se'n pot dir abans d'entrar. */
export async function joinGroupAt(link: JoinLink): Promise<{ place: Place; name: string; does: string[]; crew: boolean; open: boolean } | null> {
  const at = await linkAt(link);
  if (!at) return null;
  const who = at.inv && rosterOf(at.band, []).find((p) => sameName(p.name, at.inv!.name));
  return { place: placeOf(groupOf(at.band)), name: at.inv?.name || "", does: who?.does || splitInstruments(at.inv?.role_label || ""), crew: who?.crew ?? !!at.inv?.as_crew, open: !at.inv || at.inv.status === "pendent" };
}

/** L'enllaç ja no serveix per entrar-hi: no val o ja s'ha fet servir. Per dir-ho abans de fer l'alta a qui encara no té perfil. */
export async function deadLink(link: JoinLink): Promise<JoinState | null> {
  const at = await linkAt(link);
  return !at ? { at: "gone" } : at.inv && at.inv.status !== "pendent" ? { at: "used", group: groupOf(at.band) } : null;
}

async function look(link: JoinLink, me: Profile): Promise<{ state: JoinState; band?: Row; inv?: Invite | null }> {
  const at = await linkAt(link);
  if (!at) return { state: { at: "gone" } };
  const { band, inv } = at, group = groupOf(band);
  const linked: { clerk_user_id: string; member_name: string }[] = (await db().query("select clerk_user_id, member_name from band_members where band_id=$1", [band.id])).rows;
  const is = (state: JoinState) => ({ state, band, inv });
  if (linked.some((l) => l.clerk_user_id === me.clerkUserId)) return is({ at: "in", group });
  // Qui el porta des de l'agència ja el veu: l'enllaç no n'hi fa cap altra persona.
  const manages = me.role === "manager" && me.workspaceId === band.workspace_id && (me.viewAllGroups || me.assignedBandIds.includes(band.id));
  const people = rosterOf(band, linked.map((l) => l.member_name));
  if (!inv) {
    if (manages) return is({ at: "in", group });
    const free = people.filter((p) => !p.taken), mine = free.filter((p) => sameName(p.name, me.name));
    return is(mine.length === 1 ? { at: "enter", group, person: mine[0] } : { at: "who", group, people: [...free, ...people.filter((p) => p.taken)] });
  }
  const person = people.find((p) => sameName(p.name, inv.name)) || (inv.name ? { name: inv.name, does: splitInstruments(inv.role_label), crew: inv.as_crew, taken: false } : null);
  const email = [...(band.members || []), ...(band.crew || [])].find((p) => person && sameName(p.name, person.name))?.email;
  const mine = !person || sameName(person.name, me.name) || sameEmail(inv.email, me.email) || sameEmail(email, me.email);
  if (manages && !(mine && person)) return is({ at: "in", group });
  if (inv.status !== "pendent" || person?.taken) return is({ at: "used", group });
  return is(mine ? { at: "enter", group, person } : { at: "sure", group, person: person! });
}

/** Què passa quan aquest compte obre l'enllaç. No canvia res. */
export const joinState = async (link: JoinLink, me: Profile): Promise<JoinState> => (await look(link, me)).state;

const TAKEN = "Aquest perfil ja és d'un altre compte. Si ets tu, demana-ho a qui porta el grup.";
const USED = "Aquesta invitació ja s'ha fet servir.";

/** Hi entra. Torna a mirar-ho tot: entre que s'ha obert la pàgina i s'ha tocat el botó, hi pot haver entrat algú altre. */
export async function joinByLink(link: JoinLink, me: Profile, pick?: JoinPick, roles: string[] = []): Promise<JoinResult> {
  const { state, band, inv } = await look(link, me);
  if (state.at === "gone") return { ok: false, error: "Aquest enllaç ja no val." };
  if (state.at === "used") return { ok: false, error: USED };
  if (state.at === "in") return { ok: true, group: state.group, me: null };
  if (state.at === "sure" && !(pick && sameName(pick, state.person.name))) return { ok: false, ask: state };
  if (state.at === "who") {
    const who = pick ? state.people.find((p) => sameName(p.name, pick)) : undefined;
    if (pick === undefined || (pick && !who)) return { ok: false, ask: state };
    if (who?.taken) return { ok: false, error: TAKEN };
  }
  const name = state.at === "who" ? pick || "" : state.person?.name || "";
  const done = await joinBand(band!.id, me, { name, inv, roles });
  return done.ok ? { ok: true, group: state.group, me: done.me } : done;
}

/** El compte queda vinculat a algú del grup («name») o, si no hi és, s'hi afegeix amb el que toca. Tot alhora, i amb
 * el grup bloquejat: si dues persones trien el mateix perfil, la segona rep un avís. Qui ja n'és es queda igual. */
export async function joinBand(bandId: string, me: Profile, opts: { name?: string; inv?: Pick<Invite, "id" | "as_crew" | "role_label"> | null; roles?: string[] } = {}): Promise<{ ok: true; me: JoinPerson | null } | { ok: false; error: string }> {
  const crewRoles = me.instruments.length ? [] : opts.roles?.length ? opts.roles : await crewOf(me.clerkUserId);
  const client = await db().connect();
  let out: JoinPerson, workspace = "";
  try {
    await client.query("begin");
    const stop = async <T,>(answer: T): Promise<T> => { await client.query("rollback"); return answer; };
    const band: Row | undefined = (await client.query("select id, workspace_id, members, crew from bands where id=$1 for update", [bandId])).rows[0];
    if (!band) return await stop({ ok: false as const, error: "Aquest grup ja no hi és." });
    workspace = band.workspace_id;
    const linked: { clerk_user_id: string; member_name: string }[] = (await client.query("select clerk_user_id, member_name from band_members where band_id=$1", [bandId])).rows;
    if (linked.some((l) => l.clerk_user_id === me.clerkUserId)) return await stop({ ok: true as const, me: null });
    if (opts.inv && !(await client.query("update invitations set status='acceptada' where id=$1 and status='pendent'", [opts.inv.id])).rowCount) return await stop({ ok: false as const, error: USED });

    const people = rosterOf(band, linked.map((l) => l.member_name)), who = opts.name ? people.find((p) => sameName(p.name, opts.name!)) : undefined;
    if (who?.taken) return await stop({ ok: false as const, error: TAKEN });
    if (who) {
      out = who;
      // Si el grup li deia d'una altra manera, el compte passa a dir-se'n: si no, a dalt sortiria un nom i al grup un altre.
      if (!sameName(who.name, me.name)) await client.query("update profiles set name=$1 where clerk_user_id=$2", [who.name, me.clerkUserId]);
    } else {
      // Ningú no es pot dir igual que un altre del grup: el nom és el que diu de qui és cada cosa.
      const base = me.name.trim() || "Sense nom";
      let name = base;
      for (let n = 2; people.some((p) => sameName(p.name, name)); n++) name = `${base} ${n}`;
      const reach = { email: me.email, phone: me.phone, whatsapp: me.whatsapp };
      const crew = opts.inv ? opts.inv.as_crew : crewRoles.length > 0, roles = splitInstruments(opts.inv?.role_label || "");
      const does = crew ? (roles.length ? roles : crewRoles) : me.instruments;
      if (crew) await client.query("update bands set crew=$1 where id=$2", [JSON.stringify([...(band.crew || []), { name, role: does.join(", ") || "Crew", ...reach }]), bandId]);
      else await client.query("update bands set members=$1 where id=$2", [JSON.stringify([...(band.members || []), { name, role: does.join(", "), ...reach, instruments: does }]), bandId]);
      out = { name, does, crew, taken: true };
    }
    await client.query("insert into band_members (band_id, clerk_user_id, member_name) values ($1, $2, $3)", [bandId, me.clerkUserId, out.name]);
    // El seu enllaç personal, si hi ha entrat pel de tothom, ja està fet servir.
    await client.query("update invitations set status='acceptada' where band_id=$1 and status='pendent' and lower(trim(name))=lower(trim($2))", [bandId, out.name]);
    await client.query("commit");
  } catch (err) {
    await client.query("rollback").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  // La seva fitxa en aquella agència, amb la foto i la bio que ja tenia.
  await linkPersonProfile(workspace, out.name, me.clerkUserId);
  return { ok: true, me: { ...out, taken: true } };
}
