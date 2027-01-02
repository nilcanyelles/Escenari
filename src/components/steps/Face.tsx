import Icon, { type IconName } from "@/components/Icon";
import { crewRoleIconKey, CrewRoleSvg } from "@/lib/crewRoles";
import { instrumentIconFor, splitInstruments } from "@/lib/tags";

// Els càrrecs d'agència que es triaven abans i no són funcions de crew: qui ja en té algun el conserva, amb la seva icona.
const OLD_JOBS: Record<string, IconName> = { Booking: "calendar", "Producció": "sliders", "Comunicació": "megaphone", "Administració": "receipt" };
/** El que fa algú a l'agència: la icona de la primera funció. */
export function JobFace({ job }: { job?: string }) {
  const first = splitInstruments(job || "")[0];
  return first && !OLD_JOBS[first] ? <CrewRoleSvg icon={crewRoleIconKey(first)} size={22} /> : <Icon name={OLD_JOBS[first] || "user"} size={22} />;
}

/** La cara d'algú que encara no té foto: l'instrument, la funció de crew o, si «job», el que fa a l'agència. */
export default function Face({ what, crew, job }: { what?: string; crew?: boolean; job?: boolean }) {
  if (job || (crew && what && OLD_JOBS[what])) return <JobFace job={what} />;
  if (crew) return <CrewRoleSvg icon={crewRoleIconKey(what || "")} size={23} />;
  return what ? <img src={instrumentIconFor(what)} alt="" /> : <Icon name="user" size={22} />;
}
