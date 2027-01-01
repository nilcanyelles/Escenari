"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { Band, MemberPerms, Person } from "@/lib/types";
import { memberPerms, PERM_LABELS } from "@/lib/perms";
import { normalize } from "@/lib/text";
import { bandColor, instrumentsFor, personPhotoDataUriColored } from "@/lib/tags";
import { setMemberPermAction } from "@/app/(app)/grup/actions";
import Icon, { type IconName } from "@/components/Icon";
import VerifiedTick from "@/components/VerifiedTick";
import usePhone from "@/components/usePhone";
import { GsEmpty, GsHead } from "@/components/GroupParts";

type Key = keyof MemberPerms;
const LOOK: Partial<Record<Key, { icon: IconName; help?: string }>> = {
  songs: { icon: "music" }, riders: { icon: "sliders" }, setlists: { icon: "mic" }, drive: { icon: "image", help: "Puja fitxers i fa carpetes. Veure-ho, ho veu tothom" }, members: { icon: "userplus" }, removeMembers: { icon: "exit" },
  events: { icon: "calendar", help: "Obre el formulari dels esdeveniments i ho canvia tot, menys els diners" }, seeAllEvents: { icon: "eye" }, contacts: { icon: "phone" }, finances: { icon: "euro", help: "Veu el caixet, les despeses i què cobra cadascú, i hi pot apuntar despeses" },
  admin: { icon: "star", help: "Ho pot fer tot, també canviar els permisos" },
};
const iconOf = (k: Key): IconName => LOOK[k]?.icon || "check";

// El que pot tenir un membre; «Admin», a part, és l'altre rol.
const LOOSE = PERM_LABELS.filter((l) => l.key !== "admin");

