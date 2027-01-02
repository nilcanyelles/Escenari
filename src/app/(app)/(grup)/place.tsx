import type { ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import OpenGroup from "@/components/shell/OpenGroup";
import { requireAccount } from "@/lib/current-user";
import { hasAgency, scopeHere } from "@/lib/my-groups-data";
import { ALL, paths, withParams } from "@/lib/paths";

export type Search = Promise<Record<string, string | undefined>>;

/** El que fa la pàgina de cada adreça del grup (la pantalla és a layout.tsx): obrir el que diu l'enllaç
 * (?grup=). Sense cap grup triat, qui té agència hi veu la seva («agency»); a la resta, «Tots els grups»
 * no té Inici: porta a «without» amb el que dugués (?ajuda=, ?contacte=). */
export async function GroupPlace({ search, agency = null, without = paths.events }: { search: Search; agency?: ReactNode; without?: string }) {
  const profile = await requireAccount(), { groups, bandId } = await scopeHere(profile), { grup: asked, ...rest } = await search;
  if (asked === ALL ? !hasAgency(profile) : asked && !groups.some((g) => g.id === asked)) notFound();
  if (asked === ALL && bandId) return <OpenGroup id="" />;
  if (asked && asked !== ALL && asked !== bandId) return <OpenGroup id={asked} />;
  if (bandId) return null;
  if (!hasAgency(profile)) redirect(withParams(without, rest));
  return <><OpenGroup id="" shown />{agency}</>;
}
