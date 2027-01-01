"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { CallupRows, CallupTabs, callupPeople, callupPick, callupSide, type CallupPerson, type CallupSide } from "@/components/CallupList";
import FormationCallup, { type StageGrab } from "@/components/FormationCallup";
import FormationSelect from "@/components/FormationSelect";
import Icon, { type IconName } from "@/components/Icon";
import SubstituteBox from "@/components/SubstituteBox";
import { PersonSheet, type PersonInstrument } from "@/components/CallupRow";
import { Box, KeyEdit } from "@/components/event/EventInfo";
import { editable, useEditAction, type EventCtx } from "@/components/event/EventScreen";
import { changeCallupAction, setPersonCallupAction } from "@/app/(app)/concerts/actions";
import { saveGigFormationAction } from "@/app/(app)/grup/formation-actions";
import { publishBackupRequestAction, setBackupRequestStatusAction } from "@/app/(app)/grup/actions";
import { applyCallup, callupCount, markedOf, playsAt, type CallupChange, type CallupState } from "@/lib/callup";
import { outOfCallup } from "@/lib/event-screen";
import type { FormationDraft } from "@/lib/formations";
import { unavailText } from "@/lib/format";
import { useIsomorphicLayoutEffect } from "@/lib/layout-effect";
import { compactNames } from "@/lib/names";
import { instrumentsFor, splitInstruments } from "@/lib/tags";
import { normalize } from "@/lib/text";
import type { Formation, Person } from "@/lib/types";

const FormationEditor = dynamic(() => import("@/components/FormationEditor"));

// Convocatòria: qui ocupa cada plaça, què ha respost cadascú i el crew. Qui pot
// editar esdeveniments ho canvia tot des d'aquí; la resta, només ho mira i hi
// posa la seva resposta. La formació ensenya les places; la gent, cadascú un sol cop, és
// a la llista (components/CallupList), la mateixa que al formulari.

const SAYS: Record<string, { icon: IconName; text: string; many: string }> = {
  yes: { icon: "check", text: "disponible", many: "disponibles" }, wait: { icon: "clock", text: "per confirmar", many: "per confirmar" }, no: { icon: "x", text: "no disponible", many: "no disponibles" },
};
const same = (a: string, b: string) => normalize(a) === normalize(b);
type Cover = { substitutes: Record<string, string>; confirmed: Record<string, boolean> };

