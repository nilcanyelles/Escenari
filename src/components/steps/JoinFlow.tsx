"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { enterGroupAction } from "@/app/(artist)/actions";
import { enterAgencyAction } from "@/app/j/actions";
import { chooseBand } from "@/lib/band-cookie";
import type { AgencyState } from "@/lib/join-agency";
import type { JoinLink, JoinPerson, JoinState } from "@/lib/join-band";
import { placeOf, type Place } from "@/lib/logo";
import { paths } from "@/lib/paths";
import { of } from "@/lib/text";
import Icon from "@/components/Icon";
import Face from "./Face";
import { PersonRow } from "./PeopleStep";
import StepScreen, { StepAsk, StepError, StepGo, StepLogo } from "./StepScreen";

// Els enllaços d'invitació, a un grup o a una agència: qui els obre amb el compte obert hi entra sol, i només es
// pregunta quan no està clar qui és. Entrar-hi ho fa aquesta pantalla i no la pàgina: WhatsApp la carrega per
// ensenyar-ne la previsualització, i el navegador a vegades la prepara abans que ningú la miri.

export const CREW_KEY = "escenari_crew"; // què ha dit que fa qui s'acaba de donar d'alta com a crew (OnboardingFlow)
type Who = { name: string; does: string[]; crew?: boolean; job?: boolean };
type View =
  | { at: "gone" } | { at: "used" } | { at: "in" } | { at: "enter" } | { at: "name" } | { at: "other"; own: string }
  | { at: "sure"; who: Who } | { at: "who"; people: JoinPerson[] };
type Entered = { ok: true; me: Who | null } | { ok: false; ask: View } | { ok: false; error: string };

/** Una pantalla que només diu una cosa: l'enllaç no val, ja s'ha fet servir… */
export function JoinNote({ place, title, text, children }: { place?: Place; title: string; text?: string; children: ReactNode }) {
  return <StepScreen foot={children}><div className="stp-made mid">{place ? <StepLogo {...place} size={104} /> : <span className="stp-off"><Icon name="link" size={34} /></span>}<StepAsk small>{title}</StepAsk>{text && <p>{text}</p>}</div></StepScreen>;
}

function JoinFlow({ place, me, start, enter, open, opening }: { place: Place; me: string; start: View; enter: (pick?: string | null) => Promise<Entered>; open: () => void; opening: string }) {
  const [view, setView] = useState(start), [done, setDone] = useState<Who | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [pick, setPick] = useState<string | null | undefined>(undefined), [notMe, setNotMe] = useState(false), [name, setName] = useState("");
  const sent = useRef(false), go = useRef(open);
  go.current = open;
  const send = useCallback(async (as?: string | null) => {
    if (sent.current) return;
    sent.current = true; setBusy(true); setError("");
    const res = await enter(as).catch(() => ({ ok: false as const, error: "No s'hi ha pogut entrar." }));
    if (res.ok) { if (res.me) setDone(res.me); else go.current(); return; }
    sent.current = false; setBusy(false);
    if ("ask" in res) setView(res.ask); else setError(res.error);
  }, [enter]);
  // Sense res per preguntar: sol, quan es veu de debò.
  const alone = start.at === "in" || start.at === "enter";
  useEffect(() => {
    if (!alone) return;
    const doc = document as Document & { prerendering?: boolean };
    const run = () => { if (document.visibilityState !== "visible" || doc.prerendering) return; off(); if (start.at === "in") go.current(); else void send(); };
    const off = () => { document.removeEventListener("visibilitychange", run); document.removeEventListener("prerenderingchange", run); };
    document.addEventListener("visibilitychange", run);
    document.addEventListener("prerenderingchange", run);
    run();
    return off;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { if (!done) return; const t = window.setTimeout(() => go.current(), 1800); return () => window.clearTimeout(t); }, [done]);

  const home = <StepGo soft onClick={() => window.location.assign(paths.entry)}>Obre Escenari</StepGo>;
  const logo = <StepLogo {...place} size={88} />;
  if (done) return (
    <StepScreen>
      <div className="stp-made mid in" role="status">
        <StepLogo {...place} size={132} done />
        <StepAsk>Ja hi ets!</StepAsk>
        <p>{place.name}</p>
        <span className="stp-me"><Face what={done.does[0]} crew={done.crew} job={done.job} /><span>{[`${done.name} (tu)`, done.does.join(", ")].filter(Boolean).join(" · ")}</span></span>
        <span className="stp-load" aria-hidden="true"><i /></span><small>{opening}</small>
      </div>
    </StepScreen>
  );
  if (view.at === "gone") return <JoinNote title="Aquest enllaç ja no val" text="Demana'n un de nou a qui te l'ha passat.">{home}</JoinNote>;
  if (view.at === "used") return <JoinNote place={place} title="Aquesta invitació ja s'ha fet servir" text={`Si no has estat tu, demana'n una de nova a ${place.name}.`}>{home}</JoinNote>;
  if (view.at === "other") return <JoinNote place={place} title={`Ja ets ${of(view.own)}`} text="Un compte només pot ser d'una agència.">{home}</JoinNote>;
  if (view.at === "in" || view.at === "enter") return error
    ? <JoinNote place={place} title={error}><StepGo onClick={() => void send()}>Torna-hi</StepGo>{home}</JoinNote>
    : <StepScreen><div className="stp-made mid" role="status"><StepLogo {...place} size={132} /><StepAsk small>{place.name}</StepAsk><span className="stp-wait big" aria-label="Entrant" /></div></StepScreen>;
  if (view.at === "sure" && notMe) return <JoinNote place={place} title={`Aquest enllaç és ${of(view.who.name)}`} text={`Demana el teu a ${place.name}.`}>{home}<StepGo soft onClick={() => setNotMe(false)}>Torna enrere</StepGo></JoinNote>;
  if (view.at === "sure") return (
    <StepScreen foot={<>{error && <StepError>{error}</StepError>}<StepGo busy={busy} onClick={() => void send(view.who.name)}>Soc jo</StepGo><StepGo soft disabled={busy} onClick={() => setNotMe(true)}>No soc jo</StepGo></>}>
      <div className="stp-made">{logo}<StepAsk>Ets {view.who.name}?</StepAsk><p>{place.name}</p></div>
      <div className="stp-list"><PersonRow face={<Face what={view.who.does[0]} crew={view.who.crew} job={view.who.job} />} name={view.who.name} does={view.who.does.join(", ")} /></div>
      {me && <p className="stp-hint">A Escenari et diràs així, i no {me}.</p>}
    </StepScreen>
  );
  if (view.at === "name") return (
    <StepScreen foot={<>{error && <StepError>{error}</StepError>}<StepGo busy={busy} disabled={!name.trim()} onClick={() => void send(name)}>Entra</StepGo></>}>
      <div className="stp-made">{logo}<StepAsk>Com et dius?</StepAsk></div>
      <label className="stp-name"><input aria-label="El teu nom" placeholder="Nom i cognoms" value={name} autoComplete="name" autoCapitalize="words" maxLength={80} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && name.trim()) void send(name); }} /></label>
    </StepScreen>
  );
  return (
    <StepScreen foot={<>{error && <StepError>{error}</StepError>}<StepGo busy={busy} disabled={pick === undefined} onClick={() => void send(pick)}>{pick === null ? "Entra al grup" : "Soc jo"}</StepGo></>}>
      <div className="stp-made">{logo}<StepAsk>Quin ets?</StepAsk><p>{place.name}</p></div>
      <div className="stp-list">
        {view.people.map((p) => p.taken
          ? <PersonRow key={p.name} off face={<Face what={p.does[0]} crew={p.crew} />} name={p.name} does={p.does.join(", ")} tag={<em>Ja hi és</em>} />
          : <PersonRow key={p.name} face={<Face what={p.does[0]} crew={p.crew} />} name={p.name} does={p.does.join(", ")} on={pick === p.name} onClick={() => setPick(p.name)} tag={pick === p.name && <Icon name="check" size={20} />} />)}
        <button type="button" className="stp-row none" aria-pressed={pick === null} onClick={() => setPick(null)}><span className="stp-face"><Icon name="userplus" size={22} /></span><span className="stp-who"><b>No hi surto</b></span>{pick === null && <Icon name="check" size={20} />}</button>
      </div>
      {me && pick && pick !== me && <p className="stp-hint">A Escenari et diràs {pick}, i no {me}.</p>}
    </StepScreen>
  );
}

