import { auth, currentUser } from "@clerk/nextjs/server";
import { JoinAgencyFlow } from "@/components/steps/JoinFlow";
import JoinGuest from "@/components/steps/JoinGuest";
import { getProfile } from "@/lib/current-user";
import { agencyState, visitorOf } from "@/lib/join-agency";
import { paths } from "@/lib/paths";

export const dynamic = "force-dynamic";
export const metadata = { title: "Invitació" };

// L'enllaç per entrar a una agència (/invitacio-agencia/token): amb el compte obert, també el d'un músic, hi
// entra sol, amb el càrrec i els permisos que li han posat (JoinFlow). Sense compte, primer això, i torna aquí.
export default async function AgencyLinkPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params, { userId } = await auth();
  if (!userId) {
    const at = await agencyState(token, null);
    return <JoinGuest at={at.at === "gone" ? null : { place: at.agency, name: "name" in at ? at.name : "", does: "role" in at ? [at.role] : [], job: true, open: at.at !== "used" }} back={paths.links.agencyInvite(token)} />;
  }
  const [profile, user] = await Promise.all([getProfile(), currentUser()]);
  return <JoinAgencyFlow token={token} state={await agencyState(token, visitorOf(userId, user, profile))} />;
}
