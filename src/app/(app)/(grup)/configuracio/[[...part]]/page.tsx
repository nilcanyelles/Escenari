import { notFound } from "next/navigation";
import { GroupPlace, type Search } from "../../place";
import { paths, placeIn } from "@/lib/paths";
import { titleOf } from "@/lib/titles";

type Props = { params: Promise<{ part?: string[] }>; searchParams: Search };
const at = async (params: Props["params"]) => [paths.home("config"), ...((await params).part || [])].join("/");

export const generateMetadata = async ({ params }: Props) => ({ title: titleOf(await at(params)) || undefined });

// La configuració del grup i les seves pantalles.
export default async function SettingsPage({ params, searchParams }: Props) {
  if (!placeIn(await at(params))) notFound();
  return <GroupPlace search={searchParams} />;
}
