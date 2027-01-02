import { db } from "./db";
import type { Profile } from "./current-user";
import { AS_ADMIN, getAgencyInvitation } from "./agency";
import { sameName } from "./join-band";
import { linkPersonProfile } from "./person-profile";
import { of } from "./text";

// Entrar a una agència des del seu enllaç (/invitacio-agencia/…), com als grups: qui l'obre ja hi és, i
// només es pregunta si l'enllaç és d'algú altre. Un músic hi entra amb el mateix compte i conserva els seus
// grups, les cançons i les suplències. Obrir la pàgina no canvia res.

/** Qui obre l'enllaç: pot tenir compte i encara no tenir perfil. */
export type Visitor = { userId: string; email: string; name: string; profile: Profile | null };
type ClerkUser = { firstName?: string | null; lastName?: string | null; primaryEmailAddress?: { emailAddress: string } | null; emailAddresses?: { emailAddress: string }[] } | null;
export const visitorOf = (userId: string, user: ClerkUser, profile: Profile | null): Visitor => ({
  userId, profile, email: user?.primaryEmailAddress?.emailAddress || user?.emailAddresses?.[0]?.emailAddress || "", name: [user?.firstName, user?.lastName].filter(Boolean).join(" "),
});
export type JoinAgency = { id: string; name: string; logo: string };
export type AgencyState =
  | { at: "gone" }
  | { at: "used"; agency: JoinAgency }
  | { at: "in"; agency: JoinAgency }
  | { at: "other"; agency: JoinAgency; own: string }          // ja és d'una altra agència
  | { at: "enter"; agency: JoinAgency; role: string }
  | { at: "sure"; agency: JoinAgency; name: string; role: string }
  | { at: "name"; agency: JoinAgency; role: string };         // ni la invitació ni el compte no diuen com es diu
export type AgencyResult = { ok: true; agency: JoinAgency; me: { name: string; role: string } | null } | { ok: false; ask: AgencyState } | { ok: false; error: string };

export async function agencyState(token: string, me: Visitor | null): Promise<AgencyState> {
  const inv = await getAgencyInvitation(token);
  if (!inv || inv.status === "revocada") return { at: "gone" };
  const agency = { id: inv.workspaceId, name: inv.workspaceName || "l'agència", logo: inv.workspaceLogo }, p = me?.profile, role = inv.roleLabel || "Mànager";
  if (p?.workspaceId === inv.workspaceId) return { at: "in", agency };
  if (inv.status !== "pendent") return { at: "used", agency };
  if (p?.workspaceId) return { at: "other", agency, own: (await db().query("select name from workspaces where id=$1", [p.workspaceId])).rows[0]?.name || "una altra agència" };
  const name = p?.name || me?.name || "", email = p?.email || me?.email || "";
  const mine = !inv.name || sameName(inv.name, name) || (!!inv.email && inv.email.toLowerCase() === email.toLowerCase());
  if (!mine) return { at: "sure", agency, name: inv.name, role };
  return inv.name || name ? { at: "enter", agency, role } : { at: "name", agency, role };
}

const USED = "Aquesta invitació ja s'ha fet servir.";

/** Hi entra, amb el càrrec i els permisos de la invitació. «pick»: qui diu que és, si s'ha hagut de preguntar. */
export async function joinAgency(token: string, me: Visitor, pick = ""): Promise<AgencyResult> {
  const state = await agencyState(token, me);
  if (state.at === "gone") return { ok: false, error: "Aquest enllaç ja no val." };
  if (state.at === "used") return { ok: false, error: USED };
  if (state.at === "other") return { ok: false, error: `Ja ets ${of(state.own)}. Un compte només pot ser d'una agència.` };
  if (state.at === "in") return { ok: true, agency: state.agency, me: null };
  if (state.at === "sure" && !sameName(pick, state.name)) return { ok: false, ask: state };
  if (state.at === "name" && !pick.trim()) return { ok: false, ask: state };
  const client = await db().connect();
  let name = me.profile?.name || "";
  try {
    await client.query("begin");
    const inv = (await client.query("update agency_invitations set status='acceptada', accepted_by=$2 where id=$1 and status='pendent' returning *", [token, me.userId])).rows[0];
    if (!inv) { await client.query("rollback"); return { ok: false, error: USED }; }
    const bands: string[] = inv.assigned_band_ids || [], owner = bands.includes(AS_ADMIN);
    const may = [inv.workspace_id, state.role, inv.can_create_groups !== false, inv.view_all_groups !== false, JSON.stringify(owner ? [] : bands), owner];
    let rowCount: number | null;
    if (me.profile) {
      // El que ja té (els grups on és, la biblioteca, les suplències…) no canvia, com en crear una agència pròpia.
      ({ rowCount } = await client.query(
        `update profiles set role='manager', workspace_id=$2, agency_role=$3, can_create_groups=$4, view_all_groups=$5, assigned_band_ids=$6, agency_owner=$7
         where clerk_user_id=$1 and role='artist' and workspace_id is null`, [me.userId, ...may]));
    } else {
      name = (state.at === "name" ? pick.trim() : inv.name || me.name);
      ({ rowCount } = await client.query(
        `insert into profiles (clerk_user_id, workspace_id, agency_role, can_create_groups, view_all_groups, assigned_band_ids, agency_owner, email, name, role)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'manager') on conflict (clerk_user_id) do nothing`, [me.userId, ...may, me.email, name]));
    }
    if (!rowCount) { await client.query("rollback"); return { ok: false, error: "No s'hi ha pogut entrar. Torna a obrir l'enllaç." }; }
    await client.query("commit");
  } catch (err) {
    await client.query("rollback").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  const card = await linkPersonProfile(state.agency.id, name, me.userId);
  if (card) await db().query("update person_profiles set role_label=$1 where id=$2", [state.role, card]);
  return { ok: true, agency: state.agency, me: { name, role: state.role } };
}
