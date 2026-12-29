import AppShell from "@/components/AppShell";
import { requireManager } from "@/lib/current-user";
import { getSelectedBandId } from "@/lib/band-scope";
import { currentGroup } from "@/lib/my-groups";
import { allArea, getMyGroups } from "@/lib/my-groups-data";
import { menuFor } from "@/lib/shell-menu";
import { db } from "@/lib/db";

export default async function AppGroupLayout({ children, modal }: { children: React.ReactNode; modal: React.ReactNode }) {
  const profile = await requireManager();
  const [groups, chosen, person] = await Promise.all([
    getMyGroups(profile),
    getSelectedBandId(),
    db().query("select photo_file_id, role_label from person_profiles where workspace_id=$1 and lower(person_name)=lower($2)", [profile.workspaceId, profile.name]).then((r) => r.rows[0]),
  ]);
  const current = currentGroup(groups, chosen);
  return (
    <AppShell
      user={{
        name: profile.name,
        roleLabel: (person?.role_label || "Gestió") + (groups.some((g) => g.mine) ? " · Músic" : ""),
        photoUrl: person?.photo_file_id ? `/api/file/${person.photo_file_id}` : "",
      }}
      groups={groups} current={current} all={allArea(profile)} menu={menuFor(profile, groups, current)} area="manager"
      access={{ view: "manager", owner: profile.agencyOwner, createGroups: profile.canCreateGroups }}
    >
      {children}
      {modal}
    </AppShell>
  );
}
