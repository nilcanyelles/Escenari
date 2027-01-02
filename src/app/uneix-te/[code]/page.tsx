import { redirect } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import JoinGuest from "@/components/steps/JoinGuest";
import { JoinGroupFlow } from "@/components/steps/JoinFlow";
import { getProfile } from "@/lib/current-user";
import { deadLink, joinGroupAt, joinState } from "@/lib/join-band";
import { paths } from "@/lib/paths";

export const dynamic = "force-dynamic";
export const metadata = { title: "Invitació" };

// L'enllaç d'un grup per a tothom (/uneix-te/codi): amb el compte obert, qui hi surt amb el seu nom hi entra
// sol, i la resta tria quin és (JoinFlow). Sense compte o sense perfil, primer això, i torna aquí.
export default async function GroupLinkPage({ params }: { params: Promise<{ code: string }> }) {
  const code = (await params).code.trim().toUpperCase(), back = paths.links.groupCode(code);
  const { userId } = await auth();
  if (!userId) return <JoinGuest at={await joinGroupAt({ code })} back={back} />;
  const profile = await getProfile();
  if (!profile) {
    const dead = await deadLink({ code });
    if (!dead) redirect(paths.onboarding(back));
    return <JoinGroupFlow link={{ code }} state={dead} me="" />;
  }
  return <JoinGroupFlow link={{ code }} state={await joinState({ code }, profile)} me={profile.name} />;
}
