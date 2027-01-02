import AppShell from "@/components/AppShell";
import { requireAccount } from "@/lib/current-user";
import { getPendingInvitations } from "@/lib/artist-data";
import { getAgency } from "@/lib/agency";
import { hasAgency, scopeHere } from "@/lib/my-groups-data";
import { db } from "@/lib/db";

// El marc de l'app, el mateix per a tothom. Qui és (gestió o músic), la foto i què en pot fer
// depenen del grup triat: d'un que porta, com a gestor; d'un on toca, com a músic.
export default async function AppLayout({ children, modal }: { children: React.ReactNode; modal: React.ReactNode }) {
  const profile = await requireAccount();
  const mayCreate = !profile.workspaceId || profile.canCreateGroups;
  const [{ groups, bandId, area }, agency, person, photo, invited] = await Promise.all([
    scopeHere(profile),
    hasAgency(profile) ? getAgency(profile.workspaceId!) : null,
    hasAgency(profile) && db().query("select photo_file_id, role_label from person_profiles where workspace_id=$1 and lower(person_name)=lower($2)", [profile.workspaceId, profile.name]).then((r) => r.rows[0]),
    db().query("select photo_file_id from person_profiles where clerk_user_id=$1 and photo_file_id is not null limit 1", [profile.clerkUserId]).then((r) => r.rows[0]?.photo_file_id || profile.photoFileId),
    !mayCreate && getPendingInvitations(profile.email).then((list) => list.length > 0),
  ]);
  const manager = area === "manager", file = manager ? person && person.photo_file_id : photo;
  return (
    <AppShell
      user={{
        name: profile.name,
        roleLabel: manager ? ((person && person.role_label) || "Gestió") + (groups.some((g) => g.mine) ? " · Músic" : "") : hasAgency(profile) ? "Músic · Gestió" : "Músic",
        photoUrl: file ? `/api/file/${file}` : "",
      }}
      newGroup={mayCreate ? "Crea un grup" : invited ? "T'han convidat a un grup" : ""}
      groups={groups} current={bandId} agency={agency} area={area}
      access={{ view: area, owner: manager && profile.agencyOwner, createGroups: manager && profile.canCreateGroups }}
    >
      {children}
      {modal}
    </AppShell>
  );
}