// «Membres i permisos», a la configuració: el rol de cada persona (Membre o Admin)
// i, dels membres, què poden fer. A l'ordinador, una graella amb tothom; al mòbil,
// una targeta per persona que s'obre. Tot es desa a l'instant. Només hi entren el
// gestor i els admins (vegeu groupTabs).
export default function GroupPerms({ band, photosByName, linkedNames, isManager, myName }: {
  band: Band;
  photosByName: Record<string, string>;
  linkedNames: Set<string>; // noms normalitzats amb compte vinculat
  isManager: boolean;
  myName: string;
}) {
  const router = useRouter();
  const phone = usePhone();
  const people = useMemo(() => {
    const seen = new Set<string>();
    const out: { p: Person; kind: "member" | "crew" }[] = [];
    band.members.forEach((p) => { const k = normalize(p.name); if (!seen.has(k)) { seen.add(k); out.push({ p, kind: "member" }); } });
    band.crew.forEach((p) => { const k = normalize(p.name); if (!seen.has(k)) { seen.add(k); out.push({ p, kind: "crew" }); } });
    return out;
  }, [band]);
  const [perms, setPerms] = useState<Record<string, MemberPerms>>(() => Object.fromEntries(people.map(({ p }) => [p.name, memberPerms(p)])));
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState("");
  const c1 = band.color1 || bandColor(band.id).color;
  const c2 = band.color2 || bandColor(band.id + "x").color;

  // Un admin (no gestor) pot canviar els dels altres, mai els seus: si es
  // tragués l'Admin sense voler, ja no hi podria tornar a entrar.
  const canEdit = (name: string) => isManager || normalize(name) !== normalize(myName);
  async function toggle(name: string, key: Key) {
    if (!canEdit(name)) return;
    const v = !perms[name]?.[key];
    const put = (on: boolean) => setPerms((prev) => ({ ...prev, [name]: { ...(prev[name] || memberPerms(null)), [key]: on } }));
    put(v);
    setBusy(name + key);
    try {
      await setMemberPermAction(band.id, name, key, v);
      router.refresh();
    } catch (err) {
      put(!v);
      alert(String(err instanceof Error ? err.message : err));
    }
    setBusy(null);
  }
  // "Admin" ho inclou tot: la resta es veuen donats, però no es poden tocar.
  const has = (name: string, k: Key) => !!perms[name]?.admin || !!perms[name]?.[k];

  const PermButton = (name: string, { key, label }: { key: Key; label: string }) => {
    const implied = !!perms[name]?.admin && key !== "admin", on = has(name, key), mine = !canEdit(name);
    return (
      <button
        key={key} type="button" role="switch" aria-checked={on} aria-label={`${label}: ${name}`} className={"pm-btn" + (on ? " on" : "") + (implied ? " implied" : "")}
        disabled={implied || mine || busy === name + key} onClick={() => toggle(name, key)}
        title={implied ? "Inclòs a Admin" : mine ? "No pots canviar els teus propis permisos" : `${label}: ${on ? "toca per treure'l" : "toca per donar-lo"}`}
      >
        {phone && <><Icon name={iconOf(key)} /><span>{label}</span></>}
        <i>{on && <Icon name="check" />}</i>
      </button>
    );
  };
  const RolePick = (name: string) => {
    const admin = !!perms[name]?.admin, mine = !canEdit(name);
    return (
      <div className="pm-role" role="group" aria-label={`Rol de ${name}`}>
        {[false, true].map((a) => (
          <button key={String(a)} type="button" aria-pressed={admin === a} disabled={mine || busy === name + "admin"} title={mine ? "No pots canviar el teu propi rol" : undefined} onClick={() => { if (admin !== a) toggle(name, "admin"); }}>
            {a && <Icon name="star" size={13} />}{a ? "Admin" : "Membre"}
          </button>
        ))}
      </div>
    );
  };
  const who = ({ p, kind }: (typeof people)[number]) => {
    const photoId = photosByName[normalize(p.name)];
    return (
      <>
        <img src={photoId ? `/api/file/${photoId}` : personPhotoDataUriColored(p.name, c1, c2)} alt="" />
        <div className="gs-t">
          <b><span>{p.name}</span>{perms[p.name]?.admin && <Icon name="star" className="gs-star" />}{linkedNames.has(normalize(p.name)) && <VerifiedTick size={12} />}</b>
          <small>{kind === "member" ? instrumentsFor(p).join(" · ") || "Músic" : p.role || "Crew"}</small>
        </div>
      </>
    );
  };

  return (
    <div className="gs">
      <div className="pm-roles">
        <div className="gs-card" style={{ "--hue": 95 } as React.CSSProperties}><span className="gr-ic"><Icon name="star" size={18} /></span><div className="gs-t"><b>Admin</b><small className="gc-wrap">Ho pot fer tot, també aquesta configuració</small></div></div>
        <div className="gs-card" style={{ "--hue": 290 } as React.CSSProperties}><span className="gr-ic"><Icon name="user" size={18} /></span><div className="gs-t"><b>Membre</b><small className="gc-wrap">Només el que li marquis</small></div></div>
      </div>
      <section style={{ "--hue": 290 } as React.CSSProperties}>
        <GsHead title="Què pot fer cadascú" n={people.length} />
        {!people.length ? <GsEmpty icon="lock">Encara no hi ha ningú a l&apos;equip</GsEmpty> : phone ? (
          <div className="gs-list pm-list" data-help="grup-permisos-taula">
            {people.map((x) => {
              const name = x.p.name, isOpen = open === name, given = LOOSE.filter((l) => has(name, l.key));
              return (
                <div key={name} className="gs-card">
                  <button type="button" className="pm-who" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? "" : name)}>
                    {who(x)}
                    <span className="gr-pill">{perms[name]?.admin ? "Admin" : `Membre · ${given.length}`}</span>
                    <svg className="pm-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
                  </button>
                  {isOpen && <>{RolePick(name)}<div className="pm-grid">{LOOSE.map((l) => PermButton(name, l))}</div></>}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="pm-wrap" data-help="grup-permisos-taula">
            <table className="pm-table">
              <thead><tr><th><span className="gs-sr">Persona</span></th><th><Icon name="star" />Rol</th>{LOOSE.map((l) => <th key={l.key} title={LOOK[l.key]?.help}><Icon name={iconOf(l.key)} />{l.label}</th>)}</tr></thead>
              <tbody>
                {people.map((x) => (
                  <tr key={x.p.name}>
                    <th scope="row"><div className="pm-who">{who(x)}</div></th>
                    <td>{RolePick(x.p.name)}</td>
                    {LOOSE.map((l) => <td key={l.key}>{PermButton(x.p.name, l)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
