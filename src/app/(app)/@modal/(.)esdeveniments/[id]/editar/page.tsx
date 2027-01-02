import ManagerEventForm from "@/components/event/ManagerEventForm";
import MemberEventForm from "@/components/event/MemberEventForm";
import RouteModalShell from "@/components/RouteModalShell";
import { requireAccount } from "@/lib/current-user";
import { findId } from "@/lib/find-id";
import { eventArea } from "@/lib/my-groups-data";
import { paths } from "@/lib/paths";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

// El formulari de l'esdeveniment: s'hi va tocant dos cops un bloc de la seva pantalla.
export default async function EventFormModal({ params }: Props) {
  const code = (await params).id, id = await findId("concerts", code), Form = (await eventArea(await requireAccount(), id)) === "manager" ? ManagerEventForm : MemberEventForm;
  return <RouteModalShell at={paths.event(code, "", "editar")}><Form id={id} /></RouteModalShell>;
}
