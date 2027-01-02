import { cache } from "react";
import { db } from "./db";
import { getProfile, visibleBandIds, type Profile } from "./current-user";
import { ALL_PERMS, permsIn } from "./perms";
import { getSelectedBandId } from "./band-scope";
import { calledSql } from "./artist-data";
import { shownSql } from "./hidden-events";
import { byActivity, countComing, currentGroup, partIn, sectionsFor, type GroupArea, type MyGroup } from "./my-groups";

// Tots els grups de qui ha entrat: els de la seva agència que pot veure i els
// altres on toca o és crew. Ni un de més: són els mateixos que ja ensenyen
// getBands (gestor) i getArtistBands (músic). Primer, els que tenen més esdeveniments per fer.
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
  return byActivity(rows.flatMap((r): MyGroup[] => {
    const manages = !!ws && r.workspace_id === ws && (!scope || scope.has(r.id));
    if (!manages && !r.member_name) return [];
    const area: GroupArea = manages ? "manager" : "artist";
    const part = partIn(r, profile.name, r.member_name || "", [profile.agencyRole, ...roles].filter(Boolean));
    const can = manages ? { ...ALL_PERMS } : permsIn(r, r.member_name);
    const events = ((r.coming || []) as { kind?: string; date: string; time: string; hidden: boolean; called: boolean }[]).filter((e) => manages || ((can.seeAllEvents || e.called) && (!e.hidden || can.events)));
    return [{
      id: r.id, name: r.name, logo: r.logo || "", color1: r.color1 || "", area, mine: !!part, does: part || [],
      sections: sectionsFor(area, can), coming: countComing(events),
    }];
  }));
});

/** «Tots els grups»: un gestor hi entra amb les pantalles de gestor, que són les de la seva agència. */
export const allArea = (profile: Profile): GroupArea => (profile.role === "manager" && profile.workspaceId ? "manager" : "artist");

export const hasAgency = (profile: Profile) => allArea(profile) === "manager";

/** Quin grup hi ha triat ("" = tots) i amb quines pantalles s'hi entra: les de qui el porta o les de
 * qui hi toca. Cada adreça és una de sola, i la versió que toca es decideix aquí. */
export async function scopeHere(profile: Profile): Promise<{ groups: MyGroup[]; bandId: string; area: GroupArea }> {
  const [groups, chosen] = await Promise.all([getMyGroups(profile), getSelectedBandId()]);
  const bandId = currentGroup(groups, chosen, hasAgency(profile));
  return { groups, bandId, area: groups.find((g) => g.id === bandId)?.area || allArea(profile) };
}

/** El grup, si és un dels seus; si no, "". */
export async function ownGroup(bandId: string): Promise<string> {
  const profile = await getProfile();
  return profile && (await getMyGroups(profile)).some((g) => g.id === bandId) ? bandId : "";
}
/** Si des de «Tots els grups» es veu el que és d'aquest grup: a l'agència, només el dels seus. */
export async function seenFromAll(bandId: string): Promise<boolean> {
  const profile = await getProfile();
  return !!profile && (!hasAgency(profile) || (await getMyGroups(profile)).some((g) => g.id === bandId && g.area === "manager"));
}

/** Amb quines pantalles s'obre un esdeveniment: si és d'un grup que porta, les de gestor; si no, les
 * de músic, que ja miren si el pot veure (hi és com a membre, o com a suplent). */
export async function eventArea(profile: Profile, id: string): Promise<GroupArea> {
  if (allArea(profile) === "artist") return "artist";
  const [{ rows }, scope] = await Promise.all([db().query("select band_id, workspace_id from concerts where id=$1", [id]), visibleBandIds()]), c = rows[0];
  return c && (c.workspace_id !== profile.workspaceId || (c.band_id && scope && !scope.has(c.band_id))) ? "artist" : "manager";
}
