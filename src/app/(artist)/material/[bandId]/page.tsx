import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireArtist } from "@/lib/current-user";
import { permsByBand } from "@/lib/band-access";
import { bandFor } from "@/lib/money-for";
import { getRiders, getSetlists } from "@/lib/material-data";
import { getSongs } from "@/lib/songs";
import ArtistMaterialView from "./ArtistMaterialView";
import type { Band } from "@/lib/types";

export const dynamic = "force-dynamic";

// Riders i setlists d'un grup, per a un membre: només el que els seus permisos
// li deixen veure.
export default async function ArtistMaterialPage({ params }: { params: Promise<{ bandId: string }> }) {
  const { bandId } = await params;
  const profile = await requireArtist();

  const perms = (await permsByBand(profile.clerkUserId))[bandId]?.perms;
  if (!perms?.riders && !perms?.setlists) notFound();

  const bandRow = (await db().query("select * from bands where id=$1", [bandId])).rows[0];
  if (!bandRow) notFound();
  const band: Band = bandFor({
    id: bandRow.id, name: bandRow.name, city: bandRow.city, rate: bandRow.rate,
    contact: bandRow.contact, phone: bandRow.phone, tags: bandRow.tags || [],
    members: bandRow.members || [], crew: bandRow.crew || [],
    logo: bandRow.logo, color1: bandRow.color1, color2: bandRow.color2,
  }, perms);

  const [riders, setlists, songs] = await Promise.all([
    perms.riders ? getRiders(bandId) : [], perms.setlists ? getSetlists(bandId) : [], perms.setlists ? getSongs(bandId) : [],
  ]);

  return (
    <ArtistMaterialView
      band={band}
      riders={riders}
      setlists={setlists}
      songs={songs}
      canRiders={perms.riders}
      canSetlists={perms.setlists}
    />
  );
}
