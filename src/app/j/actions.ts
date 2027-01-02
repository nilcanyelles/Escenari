"use server";

import { auth, currentUser } from "@clerk/nextjs/server";
import { getProfile } from "@/lib/current-user";
import { appChanged } from "@/lib/fresh";
import { joinAgency, visitorOf, type AgencyResult } from "@/lib/join-agency";

// Entrar a una agència des del seu enllaç d'invitació (/invitacio-agencia/token).
// «pick»: qui diu que és, si s'ha hagut de preguntar.
export async function enterAgencyAction(token: string, pick?: string): Promise<AgencyResult> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Cal iniciar sessió." };
  const [profile, user] = await Promise.all([getProfile(), currentUser()]);
  const res = await joinAgency(token, visitorOf(userId, user, profile), pick);
  if (res.ok && res.me) appChanged();
  return res;
}
