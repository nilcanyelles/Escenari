import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getProfile } from "@/lib/current-user";
import { requireBandAccess } from "@/lib/band-access";
import { emptyRiderContent } from "@/lib/material-types";
import { getBands, getContacts } from "@/lib/data";
import RiderStudio from "@/components/RiderStudio";
import { SoonPage } from "@/components/Soon";
import { SOON } from "@/lib/soon";
import { paths } from "@/lib/paths";

export const dynamic = "force-dynamic";
export const metadata = { title: "Rider nou" };

// Rider nou encara sense desar: s'obre l'editor buit i NO es crea cap
// entrada a la base de dades fins que l'usuari clica "Fet". Si surt abans,
// no queda res. Necessita ?band=<id> per saber de quin grup és.
export default async function NewRiderPage({ searchParams }: { searchParams: Promise<{ band?: string }> }) {
  const { band: bandId } = await searchParams;
  const profile = await getProfile();
  if (!profile) redirect(paths.onboarding());
  if (!bandId) notFound();

  const band = (await db().query("select id, name, workspace_id from bands where id=$1", [bandId])).rows[0];
  if (!band) notFound();

  const manager = profile.role === "manager" && profile.workspaceId === band.workspace_id;
  const access = manager ? null : await requireBandAccess(band.id, "riders").catch(() => null);
  if (!manager && !access) notFound();
  const backHref = paths.home("documents");
  if (SOON.newRider) return <SoonPage icon="sliders" title="Estem acabant l'editor de riders" back={backHref} />;

  const [bands, agencyContacts] = await Promise.all([
    getBands(band.workspace_id),
    // Els contactes de l'agència, només a qui els pot veure.
    manager || access?.perms.contacts ? getContacts(band.workspace_id) : [],
  ]);
  const bandFull = bands.find((b) => b.id === band.id);

  return (
    <RiderStudio
      bandId={band.id}
      bandName={band.name}
      riderId={null}
      initialName="Rider tècnic"
      initialContent={emptyRiderContent()}
      mode="new"
      backHref={backHref}
      bandMembers={bandFull?.members || []}
      bandCrew={bandFull?.crew || []}
      agencyContacts={agencyContacts}
    />
  );
}
