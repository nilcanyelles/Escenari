import AppShell from "@/components/AppShell";
import { requireArtist } from "@/lib/current-user";
import { getSelectedBandId } from "@/lib/band-scope";
import { currentGroup } from "@/lib/my-groups";
import { allArea, getMyGroups } from "@/lib/my-groups-data";
import { menuFor } from "@/lib/shell-menu";
import { db } from "@/lib/db";

// Les pantalles dels grups on es toca o s'és crew, i les personals del músic. Un
// gestor hi arriba sol quan obre un grup que no és de la seva agència.
export default async function ArtistGroupLayout({ children, modal }: { children: React.ReactNode; modal: React.ReactNode }) {
  const profile = await requireArtist();
  const [groups, chosen, photo] = await Promise.all([
    getMyGroups(profile),
    getSelectedBandId(),
    db().query("select photo_file_id from person_profiles where clerk_user_id=$1 and photo_file_id is not null limit 1", [profile.clerkUserId]).then((r) => r.rows[0]?.photo_file_id),
  ]);
  const current = currentGroup(groups, chosen);
  return (
    <AppShell
      user={{ name: profile.name, roleLabel: profile.role === "manager" ? "Músic · Gestió" : "Músic", photoUrl: photo ? `/api/file/${photo}` : "" }}
      groups={groups} current={current} all={allArea(profile)} menu={menuFor(profile, groups, current)} area="artist"
      access={{ view: "artist", owner: false, createGroups: false }}
    >
      {children}
      {modal}
    </AppShell>
  );
}
