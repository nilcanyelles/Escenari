import Icon, { type IconName } from "@/components/Icon";
import { crewRoleIconKey, CrewRoleSvg } from "@/lib/crewRoles";
import { instrumentIconFor } from "@/lib/tags";

/** Els càrrecs de sempre d'una agència, amb la seva icona. */
export const JOBS: [string, IconName][] = [["Mànager", "star"], ["Booking", "calendar"], ["Producció", "sliders"], ["Comunicació", "megaphone"], ["Administració", "receipt"]];
export const JobFace = ({ job }: { job?: string }) => <Icon name={JOBS.find(([name]) => name === job)?.[1] || "user"} size={22} />;

/** La cara d'algú que encara no té foto: l'instrument, la funció de crew o, si «job», el càrrec a l'agència. */
export default function Face({ what, crew, job }: { what?: string; crew?: boolean; job?: boolean }) {
  if (job) return <JobFace job={what} />;
  if (crew) return <CrewRoleSvg icon={crewRoleIconKey(what || "")} size={23} />;
  return what ? <img src={instrumentIconFor(what)} alt="" /> : <Icon name="user" size={22} />;
}
