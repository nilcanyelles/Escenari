import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getProfile } from "@/lib/current-user";
import { getSong, getSongs, getPersonalSongs } from "@/lib/songs";
import { uniqueTags } from "@/lib/tags";
import SongStudio from "./SongStudio";
import { findId } from "@/lib/find-id";
import { paths } from "@/lib/paths";

export const dynamic = "force-dynamic";
export const metadata = { title: "Cançó" };

// Editor de cançó a pàgina completa: lletra i acords a l'esquerra, dades,
// instruments i partitures a la dreta. Serveix per a les cançons d'un grup
// (gestor o membres) i per a les cançons pròpies del músic (biblioteca).
export default async function SongStudioPage({ params, searchParams }: {
  params: Promise<{ songId: string }>;
  searchParams: Promise<{ back?: string; backLabel?: string }>;
}) {
  const songId = await findId("songs", (await params).songId);
  const sp = await searchParams;
  const profile = await getProfile();
  if (!profile) redirect(paths.onboarding());

  const song = await getSong(songId);
  if (!song) notFound();

  let allowed = false;
  let backHref = paths.home("cancons");
  let backLabel = "Cançons";
  let bandName = "Les meves cançons";
  let bandLogo = "";
  let bandColor = "#8b7bff";
  const bandInstruments: string[] = [];

  if (song.bandId) {
    const row = (await db().query(
      "select name, workspace_id, members, logo, color1 from bands where id=$1", [song.bandId]
    )).rows[0];
    if (!row) notFound();
    bandName = row.name;
    bandLogo = row.logo || "";
    bandColor = row.color1 || "#8b7bff";
    allowed = profile.role === "manager" && profile.workspaceId === row.workspace_id;
    if (!allowed) {
      const member = (await db().query(
        "select 1 from band_members where band_id=$1 and clerk_user_id=$2", [song.bandId, profile.clerkUserId]
      )).rows[0];
      if (member) allowed = true;
    }
    // Instruments del grup, per proposar-los com a xips.
    const seen: Record<string, boolean> = {};
    (row.members || []).forEach((m: { instruments?: string[]; role?: string }) => {
      const list = m.instruments?.length ? m.instruments : String(m.role || "").split(/[,/]| i /i).map((s: string) => s.trim()).filter(Boolean);
      list.forEach((i) => { const k = i.toLowerCase(); if (!seen[k]) { seen[k] = true; bandInstruments.push(i); } });
    });
  } else {
    // Cançó pròpia: només el seu propietari; els instruments proposats són
    // els seus.
    allowed = song.ownerClerkUserId === profile.clerkUserId;
    backHref = paths.library;
    backLabel = "Biblioteca de cançons";
    bandInstruments.push(...profile.instruments);
  }
  if (!allowed) notFound();

  // Si s'hi ha arribat des d'un enllaç real (Repertori, Biblioteca…), "Surt"
  // torna exactament allà — amb el nom d'aquella pestanya. Sense parar
  // atenció a camins "//..." (redirigirien a un altre domini).
  if (sp.back && sp.back.startsWith("/") && !sp.back.startsWith("//")) {
    backHref = sp.back;
    if (sp.backLabel) backLabel = sp.backLabel;
  }

  // Etiquetes ja fetes servir a la resta del repertori (o de la biblioteca
  // personal, si és una cançó pròpia), per recomanar-les aquí també.
  const existingTags = song.bandId
    ? uniqueTags(await getSongs(song.bandId))
    : uniqueTags(await getPersonalSongs(profile.clerkUserId));

  return (
    <SongStudio
      song={song}
      bandId={song.bandId || ""}
      bandName={bandName}
      bandLogo={bandLogo}
      bandColor={bandColor}
      bandInstruments={bandInstruments}
      existingTags={existingTags}
      backHref={backHref}
      backLabel={backLabel}
    />
  );
}
