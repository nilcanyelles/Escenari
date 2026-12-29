import Link from "next/link";
import Icon from "@/components/Icon";
import RouteModalShell from "@/components/RouteModalShell";
import EventScreen from "@/components/event/EventScreen";
import { ForgetEvents, KeepEvent } from "@/components/event/SavedEvents";
import OpenGroup from "@/components/shell/OpenGroup";
import { getEventData } from "@/lib/event-data";
import { ownGroup, toEventArea } from "@/lib/my-groups-data";

// La pantalla d'un esdeveniment, com a pàgina. «modal»: oberta des d'una altra
// pantalla de l'app, per sobre seu (tornar la deixa tal com estava); si no,
// s'hi ha entrat per un enllaç o s'ha tornat a carregar.
export default async function EventPage({ id, base, modal = false }: { id: string; base: "" | "/artista"; modal?: boolean }) {
  const data = await getEventData(id, base);
  if (!data && base && !modal) await toEventArea(id, "artist");
  const mine = !modal && data ? await ownGroup(data.concert.bandId) : ""; // un suplent pot no ser-ne
  const list = `${base}/concerts`;
  const screen = data ? <><EventScreen data={data} modal={modal} /><KeepEvent data={data} /></> : <><Missing list={list} /><ForgetEvents id={id} /></>;
  return modal ? <RouteModalShell at={`${list}/${id}`}>{screen}</RouteModalShell>
    : <>{mine && <OpenGroup id={mine} keepAll />}<div className="route-modal-overlay"><div className="route-modal-panel">{screen}</div></div></>;
}

function Missing({ list }: { list: string }) {
  return (
    <div className="es es-missing">
      <Icon name="calendar" size={34} />
      <h1>No trobem aquest esdeveniment</h1>
      <Link href={list} className="es-btn lilac"><Icon name="back" size={17} />Ves als esdeveniments</Link>
    </div>
  );
}