export default function EventCallup({ ctx }: { ctx: EventCtx }) {
  const { data, attendance, answer, busy, fail, done, saved: offline } = ctx, { concert: c, band, me, can, base } = data;
  const router = useRouter(), bolo = (c.kind || "bolo") === "bolo", edit = can.events;
  const members = band?.members || [], crew = band?.crew || [], backups = band?.backups || [];
  const [open, setOpen] = useState<string | null>(null); // de qui s'ha obert el panell
  const [side, setSide] = useState<CallupSide>(ctx.landing === "assistencia/crew" ? "crew" : "music"); // quina de les dues pestanyes es mira
  const [slot, setSlot] = useState<string | null>(null), grab = useRef<StageGrab | null>(null); // la plaça triada a la formació
  // L'editor de formacions: la triada o una de nova. La que s'acaba de desar es té aquí fins que arriba del servidor.
  const [editing, setEditing] = useState<{ f: Formation | null } | null>(null), [justSaved, setJustSaved] = useState<Formation | null>(null);
  const formations = justSaved ? [...data.formations.filter((f) => f.id !== justSaved.id), justSaved] : data.formations;
  const makes = edit && can.members && !!band;
  useIsomorphicLayoutEffect(() => { if (ctx.landing === "assistencia/crew") setSide("crew"); else if (ctx.landing === "assistencia/musics") setSide("music"); }, [ctx.landing]);

  // El que hi ha desat; en tocar una cosa es veu a l'acte i, si no s'ha pogut desar, torna enrere.
  const saved: CallupState = { formationId: bolo ? c.formationId || null : null, assignments: c.formationAssignments || {}, excluded: c.convocatoriaExcluded || {} };
  const [state, setState] = useState(saved);
  const [cover, setCover] = useState<Cover>({ substitutes: c.substitutes || {}, confirmed: c.substituteConfirmed || {} });
  const [invited, setInvited] = useState(c.invited || []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setJustSaved(null); setState(saved); setCover({ substitutes: c.substitutes || {}, confirmed: c.substituteConfirmed || {} }); setInvited(c.invited || []); }, [c]);

  useEditAction(ctx, "formacio", makes ? () => { const f = formations.find((x) => x.id === state.formationId); if (f) setEditing({ f }); } : null);
  const slotsOf = (id: string) => formations.find((f) => f.id === id)?.slots;
  const formation = formations.find((f) => f.id === state.formationId) || null, slots = formation?.slots, assignments = state.assignments;
  const out = outOfCallup({ ...c, invited, convocatoriaExcluded: state.excluded, formationAssignments: assignments }, band, slots), isOut = (name: string) => !!out[name];
  const shortName = compactNames([...members, ...crew].map((p) => p.name));
  const linked = new Set(data.linked.map(normalize));

  async function change(what: CallupChange) {
    const next = applyCallup(band, slotsOf, state, what);
    if ("error" in next) { fail(next.error); return; }
    const before = state, wasInvited = invited;
    setState(next);
    if ("back" in what && invited.length && !invited.some((n) => same(n, what.back))) setInvited([...invited, what.back]);
    const r = await changeCallupAction(c.id, what).catch(() => ({ error: "No s'ha pogut desar. Torna-ho a provar." }));
    if (r.error) { setState(before); setInvited(wasInvited); fail(r.error); }
    router.refresh();
  }
  const put = (next: Record<string, string>) => {
    const places = (slots || []).filter((s) => !same(next[s.id] || "", assignments[s.id] || "")).map((s) => ({ slot: s.id, was: assignments[s.id] || "", name: next[s.id] || "" }));
    if (places.length) void change({ places });
  };
  // Les places buides, amb qui ha dit que sí i toca aquell instrument.
  const fill = () => {
    const next = { ...assignments }, used = new Set(Object.values(next).filter(Boolean).map(normalize));
    let n = 0;
    (slots || []).forEach((s) => {
      const p = next[s.id] ? null : members.find((m) => attendance[m.name] === "yes" && !used.has(normalize(m.name)) && instrumentsFor(m).some((i) => same(i, s.instrument)));
      if (p) { next[s.id] = p.name; used.add(normalize(p.name)); n++; }
    });
    if (n) put(next);
    return n;
  };
  async function setSub(name: string, substitute?: string, confirmed?: boolean) {
    const before = cover, substitutes = { ...cover.substitutes }, ok = { ...cover.confirmed };
    if (substitute !== undefined) { if (substitute) substitutes[name] = substitute; else delete substitutes[name]; delete ok[name]; }
    if (confirmed !== undefined) ok[name] = confirmed;
    setCover({ substitutes, confirmed: ok });
    try { await setPersonCallupAction(c.id, name, { substitute, confirmed }); router.refresh(); } catch { setCover(before); fail("No s'ha pogut desar el suplent. Torna-ho a provar."); }
  }

  async function saveFormation(f: FormationDraft, only: boolean): Promise<string> {
    const r = await saveGigFormationAction(c.id, f, only);
    if ("error" in r) { fail(r.error); router.refresh(); return r.id; } // la formació sí que s'ha desat
    setJustSaved({ ...f, id: r.id, bandId: c.bandId, preferred: f.preferred && !only });
    setState(r.callup);
    done(only ? "Desada només per a aquest bolo." : "Formació desada.");
    router.refresh();
    return r.id;
  }

  const crewDoes = (m: Person) => markedOf(m.name, splitInstruments(m.role), c.personRoles).join(", ") || m.role || "";
  const does = (m: Person) => crew.includes(m) ? crewDoes(m) : playsAt(m, slots, assignments, c.personRoles).join(", ") || m.role || "";
  const request = (name: string) => data.requests.find((r) => r.memberName === name && r.status !== "cancel·lada");

  // Qui cobreix algú que no pot venir.
  function coverBox(name: string, assign: boolean) {
    const m = members.find((x) => x.name === name), p = m || crew.find((x) => x.name === name);
    if (!p) return null;
    const what = splitInstruments(does(p)), fits = (b: (typeof backups)[number]) => [...(b.instruments || []), ...splitInstruments(b.role || "")].some((x) => what.some((y) => same(x, y))), first = backups.filter(fits);
    return (
      <SubstituteBox key={name} name={name} assign={assign} sub={cover.substitutes[name] || ""} confirmed={!!cover.confirmed[name]} req={request(name)}
        backups={[...first, ...backups.filter((b) => !fits(b))]} instruments={first.length} onSub={(sub) => void setSub(name, sub)} onConfirm={() => void setSub(name, undefined, !cover.confirmed[name])}
        onPublish={can.admin ? async () => { await publishBackupRequestAction({ bandId: c.bandId, concertId: c.id, memberName: name, ...(m ? { instruments: what } : { role: what.join(", ") }), note: "" }).catch(() => fail("No s'ha pogut publicar la cerca. Torna-ho a provar.")); router.refresh(); } : undefined}
        onAccepted={() => router.refresh()} onWithdraw={async () => { await setBackupRequestStatusAction(request(name)!.id, "cancel·lada").catch(() => fail("No s'ha pogut retirar la cerca. Torna-ho a provar.")); router.refresh(); }} />
    );
  }

  const all = callupPeople({ members, crew, slots, assignments, excluded: state.excluded, attendance, roles: c.personRoles, isOut, substitutes: cover.substitutes, confirmed: cover.confirmed,
    requests: edit ? data.requests : [], unavail: edit ? data.unavail : {}, photos: data.photos, account: (name) => (linked.has(normalize(name)) ? "Té compte d'Escenari vinculat" : undefined), me });
  // Qui no està convocat només el veu qui el pot convocar.
  const seen = (list: CallupPerson[]) => (edit ? list : list.filter((p) => p.said !== "out")), people = { music: seen(all.music), crew: seen(all.crew) };
  const count = callupCount(band, attendance, bolo ? state.excluded : out, slots, assignments), every = [...people.music, ...people.crew].filter((p) => !p.guest);
  const legend = ["yes", "wait", "no"].map((k) => ({ k, n: every.filter((p) => p.said === k).length })).filter((x) => x.n);
  const split = people.music.length > 0 && people.crew.length > 0, on = callupSide(people, side);
  const look = (k: CallupSide) => { setSlot(null); setSide(k); };

  const person = open ? members.find((m) => m.name === open) || crew.find((m) => m.name === open) : undefined, isCrew = !!person && !members.includes(person);
  const spots: PersonInstrument[] = !person || isCrew ? [] : instrumentsFor(person).filter((i) => !slots || slots.some((s) => same(s.instrument, i))).map((name) => {
    const of = (slots || []).filter((s) => same(s.instrument, name));
    return { name, slot: of.some((s) => same(assignments[s.id] || "", person.name)) ? "mine" : of.some((s) => !assignments[s.id]) ? "open" : "", by: of.map((s) => assignments[s.id]).filter(Boolean).join(", ") };
  });
  const seat = (instrument: string) => {
    if (!person || !slots) return;
    const next = { ...assignments }, of = slots.filter((s) => same(s.instrument, instrument)), mine = of.filter((s) => same(next[s.id] || "", person.name)), free = of.find((s) => !next[s.id]);
    if (mine.length) mine.forEach((s) => delete next[s.id]); else if (free) next[free.id] = person.name;
    put(next);
  };

  if (!members.length && !crew.length) return <p className="es-note">Aquest grup encara no té ningú a l&apos;equip.</p>;
  const choose = <FormationSelect value={state.formationId || ""} formations={formations} onChange={(id) => { if ((id || null) !== state.formationId) void change({ formation: id || null }); }} onNew={makes ? () => setEditing({ f: null }) : undefined} />;
  const stage: ReactNode = bolo && (formation ? (
    <FormationCallup head={choose} tapEdit onEdit={makes ? () => setEditing({ f: formation }) : undefined} formation={formation} assignments={assignments} members={members} crew={crew.map((m) => ({ ...m, role: crewDoes(m) }))} backups={backups}
      attendance={attendance} substitutes={cover.substitutes} substituteConfirmed={cover.confirmed} shortName={shortName} readOnly={!edit} me={me} pick={slot} onPick={(id) => { setSlot(id); if (id) setSide("music"); }} grab={grab}
      onAssign={put} onFill={fill} onCover={(name, sub) => void setSub(name, sub)}
      cover={(name) => { const m = members.find((x) => same(x.name, name)); return m && attendance[m.name] === "no" ? coverBox(m.name, false) : null; }} />
  ) : edit && formations.length > 0 ? <Box icon="rows" title="Formació" zone={editable(ctx, "assistencia/formacio")}><p className="es-text">Tria&apos;n una i assigna qui ocupa cada plaça.</p>{choose}</Box>
    : makes ? <button type="button" className="es-fill" data-help="bolo-formacio-crea" onClick={() => setEditing({ f: null })}><Icon name="plus" size={17} />Crea una formació</button> : null);

  return (<>
    <div className={stage ? "es-cols conv" : "es-stack"}>
      {stage && <div className={"es-stack" + (edit ? "" : " es-stay")}><div data-part="assistencia/formacio" data-edit={formation ? editable(ctx, "assistencia/formacio", makes ? "formacio" : undefined)["data-edit"] : undefined}>{stage}</div></div>}
      <div className="es-stack">
        {split && !bolo && <CallupTabs hang side={on} onSide={look} count={count} people={people} help="esdeveniment-crew" />}
        {!formation && legend.length > 0 && <div className="es-legend">{legend.map(({ k, n }) => <span key={k} className={"st-" + k}><Icon name={SAYS[k].icon} size={14} />{n} {n === 1 ? SAYS[k].text : SAYS[k].many}</span>)}</div>}
        {people[on].length > 0 && (
          <section className="es-box cl-box" aria-label={on === "crew" ? "Crew" : "Músics"} {...editable(ctx, on === "crew" ? "assistencia/crew" : "assistencia/musics")}>
            <KeyEdit ctx={ctx} at={on === "crew" ? "assistencia/crew" : "assistencia/musics"} what={on === "crew" ? "la crew" : "els músics"} />
            {!split ? <h2><Icon name={on === "crew" ? "headphones" : "music"} size={19} />{on === "crew" ? "Crew" : "Músics"}<span className="end">{count[on].yes}/{count[on].total}</span></h2>
              : bolo && <CallupTabs side={on} onSide={look} count={count} people={people} help="esdeveniment-crew" />}
            <CallupRows key={on} people={people[on]} pick={edit && on === "music" ? callupPick(slots, assignments, slot) : null} grab={edit ? grab : undefined} busy={!!busy} help="esdeveniment-resposta"
              mayAnswer={(name) => edit || (!!me && same(name, me) && !offline && c.date >= data.today)} onAnswer={answer}
              onOpen={edit ? setOpen : undefined} onBack={edit ? (name) => void change({ back: name }) : undefined} />
          </section>
        )}
      </div>
    </div>
    {editing && band && <FormationEditor band={band} formation={editing.f} date={c.date} onSave={saveFormation} onClose={() => setEditing(null)} />}
    {person && (
      <PersonSheet name={person.name} role={does(person)} out={isOut(person.name)} instruments={spots} formation={!isCrew && formation ? formation.name : undefined}
        onInstrument={seat} onToggleOut={() => void change(isOut(person.name) ? { back: person.name } : { out: person.name })} onClose={() => setOpen(null)}>
        {!isOut(person.name) && attendance[person.name] === "no" && coverBox(person.name, true)}
      </PersonSheet>
    )}
  </>);
}
