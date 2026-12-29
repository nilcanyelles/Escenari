import { notFound, redirect } from "next/navigation";
import { requireArtist } from "@/lib/current-user";
import { baseOf } from "@/lib/my-groups";
import { getMyGroups } from "@/lib/my-groups-data";

export const dynamic = "force-dynamic";

// Els riders i les setlists ja són a les pestanyes del grup: els enllaços
// antics hi porten, amb aquell grup triat.
export default async function MaterialPage({ params }: { params: Promise<{ bandId: string }> }) {
  const { bandId } = await params;
  const group = (await getMyGroups(await requireArtist())).find((g) => g.id === bandId);
  if (!group) notFound();
  const tab = group.sections.includes("cancons") ? "cancons" : group.sections.includes("documents") ? "recursos" : "";
  redirect(`${baseOf(group.area)}/grup?grup=${encodeURIComponent(group.id)}${tab && "&tab=" + tab}`);
}
