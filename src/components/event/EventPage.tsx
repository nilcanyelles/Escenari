import Link from "next/link";
import Icon from "@/components/Icon";
import RouteModalShell from "@/components/RouteModalShell";
import EventScreen from "@/components/event/EventScreen";
import { ForgetEvents, KeepEvent } from "@/components/event/SavedEvents";
import OpenGroup from "@/components/shell/OpenGroup";
import { getOwnEvent } from "@/lib/event-data";
import { ownGroup } from "@/lib/my-groups-data";
import { paths } from "@/lib/paths";

// La pantalla d'un esdeveniment, com a pàgina. «modal»: oberta des d'una altra
// pantalla de l'app, per sobre seu (tornar la deixa tal com estava); si no,
// s'hi ha entrat per un enllaç o s'ha tornat a carregar.
export default async function EventPage({ id, modal = false }: { id: string; modal?: boolean }) {
  const data = await getOwnEvent(id);
  const mine = !modal && data ? await ownGroup(data.concert.bandId) : ""; // un suplent pot no ser-ne
  const screen = data ? <><EventScreen data={data} modal={modal} /><KeepEvent data={data} /></> : <><Missing /><ForgetEvents id={id} /></>;
  return modal ? <RouteModalShell at={paths.event(id)}>{screen}</RouteModalShell>
    : <>{mine && <OpenGroup id={mine} keepAll />}<div className="route-modal-overlay"><div className="route-modal-panel">{screen}</div></div></>;
}

function Missing() {
  return (
    <div className="es es-missing">
      <Icon name="calendar" size={34} />
      <h1>No trobem aquest esdeveniment</h1>
      <Link href={paths.events} className="es-btn lilac"><Icon name="back" size={17} />Ves als esdeveniments</Link>
    </div>
  );
}
