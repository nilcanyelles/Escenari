import { db } from "./db";
import type { Profile } from "./current-user";
import { personCard, type PersonCardData } from "./person-card";
import { linkPersonProfile } from "./person-profile";

// El teu perfil: la mateixa fitxa que veu tothom, amb tots els teus grups. La foto i la bio
// són les de l'agència del grup triat; si no n'hi ha cap de triat, les del primer (o, si en
// portes una, les de la teva). Sense cap grup, el que tens desat al compte.
export async function ownCard(me: Profile, chosenBand = ""): Promise<PersonCardData> {
  const pool = db(), runs = me.role === "manager" ? me.workspaceId : null;
  const mine = (await pool.query(
    `select b.id, b.workspace_id, bm.member_name from band_members bm join bands b on b.id = bm.band_id
     where bm.clerk_user_id=$1 order by (b.workspace_id is not distinct from $2) desc, bm.joined_at`, [me.clerkUserId, runs])).rows;
  const at = mine.find((m) => m.id === chosenBand) || mine[0] || (runs ? { workspace_id: runs, member_name: me.name } : null);

  const managerRole = runs
    ? ((await pool.query("select role_label from person_profiles where workspace_id=$1 and lower(person_name)=lower($2)", [runs, me.name])).rows[0]?.role_label as string) || "Mànager"
    : undefined;
  if (at) {
    const token = await linkPersonProfile(at.workspace_id, at.member_name || me.name, me.clerkUserId);
    const card = token && await personCard(token, me);
    if (card && card.mine && card.groups.length) return { ...card, managerRole };
  }

  // Encara sense grups. Qui n'havia tingut pot tenir la foto o la bio només en una fitxa d'abans.
  const old = (await pool.query("select photo_file_id, bio, ig_handle, phone from person_profiles where clerk_user_id=$1 order by photo_file_id nulls last, bio desc limit 1", [me.clerkUserId])).rows[0];
  const photo = me.photoFileId || old?.photo_file_id || "", bio = me.bio || old?.bio || "", ig = me.igHandle || old?.ig_handle || "", phone = me.phone || old?.phone || "";
  return {
    token: "", name: me.name, username: me.username, linked: true, photo, bio, ig, phone, email: "",
    does: me.instruments.map((name) => ({ name, crew: false })), done: 0, rehearsals: 0, since: null, groups: [],
    mine: true, edits: true, editsGroups: false, share: null,
    full: {
      token: "", workspaceId: "", name: me.name, clerkUserId: me.clerkUserId, username: me.username, photoFileId: photo || null, bio, igHandle: ig, phone, email: "",
      crew: [], hiddenBands: [], hiddenSongs: [], bands: [], crewRoles: [], allBandIds: [], instruments: me.instruments, concerts: [], songs: [], counts: {}, totalConcerts: 0, since: null, availability: {}, busyDays: {},
    },
    navApp: me.navApp, accountUsername: me.username, managerRole,
  };
}
