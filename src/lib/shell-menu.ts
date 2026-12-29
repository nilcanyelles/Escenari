import type { MenuLink } from "@/components/shell/SideMenu";
import type { Profile } from "./current-user";
import { baseOf, type MyGroup } from "./my-groups";
import { allArea } from "./my-groups-data";

/** Els apartats que encara no tenen lloc a la nova estructura, segons el que és cadascú. */
export function menuFor(profile: Profile, groups: MyGroup[], current: string): MenuLink[] {
  const all = allArea(profile), manages = all === "manager", plays = !manages || groups.some((g) => g.mine);
  const out: MenuLink[] = [{ href: baseOf(groups.find((g) => g.id === current)?.area || all) + "/agenda", label: "Calendari", icon: "calendar" }];
  if (manages) out.push({ href: "/agencia", label: "Agència", icon: "building" }, { href: "/suplents", label: "Busca suplents", icon: "search" });
  if (plays) out.push(
    { href: "/artista/biblioteca", label: "Biblioteca de cançons", icon: "music" },
    { href: "/suplencies", label: "Les meves suplències", icon: "swap" },
    { href: "/els-meus-grups", label: "Uneix-te o crea un grup", icon: "plus" },
  );
  return out;
}
