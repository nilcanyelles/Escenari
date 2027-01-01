import Link from "next/link";
import Icon from "@/components/Icon";
import { paths } from "@/lib/paths";

/** El que surt en una adreça que no existeix, o que qui mira no pot veure. */
export default function NotHere() {
  return (
    <div className="es es-missing">
      <Icon name="search" size={34} />
      <h1>Aquí no hi ha res</h1>
      <p>Pot ser que l&apos;enllaç ja no valgui o que no en tinguis permís.</p>
      <Link href={paths.entry} prefetch={false} className="es-btn lilac"><Icon name="home" size={17} />Ves a l&apos;Inici</Link>
    </div>
  );
}
