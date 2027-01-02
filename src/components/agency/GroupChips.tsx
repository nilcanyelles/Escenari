"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { GroupFace } from "@/components/shell/GroupPicker";
import { withParams } from "@/lib/paths";

export type OneGroup = { id: string; name: string; logo?: string; color1?: string };
export const Face = ({ g }: { g: OneGroup }) => <GroupFace group={{ id: g.id, name: g.name, logo: g.logo || "", color1: g.color1 || "", area: "manager", mine: false, does: [], sections: [] }} />;

/** El filtre per grup viu a l'adreça (?filtre=). «pick» el posa de seguida, sense esperar-la. */
export function useGroupFilter(groups: { id: string }[]): [string, (id: string) => void] {
  const asked = useSearchParams().get("filtre") || "", [now, setNow] = useState<string | null>(null), value = now ?? asked;
  useEffect(() => setNow(null), [asked]);
  const pick = (id: string) => {
    flushSync(() => setNow(id));
    window.history.replaceState(window.history.state, "", withParams(window.location.pathname, id ? { filtre: id } : {}));
  };
  return [groups.some((g) => g.id === value) ? value : "", pick];
}

/** De quin grup: «Tots» i el logo de cadascun; el que està triat, amb el nom. */
export default function GroupChips({ groups, value, onPick }: { groups: OneGroup[]; value: string; onPick: (id: string) => void }) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = row.current, on = el?.querySelector<HTMLElement>("[aria-pressed=true]"); if (el && on) el.scrollTo({ left: on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2 }); }, [value]);
  if (!groups.length) return null;
  return (
    <div ref={row} className="ag-chips" role="group" aria-label="De quin grup" data-help="agencia-filtre">
      <button type="button" aria-pressed={!value} onClick={() => onPick("")}>Tots</button>
      {groups.map((g) => <button key={g.id} type="button" aria-pressed={value === g.id} aria-label={g.name} title={g.name} onClick={() => onPick(value === g.id ? "" : g.id)}><Face g={g} />{value === g.id && <b>{g.name}</b>}</button>)}
    </div>
  );
}

/** Quins grups porta algú: tots o els que es triïn. */
export function GroupsFor({ groups, all, ids, onChange }: { groups: OneGroup[]; all: boolean; ids: string[]; onChange: (all: boolean, ids: string[]) => void }) {
  return (
    <div className="stp-chips" role="group" aria-label="Quins grups porta">
      <button type="button" className="stp-chip bare" aria-pressed={all} onClick={() => onChange(!all, [])}>Tots els grups</button>
      {groups.map((g) => { const on = !all && ids.includes(g.id); return <button key={g.id} type="button" className="stp-chip" aria-pressed={on} onClick={() => onChange(false, all ? [g.id] : on ? ids.filter((x) => x !== g.id) : [...ids, g.id])}><Face g={g} />{g.name}</button>; })}
    </div>
  );
}