const person = (p: JoinPerson): Who => ({ name: p.name, does: p.does, crew: p.crew });
const groupView = (s: JoinState): View => s.at === "sure" ? { at: "sure", who: person(s.person) } : s.at === "who" ? { at: "who", people: s.people } : { at: s.at };

/** L'enllaç d'un grup, amb el compte obert. El que passa en obrir-lo es decideix un sol cop: entrar-hi torna a demanar la pàgina. */
export function JoinGroupFlow({ link, state: now, me }: { link: JoinLink; state: JoinState; me: string }) {
  const router = useRouter(), [state] = useState(now), group = state.at === "gone" ? null : state.group;
  const enter = useCallback(async (pick?: string | null): Promise<Entered> => {
    let roles: string[] = [];
    try { roles = JSON.parse(sessionStorage.getItem(CREW_KEY) || "[]"); } catch { /* sense, entra amb el que digui el compte */ }
    const res = await enterGroupAction(link, pick, roles);
    if (!res.ok) return "ask" in res ? { ok: false, ask: groupView(res.ask) } : res;
    try { sessionStorage.removeItem(CREW_KEY); } catch { /* tant és */ }
    return { ok: true, me: res.me && person(res.me) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <JoinFlow place={group ? placeOf(group) : { name: "", logo: "" }} me={me} start={groupView(state)} enter={enter} opening="Obrint el grup…"
    open={() => { if (group) chooseBand(group.id); router.replace(paths.home()); router.refresh(); }} />;
}

const agencyView = (s: AgencyState): View => s.at === "sure" ? { at: "sure", who: { name: s.name, does: [s.role], job: true } } : s.at === "other" ? { at: "other", own: s.own } : { at: s.at };
/** El d'una agència. En entrar-hi canvia tot el que es pot fer a l'app: s'obre de cap i de nou. */
export function JoinAgencyFlow({ token, state: now }: { token: string; state: AgencyState }) {
  const [state] = useState(now), agency = state.at === "gone" ? null : state.agency;
  const enter = useCallback(async (pick?: string | null): Promise<Entered> => {
    const res = await enterAgencyAction(token, pick || undefined);
    if (!res.ok) return "ask" in res ? { ok: false, ask: agencyView(res.ask) } : res;
    return { ok: true, me: res.me && { name: res.me.name, does: [res.me.role], job: true } };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <JoinFlow place={{ name: agency?.name || "", logo: agency?.logo || "" }} me="" start={agencyView(state)} enter={enter} opening="Obrint l'agència…" open={() => window.location.replace(paths.agency())} />;
}
