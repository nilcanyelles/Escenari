import { notFound, redirect } from "next/navigation";
import { GroupPlace, type Search } from "../../place";
import { paths, placeIn } from "@/lib/paths";
import { titleOf } from "@/lib/titles";

type Props = { params: Promise<{ part?: string[] }>; searchParams: Search };
const at = async (params: Props["params"]) => [paths.home("config"), ...((await params).part || [])].join("/");

export const generateMetadata = async ({ params }: Props) => ({ title: titleOf(await at(params)) || undefined });

const To = ({ href }: { href: string }) => redirect(href);

// La configuració del grup i les seves pantalles. L'agència en té dues (../layout.tsx); qui pot fer què hi és a Equip.
export default async function SettingsPage({ params, searchParams }: Props) {
  const place = placeIn(await at(params));
  if (!place) notFound();
  return <GroupPlace search={searchParams} agency={place !== "config" && place !== "dades" && <To href={paths.home(place === "permisos" ? "equip" : "config")} />} />;
}
