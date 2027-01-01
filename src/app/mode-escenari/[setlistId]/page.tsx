import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { permsByBand } from "@/lib/band-access";
import { getProfile } from "@/lib/current-user";
import { getSongs, getPersonalSongs } from "@/lib/songs";
import { toPerformSong } from "@/lib/perform-song";
import { stagePlays } from "@/lib/stage-plays";
import PerformView from "./PerformView";
import { paths } from "@/lib/paths";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mode escenari" };

// Mode escenari: la setlist a pantalla completa amb lletres, acords,
// auto-scroll, metrònom i to inicial. Per a gestors i membres del grup.
export default async function PerformPage({ params, searchParams }: {
  params: Promise<{ setlistId: string }>;
  searchParams: Promise<{ concert?: string; back?: string; song?: string }>;
}) {
  const { setlistId } = await params;
  const { concert: concertParam, back, song: at } = await searchParams;
  const profile = await getProfile();
  if (!profile) redirect(paths.onboarding());

  const sl = (await db().query(
    `select s.*, b.name as band_name, b.workspace_id as band_ws from setlists s
     left join bands b on b.id = s.band_id where s.id=$1`,
    [setlistId]
  )).rows[0];
  if (!sl) notFound();

  let allowed: boolean, seesSetlists = true;
  if (!sl.band_id) {
    allowed = sl.owner_clerk_user_id === profile.clerkUserId;
  } else {
    allowed = profile.role === "manager" && profile.workspaceId === sl.band_ws;
    if (!allowed) {
      const mine = (await permsByBand(profile.clerkUserId))[sl.band_id];
      allowed = !!mine;
      seesSetlists = !!mine?.perms.setlists;
    }
  }
  if (!allowed) notFound();

  const lib = sl.band_id ? await getSongs(sl.band_id) : await getPersonalSongs(profile.clerkUserId);
  const byId: Record<string, typeof lib[number]> = {};
  const byTitle: Record<string, typeof lib[number]> = {};
  lib.forEach((s) => { byId[s.id] = s; byTitle[s.title.toLowerCase()] = s; });

  const songs = ((sl.songs || []) as { title: string; duration: string; key: string; notes: string; songId?: string }[])
    .filter((s) => (s.title || "").trim())
    .map((s) => toPerformSong((s.songId && byId[s.songId]) || byTitle[s.title.toLowerCase()], s));

  // Cançons destacades: només si arribem des d'un assaig/concert concret
  // (Concert.setlistHighlights) — la mateixa setlist es pot obrir sense
  // venir de cap concert (des de la pestanya Cançons), i aleshores no hi ha
  // res a destacar.
  let concertId: string | null = null;
  let highlights: Record<string, boolean> = {};
  if (concertParam && sl.band_id) {
    const c = (await db().query(
      "select id, setlist_highlights from concerts where id=$1 and band_id=$2",
      [concertParam, sl.band_id]
    )).rows[0];
    if (c) { concertId = c.id; highlights = c.setlist_highlights || {}; }
  }

  const backHref = back?.startsWith("/") && !back.startsWith("//") ? back : !sl.band_id ? paths.library : profile.role === "manager" ? (concertId ? paths.home() : paths.home("cancons"))
    : seesSetlists ? paths.material(sl.band_id) : concertId ? paths.event(concertId) : paths.events;
  return (
    <PerformView
      name={sl.name} bandName={sl.band_name || "Les meves cançons"} songs={songs} backHref={backHref}
      skipIntro={at !== undefined && songs.length > 0} initialIndex={parseInt(at || "", 10) || 0}
      preload {...(await stagePlays(profile, sl.band_id, concertId))}
      concertId={concertId} initialHighlights={highlights} canHighlight={profile.role === "manager"}
    />
  );
}
