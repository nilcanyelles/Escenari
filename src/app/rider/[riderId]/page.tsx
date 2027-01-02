import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getProfile } from "@/lib/current-user";
import { requireBandAccess } from "@/lib/band-access";
import { normalizeRiderContent } from "@/lib/material-types";
import { getBands, getContacts } from "@/lib/data";
import RiderStudio from "@/components/RiderStudio";
import { findId } from "@/lib/find-id";
import { paths } from "@/lib/paths";

export const dynamic = "force-dynamic";
export const metadata = { title: "Rider" };

// Editor de rider a pàgina completa. Hi accedeix el gestor del workspace o un
// membre del grup amb el permís "Riders".
export default async function RiderStudioPage({ params }: { params: Promise<{ riderId: string }> }) {
  const riderId = await findId("riders", (await params).riderId);
  const profile = await getProfile();
  if (!profile) redirect(paths.onboarding());

  const row = (await db().query(
    `select r.*, b.name as band_name, b.workspace_id as band_ws
     from riders r join bands b on b.id = r.band_id where r.id=$1`,
    [riderId]
  )).rows[0];
  if (!row) notFound();

  const manager = profile.role === "manager" && profile.workspaceId === row.band_ws;
  const access = manager ? null : await requireBandAccess(row.band_id, "riders").catch(() => null);
  if (!manager && !access) notFound();
  const backHref = paths.home("documents");

  const [bands, agencyContacts] = await Promise.all([
    getBands(row.band_ws),
    // Els contactes de l'agència, només a qui els pot veure.
    manager || access?.perms.contacts ? getContacts(row.band_ws) : [],
  ]);
  const band = bands.find((b) => b.id === row.band_id);

  return (
    <RiderStudio
      bandId={row.band_id}
      bandName={row.band_name}
      riderId={row.id}
      initialName={row.name}
      initialContent={normalizeRiderContent(row.content)}
      mode="edit"
      backHref={backHref}
      publicToken={row.public_token}
      bandMembers={band?.members || []}
      bandCrew={band?.crew || []}
      agencyContacts={agencyContacts}
    />
  );
}
