"use client";

import { useEffect, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import FormationCallup from "@/components/FormationCallup";
import FormationSelect from "@/components/FormationSelect";
import Icon, { type IconName } from "@/components/Icon";
import SubstituteBox from "@/components/SubstituteBox";
import VerifiedTick from "@/components/VerifiedTick";
import { PersonSheet, type PersonInstrument } from "@/components/CallupRow";
import { Box, KeyEdit } from "@/components/event/EventInfo";
import { holdable, useHoldAction, type EventCtx } from "@/components/event/EventScreen";
import { changeCallupAction, setPersonCallupAction } from "@/app/(app)/concerts/actions";
import { saveGigFormationAction } from "@/app/(app)/grup/formation-actions";
import { publishBackupRequestAction, setBackupRequestStatusAction } from "@/app/(app)/grup/actions";
import { applyCallup, callupCount, markedOf, playsAt, slotPeople, type CallupChange, type CallupState } from "@/lib/callup";
import { outOfCallup } from "@/lib/event-screen";
import type { FormationDraft } from "@/lib/formations";
import { unavailText } from "@/lib/format";
import { useIsomorphicLayoutEffect } from "@/lib/layout-effect";
import { compactNames } from "@/lib/names";
import { instrumentIconFor, instrumentsFor, personPhotoDataUri, splitInstruments } from "@/lib/tags";
import { normalize } from "@/lib/text";
import type { Formation, Person } from "@/lib/types";

const FormationEditor = dynamic(() => import("@/components/FormationEditor"));

// Convocatòria: qui ocupa cada plaça, què ha respost cadascú i el crew. Qui pot
// editar esdeveniments ho canvia tot des d'aquí; la resta, només ho mira i hi
// posa la seva resposta. El rellotge de qui encara no ha respost només surt a la
// formació; a les files, no.

const SAYS: Record<string, { pill: string; icon: IconName; text: string; many: string }> = {
  yes: { pill: "ok", icon: "check", text: "Disponible", many: "disponibles" }, wait: { pill: "wait", icon: "clock-hands", text: "Pendent", many: "pendents" }, no: { pill: "no", icon: "x", text: "No disponible", many: "no disponibles" },
};
const same = (a: string, b: string) => normalize(a) === normalize(b);
type Cover = { substitutes: Record<string, string>; confirmed: Record<string, boolean> };

export default function EventCallup({ ctx }: { ctx: EventCtx }) {
  const { data, attendance, answer, busy, fail, done, saved: offline } = ctx, { concert: c, band, me, can, base } = data;
  const router = useRouter(), bolo = (c.kind || "bolo") === "bolo", edit = can.events;
  const members = band?.members || [], crew = band?.crew || [], backups = band?.backups || [];
  const [open, setOpen] = useState<string | null>(null); // de qui s'ha obert el panell
  const [showOut, setShowOut] = useState(false);
  const [side, setSide] = useState<"music" | "crew">(ctx.landing === "assistencia/crew" ? "crew" : "music"); // als assajos i la resta: quina de les dues llistes es mira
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

  useHoldAction(ctx, "formacio", makes ? () => { const f = formations.find((x) => x.id === state.formationId); if (f) setEditing({ f }); } : null);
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

  async function saveFormation(f: FormationDraft, only: boolean) {
    const r = await saveGigFormationAction(c.id, f, only);
    if ("error" in r) { fail(r.error); router.refresh(); return; }
    setJustSaved({ ...f, id: r.id, bandId: c.bandId, preferred: f.preferred && !only });
    setState(r.callup);
    done(only ? "Desada només per a aquest bolo." : "Formació desada.");
    router.refresh();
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

  function row(m: Person) {
    // Als assajos i la resta, tot el que toca cadascú, només amb les icones. Als bolos, escrit: el que hi toca aquell dia.
    const plays = bolo || crew.includes(m) ? [] : playsAt(m, slots, assignments, c.personRoles);
    const name = m.name, said = attendance[name], st = said === "yes" || said === "no" ? said : "wait", s = SAYS[st], mine = !!me && same(name, me), gone = isOut(name);
    const sub = st === "no" ? cover.substitutes[name] : "", photo = data.photos[normalize(name)];
    const who = (<>
      <img className="es-av" src={photo ? `/api/file/${photo}` : personPhotoDataUri(name)} alt="" />
      <span className="t"><b>{name}{mine && " (tu)"}{linked.has(normalize(name)) && <VerifiedTick size={13} />}</b>{plays.length ? <span className="es-plays">{plays.map((x) => <img key={x} src={instrumentIconFor(x)} alt={x} title={x} />)}</span> : <small>{does(m)}</small>}
        {sub && <em>{`Hi va ${sub}${cover.confirmed[name] ? "" : ", per confirmar"}`}</em>}{edit && !gone && data.unavail[name] && <em>{unavailText(data.unavail[name])}</em>}</span>
    </>);
    return (
      <div key={name} className={"es-row" + (mine ? " me-r" : "") + (gone ? " gone" : "")}>
        {edit ? <button type="button" className="es-who-b" data-through="" aria-haspopup="dialog" aria-label={`${name}, més opcions`} onClick={() => setOpen(name)}>{who}</button> : <div className="es-who-b">{who}</div>}
        {gone ? edit && <button type="button" className="es-btn sm" title={`${!bolo && crew.includes(m) ? "Convoca" : "Torna"} ${name}${!bolo && crew.includes(m) ? "" : " a la convocatòria"}`} onClick={() => void change({ back: name })}><Icon name={!bolo && crew.includes(m) ? "plus" : "refresh"} size={15} />{!bolo && crew.includes(m) ? "Convoca" : "Torna-l'hi"}</button>
          : edit || (mine && !offline && c.date >= data.today) ? (
            <span className="es-tc" role="group" aria-label={`Resposta de ${name}`} data-help={mine ? undefined : "esdeveniment-resposta"}>
              {st === "wait" && <span className="sr-only">Pendent de respondre</span>}
              <button type="button" className="y" disabled={!!busy} aria-pressed={st === "yes"} aria-label={`${name}, disponible`} title="Disponible" onClick={() => answer(name, st === "yes" ? null : "yes")}><Icon name="check" size={18} /></button>
              <button type="button" className="n" disabled={!!busy} aria-pressed={st === "no"} aria-label={`${name}, no disponible`} title="No disponible" onClick={() => answer(name, st === "no" ? null : "no")}><Icon name="x" size={18} /></button>
            </span>
          ) : <span className={"es-pill " + s.pill}>{st !== "wait" && <Icon name={s.icon} size={13} />}{s.text}</span>}
      </div>
    );
  }

  const placed = slotPeople(slots, assignments), at = (m: Person) => { const i = placed.findIndex((p) => same(p.name, m.name)); return i < 0 ? 999 : i; };
  const here = members.filter((m) => !isOut(m.name)).sort((a, b) => at(a) - at(b)), tech = crew.filter((m) => !isOut(m.name)), gone = [...members, ...crew.filter((x) => !members.some((m) => same(m.name, x.name)))].filter((m) => isOut(m.name));
  // Qui té plaça sense ser del grup.
  const guests = placed.filter((p) => ![...members, ...crew].some((m) => same(m.name, p.name)));
  const count = callupCount(band, attendance, bolo ? state.excluded : out, slots, assignments);
  const legend = ["yes", "wait", "no"].map((k) => ({ k, n: [...here, ...tech].filter((m) => { const a = attendance[m.name]; return (a === "yes" || a === "no" ? a : "wait") === k; }).length })).filter((x) => x.n);

  // Fora dels bolos, músics i crew van en dues pestanyes; des de la de crew s'hi convoca qui no hi és.
  const split = !bolo && (edit ? crew.length > 0 : tech.length > 0), music = !split || side === "music", staff = !split || side === "crew";
  const away = split ? gone.filter((m) => crew.includes(m) === staff) : gone;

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
  const pick = <FormationSelect value={state.formationId || ""} formations={formations} onChange={(id) => { if ((id || null) !== state.formationId) void change({ formation: id || null }); }} onNew={makes ? () => setEditing({ f: null }) : undefined} />;
  const stage: ReactNode = bolo && (formation ? (
    <FormationCallup head={pick} holdEdit onEdit={makes ? () => setEditing({ f: formation }) : undefined} formation={formation} assignments={assignments} members={members} crew={crew.map((m) => ({ ...m, role: crewDoes(m) }))} backups={backups}
      attendance={attendance} substitutes={cover.substitutes} substituteConfirmed={cover.confirmed} isOut={isOut} shortName={shortName} counts={count} readOnly={!edit} me={me}
      onAssign={put} onFill={fill} onCrew={setOpen} onBack={(name) => void change({ back: name })} onCover={(name, sub) => void setSub(name, sub)}
      cover={(name) => { const m = members.find((x) => same(x.name, name)); return m && attendance[m.name] === "no" ? coverBox(m.name, false) : null; }} />
  ) : edit && formations.length > 0 ? <Box icon="rows" title="Formació" hold={holdable(ctx, "assistencia/formacio")}><p className="es-text">Tria&apos;n una i assigna qui ocupa cada plaça.</p>{pick}</Box>
    : makes ? <button type="button" className="es-fill" data-help="bolo-formacio-crea" onClick={() => setEditing({ f: null })}><Icon name="plus" size={17} />Crea una formació</button> : null);

  return (<>
    <div className={stage ? "es-cols conv" : "es-stack"}>
      {stage && <div className={"es-stack" + (edit ? "" : " es-stay")}><div data-part="assistencia/formacio" data-hold={formation ? holdable(ctx, "assistencia/formacio", makes ? "formacio" : undefined)["data-hold"] : undefined}>{stage}</div></div>}
      <div className="es-stack">
        {/* Com als bolos, amb quants han dit que sí; penja de la pestanya de convocatòria. */}
        {split && (
          <div className="fm-seg es-hang" role="group" aria-label="Qui es mira">
            <button type="button" aria-pressed={music} onClick={() => setSide("music")}>Músics <small>{count.music.yes}/{count.music.total}</small></button>
            <button type="button" aria-pressed={staff} data-help="esdeveniment-crew" onClick={() => setSide("crew")}>Crew <small>{count.crew.yes}/{count.crew.total}</small></button>
          </div>
        )}
        {!formation && legend.length > 0 && <div className="es-legend">{legend.map(({ k, n }) => <span key={k} className={"st-" + k}>{k !== "wait" && <Icon name={SAYS[k].icon} size={14} />}{n} {n === 1 ? SAYS[k].text.toLowerCase() : SAYS[k].many}</span>)}</div>}
        {music && (here.length > 0 || guests.length > 0) && (
          <Box icon="music" title="Músics" end={split ? undefined : `${count.music.yes}/${count.music.total}`} hold={holdable(ctx, "assistencia/musics")} keyEdit={<KeyEdit ctx={ctx} at="assistencia/musics" what="els músics" />}>
            {here.map(row)}
            {guests.map((g) => <div key={g.name + g.instrument} className="es-row"><img className="es-av" src={personPhotoDataUri(g.name)} alt="" /><div className="t"><b>{g.name}</b><small>{g.instrument}, suplent</small></div></div>)}
          </Box>
        )}
        {staff && tech.length > 0 && <Box icon="headphones" title="Crew" end={split ? undefined : `${count.crew.yes}/${count.crew.total}`} hold={holdable(ctx, "assistencia/crew")} keyEdit={<KeyEdit ctx={ctx} at="assistencia/crew" what="la crew" />}>{tech.map(row)}</Box>}
        {split && staff && edit && away.length > 0 && <Box icon="userplus" title="Convoca algú de la crew" hold={holdable(ctx, "assistencia/crew")}>{away.map(row)}</Box>}
        {edit && away.length > 0 && !(split && staff) && (
          <Box icon="user" title="Fora de la convocatòria" end={away.length} hold={holdable(ctx, "assistencia/musics")}>
            {showOut && away.map(row)}
            <button type="button" className="es-more" aria-expanded={showOut} onClick={() => setShowOut(!showOut)}><Icon name="next" size={16} />{showOut ? "Amaga'ls" : "Mostra'ls"}</button>
          </Box>
        )}
      </div>
    </div>
    {editing && band && <FormationEditor band={band} formation={editing.f} onSave={saveFormation} onClose={() => setEditing(null)} />}
    {person && (
      <PersonSheet name={person.name} role={does(person)} out={isOut(person.name)} instruments={spots} formation={!isCrew && formation ? formation.name : undefined}
        onInstrument={seat} onToggleOut={() => void change(isOut(person.name) ? { back: person.name } : { out: person.name })} onClose={() => setOpen(null)}>
        {!isOut(person.name) && attendance[person.name] === "no" && coverBox(person.name, true)}
      </PersonSheet>
    )}
  </>);
}
