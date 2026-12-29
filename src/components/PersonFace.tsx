import type { CSSProperties } from "react";
import { instrumentIconFor, personPhotoDataUri, personPhotoDataUriColored } from "@/lib/tags";

/** La cara de cadascú: la foto; si no en té, l'instrument que hi fa més (com a la seva fitxa), i si no en toca cap, les
 *  inicials. Les inicials, amb els colors del grup o, si és algú de fora (own=false), amb els seus. */
export default function PersonFace({ name, photo, instrument, c1, c2, own = true }: { name: string; photo?: string; instrument?: string; c1: string; c2: string; own?: boolean }) {
  if (!photo && instrument) return <span className="gs-face inst" style={{ "--c1": c1, "--c2": c2 } as CSSProperties}><img src={instrumentIconFor(instrument)} alt="" /></span>;
  return <img className="gs-face" src={photo ? `/api/file/${photo}` : own ? personPhotoDataUriColored(name, c1, c2) : personPhotoDataUri(name)} alt="" />;
}
