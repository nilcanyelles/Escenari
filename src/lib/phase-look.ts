import type { IconName } from "@/components/Icon";
import { mealOf } from "./meals";
import { normalize } from "./text";

// La icona i el color de cada fase. Els noms són lliures: es mira per on comencen
// o què hi diu, i els que no es coneixen porten una icona general.
export type PhaseLook = { icon: IconName; hue: number };
const LOOKS: [RegExp, IconName, number][] = [
  [/^(viatge de )?tornada|^tornem|^cap a casa/, "home", 240],
  [/^(viatge|sortida|sortim|anada|trajecte|trasllat|desplacament|furgo)/, "van", 240],
  [/^(apat|berenar|vermut|catering|menjar|refrigeri|brindis|cafe)\b/, "utensils", 40],
  [/^(des)?munta|^(des)?carreg|^recolli/, "box", 75],
  [/^prov(a|es)\b|\bproves? de (so|llums)|sound ?check|line ?check/, "sliders", 155],
  [/\bdj\b|^(musica|ball|festa)\b/, "music", 330],
  [/^assaig|^escalfa|^afina/, "music", 155],
  [/^(reunio|trobada|punt de trobada|convocatoria)\b/, "users", 70],
  [/^(premsa|entrevist|roda de premsa)/, "megaphone", 10],
  [/^(foto|video|gravacio|sessio de fotos)/, "camera", 10],
  [/^(obertura|obrim|portes)\b/, "ticket", 330],
  [/^(check|hotel|allotjament|dormir)/, "sleep", 265],
  [/^arriba/, "pin", 200],
  [/concert|actuacio|\bbolo\b|espectacle|cercavila|cantada|\bshow\b|^(set|passi|bis)\b/, "mic", 290],
];
export function phaseLook(name: string): PhaseLook {
  const key = normalize(name).trim(), hit = mealOf(name) ? undefined : LOOKS.find(([is]) => is.test(key));
  return mealOf(name) ? { icon: "utensils", hue: 40 } : hit ? { icon: hit[1], hue: hit[2] } : { icon: "clock", hue: 230 };
}
