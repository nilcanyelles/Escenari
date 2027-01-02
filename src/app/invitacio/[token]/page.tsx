import { redirect } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import JoinGuest from "@/components/steps/JoinGuest";
import { JoinGroupFlow } from "@/components/steps/JoinFlow";
import { getProfile } from "@/lib/current-user";
import { deadLink, joinGroupAt, joinState } from "@/lib/join-band";
import { paths } from "@/lib/paths";

export const dynamic = "force-dynamic";
export const metadata = { title: "Invitació" };

// L'enllaç d'una persona d'un grup (/invitacio/token), que ja hi té el seu perfil: amb el compte obert, hi entra
// sola (JoinFlow). Sense compte o sense perfil, primer això, i torna aquí.
export default async function InvitationPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params, back = paths.links.groupInvite(token);
  const { userId } = await auth();
  if (!userId) return <JoinGuest at={await joinGroupAt({ token })} back={back} />;
  const profile = await getProfile();
  if (!profile) {
    const dead = await deadLink({ token });
    if (!dead) redirect(paths.onboarding(back));
    return <JoinGroupFlow link={{ token }} state={dead} me="" />;
  }
  return <JoinGroupFlow link={{ token }} state={await joinState({ token }, profile)} me={profile.name} />;
}
