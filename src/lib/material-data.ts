import { db } from "./db";
import { normalizeRiderContent, type Rider, type Setlist, type RiderApproval } from "./material-types";

function iso(v: Date | string): string {
  return typeof v === "string" ? v : v.toISOString();
}

export const getRiders = (bandId: string) => getRidersOf([bandId]);
/** Els de diversos grups, tots de cop. */
export async function getRidersOf(bandIds: string[]): Promise<Rider[]> {
  const { rows } = await db().query("select * from riders where band_id = any($1) order by created_at", [bandIds]);
  return rows.map((r) => ({
    id: r.id,
    bandId: r.band_id,
    name: r.name,
    content: normalizeRiderContent(r.content),
    publicToken: r.public_token,
    updatedAt: iso(r.updated_at),
  }));
}

export async function getSetlists(bandId: string): Promise<Setlist[]> {
  const { rows } = await db().query("select * from setlists where band_id=$1 order by created_at", [bandId]);
  return rows.map((r) => ({
    id: r.id,
    bandId: r.band_id,
    ownerClerkUserId: r.owner_clerk_user_id,
    name: r.name,
    songs: r.songs || [],
    coverUrl: r.cover_url || "",
    publicToken: r.public_token,
    updatedAt: iso(r.updated_at),
  }));
}

// Setlists personals (biblioteca del músic): sense grup, amb propietari —
// igual que getPersonalSongs a lib/songs.ts.
export async function getPersonalSetlists(clerkUserId: string): Promise<Setlist[]> {
  const { rows } = await db().query(
    "select * from setlists where band_id is null and owner_clerk_user_id=$1 order by created_at",
    [clerkUserId]
  );
  return rows.map((r) => ({
    id: r.id,
    bandId: r.band_id,
    ownerClerkUserId: r.owner_clerk_user_id,
    name: r.name,
    songs: r.songs || [],
    coverUrl: r.cover_url || "",
    publicToken: r.public_token,
    updatedAt: iso(r.updated_at),
  }));
}

export async function getRiderApprovals(workspaceId: string, concertId: string): Promise<RiderApproval[]> {
  const { rows } = await db().query(
    "select * from rider_approvals where workspace_id=$1 and concert_id=$2 order by created_at desc",
    [workspaceId, concertId]
  );
  return rows.map((r) => ({
    id: r.id,
    concertId: r.concert_id,
    riderId: r.rider_id,
    recipientName: r.recipient_name || "",
    recipientEmail: r.recipient_email || "",
    status: r.status,
    counterNote: r.counter_note || "",
    hasCounter: !!r.counter_content,
    emailSentAt: r.email_sent_at ? iso(r.email_sent_at) : null,
    approvedAt: r.approved_at ? iso(r.approved_at) : null,
    createdAt: iso(r.created_at),
  }));
}

