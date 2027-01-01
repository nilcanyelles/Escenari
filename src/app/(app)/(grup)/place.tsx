import { notFound, redirect } from "next/navigation";
import OpenGroup from "@/components/shell/OpenGroup";
import { requireAccount } from "@/lib/current-user";
import { scopeHere } from "@/lib/my-groups-data";
import { paths, withParams } from "@/lib/paths";

export type Search = Promise<Record<string, string | undefined>>;

/** El que fa la pàgina de cada adreça del grup (la pantalla és a layout.tsx): obrir el que diu l'enllaç
 * (?grup=) i, sense cap grup triat, portar a «without» amb la resta del que dugués (?ajuda=, ?contacte=):
 * «Tots els grups» no té Inici, s'obre a Esdeveniments. */
export async function GroupPlace({ search, without = paths.events }: { search: Search; without?: string }) {
  const { groups, bandId } = await scopeHere(await requireAccount()), { grup: asked, ...rest } = await search;
  if (asked && !groups.some((g) => g.id === asked)) notFound();
  if (asked && asked !== bandId) return <OpenGroup id={asked} />;
  if (!bandId) redirect(withParams(without, rest));
  return null;
}
