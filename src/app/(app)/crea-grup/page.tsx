import Link from "next/link";
import { redirect } from "next/navigation";
import Icon from "@/components/Icon";
import CreateGroup from "@/components/steps/CreateGroup";
import StepScreen, { StepAsk } from "@/components/steps/StepScreen";
import { requireArtist } from "@/lib/current-user";
import { getArtistBands, getPendingInvitations } from "@/lib/artist-data";
import { bandPhotoDataUri } from "@/lib/tags";
import { paths, withParams } from "@/lib/paths";
import { titleOf } from "@/lib/titles";
import InvitationCard from "./InvitationCard";

export const dynamic = "force-dynamic";
export const metadata = { title: titleOf(paths.newGroup) };

// Crear un grup, pas a pas. A qui encara no en té cap, és el que li surt en entrar a l'app. Qui porta una agència els
// crea a dins seu (a la pestanya Grups). Els altres grups conviden amb un enllaç, que connecta sol; només surten aquí les
// invitacions fetes amb el correu del compte.
export default async function CreateGroupPage({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const { code } = await searchParams;
  if (code) redirect(paths.links.groupCode(code)); // abans el codi s'escrivia aquí
  const profile = await requireArtist();
  const [bands, pending] = await Promise.all([getArtistBands(profile.clerkUserId), getPendingInvitations(profile.email)]);
  const invitations = pending.length > 0 && (
    <div className="stp-list">{pending.map((i) => <InvitationCard key={i.id} id={i.id} bandName={i.bandName} managerName={i.managerName} logo={i.bandLogo || bandPhotoDataUri({ id: i.bandId, name: i.bandName, color1: i.color1, color2: i.color2 })} />)}</div>
  );
  if (!profile.workspaceId) return (
    <CreateGroup self={{ name: profile.name, instruments: profile.instruments }} look={bands.length ? undefined : "home"} hint={!bands.length && !pending.length} offerAgency>{invitations}</CreateGroup>
  );
  const create = withParams(paths.agency("grups"), { crea: "1" });
  if (profile.canCreateGroups && !pending.length) redirect(create);
  return (
    <StepScreen look="home" foot={profile.canCreateGroups ? <Link className="stp-go" href={create}>Crea un grup</Link> : <Link className="stp-go soft" href={paths.entry}>Torna a l&apos;Inici</Link>}>
      {invitations ? <><StepAsk>T&apos;han convidat</StepAsk>{invitations}</> : <div className="stp-made mid"><span className="stp-off"><Icon name="lock" size={34} /></span><StepAsk small>No pots crear grups</StepAsk><p>Demana-ho a qui mana a la teva agència.</p></div>}
    </StepScreen>
  );
}
