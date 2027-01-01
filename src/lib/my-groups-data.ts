import { cache } from "react";
import { redirect } from "next/navigation";
import { db } from "./db";
import { getProfile, visibleBandIds, type Profile } from "./current-user";
import { ALL_PERMS, permsIn } from "./perms";
import { getSelectedBandId } from "./band-scope";
import { calledSql, getArtistConcertsFull } from "./artist-data";
import { shownSql } from "./hidden-events";
import { baseOf, countComing, currentGroup, partIn, sectionsFor, type GroupArea, type MyGroup } from "./my-groups";

// Tots els grups de qui ha entrat: els de la seva agència que pot veure i els
// altres on toca o és crew. Ni un de més: són els mateixos que ja ensenyen
// getBands (gestor) i getArtistBands (músic).
export const getMyGroups = cache(async (profile: Profile): Promise<MyGroup[]> => {
  const ws = profile.role === "manager" ? profile.workspaceId : null;
  const [{ rows }, scope, roles] = await Promise.all([
    db().query(
      `select b.id, b.name, b.logo, b.color1, b.members, b.crew, b.workspace_id, m.member_name,
              (select jsonb_agg(jsonb_build_object('kind', c.kind, 'date', c.date::text, 'time', coalesce(c.time, ''), 'hidden', not (${shownSql()}), 'called', m.member_name is not null and ${calledSql("m.member_name")}))
               from concerts c where c.band_id = b.id and c.status is distinct from 'cancel·lat' and c.date >= current_date - 2) as coming
       from bands b left join band_members m on m.band_id = b.id and m.clerk_user_id = $1
       where m.clerk_user_id is not null or b.workspace_id = $2
       order by b.name`,
      [profile.clerkUserId, ws]
    ),
    visibleBandIds(),
    ws ? db().query("select role_label from person_profiles where workspace_id=$1 and lower(person_name)=lower($2)", [ws, profile.name]).then((r) => r.rows.map((x) => x.role_label || "")) : [],
  ]);
  return rows.flatMap((r): MyGroup[] => {
    const manages = !!ws && r.workspace_id === ws && (!scope || scope.has(r.id));
    if (!manages && !r.member_name) return [];
    const area: GroupArea = manages ? "manager" : "artist";
    const part = partIn(r, profile.name, r.member_name || "", [profile.agencyRole, ...roles].filter(Boolean));
    const can = manages ? { ...ALL_PERMS } : permsIn(r, r.member_name);
    const events = ((r.coming || []) as { kind?: string; date: string; time: string; hidden: boolean; called: boolean }[]).filter((e) => manages || ((can.seeAllEvents || e.called) && (!e.hidden || can.events)));
    return [{
      id: r.id, name: r.name, logo: r.logo || "", color1: r.color1 || "", area, mine: !!part, role: part?.role || "",
      sections: sectionsFor(area, can), coming: countComing(events),
    }];
  });
});

/** «Tots els grups»: un gestor hi entra amb les pantalles de gestor. */
export const allArea = (profile: Profile): GroupArea => (profile.role === "manager" && profile.workspaceId ? "manager" : "artist");

// Hi ha triat un grup que en aquesta àrea no hi és (un gestor amb un grup on només
// toca, o al revés): la mateixa pantalla, a l'àrea que li toca en aquell grup.
export async function toGroupArea(profile: Profile, chosen: string, here: { id: string }[], from: GroupArea, page: string): Promise<void> {
  if (!chosen || here.some((b) => b.id === chosen)) return;
  const group = (await getMyGroups(profile)).find((g) => g.id === chosen);
  if (group && group.area !== from) redirect(baseOf(group.area) + page);
}

/** Quin grup hi ha triat en una pantalla que també val per a tots («bandId» buit). Si
 * la seva és la de l'altra àrea, s'hi va: «Tots els grups» n'és una de sola. */
export async function scopeHere(profile: Profile, from: GroupArea, page: string): Promise<{ groups: MyGroup[]; bandId: string }> {
  const [groups, chosen] = await Promise.all([getMyGroups(profile), getSelectedBandId()]);
  const bandId = currentGroup(groups, chosen), area = groups.find((g) => g.id === bandId)?.area || allArea(profile);
  if (area !== from) redirect(baseOf(area) + page);
  return { groups, bandId };
}

/** El grup, si és un dels seus; si no, "". */
export async function ownGroup(bandId: string): Promise<string> {
  const profile = await getProfile();
  return profile && (await getMyGroups(profile)).some((g) => g.id === bandId) ? bandId : "";
}

/** Un enllaç a un esdeveniment fet a l'altra àrea: s'obre a la que toca a qui l'ha obert. */
export async function toEventArea(id: string, from: GroupArea): Promise<void> {
  const profile = await getProfile();
  if (!profile?.username) return;
  const c = (await db().query("select band_id, workspace_id from concerts where id=$1", [id])).rows[0], page = "/concerts/" + encodeURIComponent(id);
  if (!c?.band_id) return;
  await toGroupArea(profile, c.band_id, [], from, page);
  // Un suplent que no és del grup: la pantalla de músic, que ja mira si el pot veure.
  if (from === "manager" && c.workspace_id !== profile.workspaceId && !(await ownGroup(c.band_id)) && (await getArtistConcertsFull(profile.clerkUserId, { id })).length) redirect(baseOf("artist") + page);
}
