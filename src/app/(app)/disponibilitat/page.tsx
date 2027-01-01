import { requireArtist } from "@/lib/current-user";
import { getFeedToken } from "@/lib/artist-data";
import { getUnavailability } from "@/lib/unavailability";
import { today } from "@/lib/format";
import { db } from "@/lib/db";
import AvailabilityView from "./AvailabilityView";
import { paths } from "@/lib/paths";
import { titleOf } from "@/lib/titles";

export const dynamic = "force-dynamic";
export const metadata = { title: titleOf(paths.availability) };

// La disponibilitat de qui ha entrat: els dies que no pot (avisen qui el
// convoqui, a qualsevol grup) i els seus bolos al calendari de Google.
export default async function DisponibilitatPage() {
  const profile = await requireArtist(), ws = profile.role === "manager" ? profile.workspaceId : null;
  const [events, token, agencyToken] = await Promise.all([
    getUnavailability(profile.clerkUserId),
    getFeedToken(profile.clerkUserId),
    ws ? db().query("select ics_token from workspaces where id=$1", [ws]).then((r) => (r.rows[0]?.ics_token as string) || "") : "",
  ]);
  return <AvailabilityView events={events} token={token} agencyToken={agencyToken} today={today()} />;
}
