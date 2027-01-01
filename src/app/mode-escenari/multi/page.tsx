import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getProfile } from "@/lib/current-user";
import { getSong, type Song } from "@/lib/songs";
import { toPerformSong } from "@/lib/perform-song";
import { stagePlays } from "@/lib/stage-plays";
import PerformView from "../[setlistId]/PerformView";
import { paths } from "@/lib/paths";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mode escenari" };

// Mode escenari obert des d'una sel·lecció múltiple a la biblioteca de
// cançons (poden ser de grups diferents): es tracta la sel·lecció com si
// fos una setlist, en l'ordre en què s'han triat.
export default async function PerformMultiPage({ searchParams }: { searchParams: Promise<{ ids?: string }> }) {
  const { ids } = await searchParams;
  const profile = await getProfile();
  if (!profile) redirect(paths.onboarding());

  const songIds = (ids || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (songIds.length === 0) redirect(paths.library);

  const bandWorkspaceCache = new Map<string, { name: string; workspaceId: string } | null>();
  const allowedSongs: Song[] = [];
  for (const id of songIds) {
    const song = await getSong(id);
    if (!song) continue;
    let allowed = false;
    if (song.bandId) {
      let band = bandWorkspaceCache.get(song.bandId);
      if (band === undefined) {
        const row = (await db().query("select name, workspace_id from bands where id=$1", [song.bandId])).rows[0];
        band = row ? { name: row.name, workspaceId: row.workspace_id } : null;
        bandWorkspaceCache.set(song.bandId, band);
      }
      if (!band) continue;
      allowed = profile.role === "manager" && profile.workspaceId === band.workspaceId;
      if (!allowed) {
        allowed = !!(await db().query(
          "select 1 from band_members where band_id=$1 and clerk_user_id=$2", [song.bandId, profile.clerkUserId]
        )).rows[0];
      }
    } else {
      allowed = song.ownerClerkUserId === profile.clerkUserId;
    }
    if (allowed) allowedSongs.push(song);
  }
  if (allowedSongs.length === 0) redirect(paths.library);

  const performSongs = allowedSongs.map((s) => toPerformSong(s));
  const backHref = profile.role === "manager" ? paths.home("cancons") : paths.library;
  return (
    <PerformView
      name="Sel·lecció" bandName="" songs={performSongs}
      backHref={backHref} preload {...(await stagePlays(profile, allowedSongs.every((s) => s.bandId === allowedSongs[0].bandId) ? allowedSongs[0].bandId : null))}
    />
  );
}
