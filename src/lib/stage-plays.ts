import { db } from "./db";
import { slotPeople } from "./callup";
import type { Profile } from "./current-user";
import { instrumentsFor } from "./tags";
import { normalize } from "./text";
import type { FormationSlot, Person } from "./types";

// Què toca qui obre el mode escenari, per obrir-li la seva veu: el que té a la convocatòria
// si ve d'un esdeveniment (`called`) i, si no, els instruments que té al grup o al perfil.
export type StagePlays = { plays: string[]; called: boolean };

export async function stagePlays(profile: Profile, bandId: string | null, concertId: string | null = null): Promise<StagePlays> {
  const own = { plays: profile.instruments, called: false };
  if (!bandId) return own;
  const row = (await db().query(
    "select b.members, m.member_name from band_members m join bands b on b.id = m.band_id where m.band_id=$1 and m.clerk_user_id=$2",
    [bandId, profile.clerkUserId]
  )).rows[0];
  if (!row) return own;
  const is = (name: string) => normalize(name) === normalize(row.member_name);
  if (concertId) {
    const c = (await db().query("select * from concerts where id=$1 and band_id=$2", [concertId, bandId])).rows[0];
    const slots: FormationSlot[] = c?.formation_id ? (await db().query("select slots from formations where id=$1", [c.formation_id])).rows[0]?.slots || [] : [];
    const marked = Object.entries((c?.person_roles || {}) as Record<string, string[]>).find(([name]) => is(name))?.[1] || [];
    const here = slots.length ? slotPeople(slots, c.formation_assignments).filter((s) => is(s.name)).map((s) => s.instrument) : marked;
    if (here.length) return { plays: [...new Set(here)], called: true };
  }
  const me = ((row.members || []) as Person[]).find((p) => is(p.name)), inBand = me ? instrumentsFor(me) : [];
  return inBand.length ? { plays: inBand, called: false } : own;
}
