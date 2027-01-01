"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Dropdown from "@/components/Dropdown";
import Icon from "@/components/Icon";
import type { EventCtx } from "@/components/event/EventScreen";
import { setConcertHiddenAction, setConcertStatusAction } from "@/app/(app)/concerts/actions";
import { EVENT_STATUSES } from "@/lib/event-screen";
import { capitalize, statusColors } from "@/lib/format";
import { isHidden } from "@/lib/route-sheet";

// Les dues etiquetes de la capçalera que es canvien tocant-les, per a qui pot editar
// l'esdeveniment. El canvi es veu a l'acte; si no es pot desar, torna enrere i es diu.
function useQuick<T>({ data, fail }: Pick<EventCtx, "data" | "fail">, saved: T, save: (v: T) => Promise<void>): [T, (v: T) => Promise<boolean>, boolean] {
  const router = useRouter(), over = data.concert;
  const [next, setNext] = useState<{ over: unknown; value: T } | null>(null), [busy, setBusy] = useState(false);
  async function put(value: T) {
    if (busy) return false;
    setNext({ over, value }); setBusy(true);
    const ok = await save(value).then(() => true, () => false);
    setBusy(false);
    if (ok) router.refresh(); else { setNext(null); fail("No s'ha pogut desar. Torna-ho a provar."); }
    return ok;
  }
  return [next?.over === over ? next.value : saved, put, busy];
}

/** L'estat: pendent, reservat, confirmat o cancel·lat. */
export function StatusPill({ ctx }: { ctx: EventCtx }) {
  const c = ctx.data.concert, [status, put, busy] = useQuick<string>(ctx, c.status, (v) => setConcertStatusAction(c.id, v)), look = statusColors(status);
  return (
    <span className="es-state" data-help="esdeveniment-estat">
      <Dropdown className="es-pill" title="Canvia l'estat" value={status} style={{ color: look.color, background: look.bg }} disabled={busy} onChange={(e) => { if (e.target.value !== status) void put(e.target.value); }}
        label={<>{status === "confirmat" && <Icon name="check" size={14} />}{capitalize(status)}</>}>
        {EVENT_STATUSES.map((s) => <option key={s} value={s} style={{ color: statusColors(s).color }}>{capitalize(s)}</option>)}
      </Dropdown>
    </span>
  );
}

/** «Publicat» o «Ocult»: si la resta del grup el veu (lib/hidden-events.ts). */
export function ShownPill({ ctx }: { ctx: EventCtx }) {
  const c = ctx.data.concert, [hidden, put, busy] = useQuick(ctx, isHidden(c), (v) => setConcertHiddenAction(c.id, v));
  const flip = async (v: boolean) => { if (await put(v)) ctx.done(v ? "Ocult: el grup no el veu, només qui el pot editar." : "Publicat: el grup ja el veu."); };
  return (
    <button type="button" className={"es-pill es-shown" + (hidden ? "" : " ok")} data-noedit="" data-help="esdeveniment-publicat" disabled={busy} title={hidden ? "Publica'l: el veurà tot el grup" : "Amaga'l a la resta del grup"} onClick={() => void flip(!hidden)}>
      <Icon name={hidden ? "eyeoff" : "eye"} size={14} /><span>{hidden ? "Ocult" : "Publicat"}</span>
    </button>
  );
}
