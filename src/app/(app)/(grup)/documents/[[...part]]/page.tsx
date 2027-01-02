import { notFound } from "next/navigation";
import { GroupPlace, type Search } from "../../place";
import AgencyContacts from "@/app/(app)/agencia/Contacts";
import { paths, placeIn } from "@/lib/paths";
import { titleOf } from "@/lib/titles";

type Props = { params: Promise<{ part?: string[] }>; searchParams: Search };
const at = async (params: Props["params"]) => [paths.home("recursos"), ...((await params).part || [])].join("/");

export const generateMetadata = async ({ params }: Props) => ({ title: titleOf(await at(params)) || undefined });

// Documents i el que té a dins: els riders, els vehicles, els contactes o una carpeta del grup. Els de l'agència, a ../layout.tsx.
export default async function DocumentsPage({ params, searchParams }: Props) {
  const place = placeIn(await at(params));
  if (!place) notFound();
  const people = place === "contactes"; // no són de cap grup: sense cap de triat, hi surten tots
  return <GroupPlace search={searchParams} agency={people && <AgencyContacts />} without={people ? paths.contacts() : undefined} />;
}
