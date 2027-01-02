"use client";

import { useRef, useState } from "react";
import { createAgencyAction, inviteAgencyTeamAction } from "@/app/(artist)/actions";
import { completeAgencyOnboardingAction } from "@/app/onboarding/actions";
import Icon, { type IconName } from "@/components/Icon";
import UsernameField from "@/components/UsernameField";
import { useSaveQuestion } from "@/components/useSaveQuestion";
import type { TeamLink, TeamPerson } from "@/lib/agency";
import { useGoBack } from "@/lib/leave-question";
import { paths, withParams } from "@/lib/paths";
import { readImage } from "@/lib/read-image";
import { of } from "@/lib/text";
import { JobChips } from "./Choices";
import { JobFace } from "./Face";
import PeopleStep, { PersonRow, twiceIn, withDraft } from "./PeopleStep";
import ShareLink from "./ShareLink";
import StepScreen, { PickLogo, StepAsk, StepError, StepGo, StepLogo } from "./StepScreen";

const NOBODY: TeamPerson = { name: "", role: "" };
const HAS: [IconName, string][] = [["users", "Els grups"], ["receipt", "Factures"], ["phone", "Contactes"]];
const LOST = "No s'ha pogut crear. No has perdut res.";

// Crear una agència, com un grup: com es diu, què hi fas tu i qui més hi treballa. No es crea res fins a l'últim pas.
// «signup»: qui es dona d'alta com a agència; encara no té compte i al segon pas diu qui és. «onBack», on torna el primer pas.
export default function CreateAgency({ me, signup = false, onBack }: { me: string; signup?: boolean; onBack?: () => void }) {
  const sending = useRef(false);
  const [at, setAt] = useState(0), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [name, setName] = useState(""), [logo, setLogo] = useState(""), [badLogo, setBadLogo] = useState(false), [role, setRole] = useState("Mànager");
  const [own, setOwn] = useState({ name: me, username: "", photo: "" }), [userOk, setUserOk] = useState(false);
  const [team, setTeam] = useState<TeamPerson[]>([]), [draft, setDraft] = useState(NOBODY), [asked, setAsked] = useState<TeamPerson[]>([]);
  // Un cop creada: els enllaços fets, els que no s'han pogut fer («left») i si s'hi està convidant algú més.
  const [links, setLinks] = useState<TeamLink[] | null>(null), [left, setLeft] = useState(false), [inviting, setInviting] = useState(false), [to, setTo] = useState<number | null>(null);
  const agency = name.trim(), all = withDraft(team, draft), who = own.name.trim(), known = !signup || (!!who && userOk);

  function everyone(): TeamPerson[] | null {
    const twice = twiceIn([who, ...(links || []).map((x) => x.name), ...all.map((p) => p.name)]);
    setError(twice && `Hi ha dues persones que es diuen ${twice}.`);
    return twice ? null : all;
  }
  async function create(): Promise<boolean> {
    if (sending.current) return false;
    if (!agency || !known) { setAt(agency ? 1 : 0); return false; }
    const people = everyone();
    if (!people) { setAt(2); return false; }
    sending.current = true; setBusy(true);
    const res = await (signup
      ? completeAgencyOnboardingAction({ agencyName: agency, agencyLogo: logo, managerName: who, managerUsername: own.username, managerPhoto: own.photo, managerRole: role.trim(), team: people })
      : createAgencyAction({ name: agency, role: role.trim(), logo, team: people })).catch(() => ({ ok: false as const, error: LOST }));
    if (res.ok) { setLinks(res.invites); setLeft(!!res.failed); setAsked(people); setTeam([]); setDraft(NOBODY); }
    else { sending.current = false; setError(res.error); }
    setBusy(false);
    return false; // encara no se surt: falta convidar la gent
  }
  /** Les invitacions soles: les que no s'havien pogut fer o les d'algú més. L'agència ja hi és. */
  async function invite(people: TeamPerson[]) {
    if (busy || !people.length) return;
    setBusy(true); setError("");
    const made = await inviteAgencyTeamAction(people).catch(() => null);
    if (made) { setLinks([...(links || []), ...made]); setLeft(false); setInviting(false); setTeam([]); setDraft(NOBODY); setTo(null); }
    else setError("No s'han pogut fer els enllaços.");
    setBusy(false);
  }
  const dirty = !links && (!!agency || !!logo || at > 0);
  const stepBack = () => { if (!busy && at > 0) { setError(""); setAt(at - 1); } return busy || at > 0; };
  const { leave, dialog } = useSaveQuestion({ dirty, saving: busy, onSave: create, back: stepBack, make: { ask: "Crear l'agència?", yes: "Crea-la" } });
  const back = useGoBack(), out = onBack || back;
  const pick = (file: File, size: number | undefined, set: (url: string) => void) => { setBadLogo(false); readImage(file, set, size, () => setBadLogo(true)); };
  const people = (
    <PeopleStep placeholder="Nom de la persona" people={team} draft={draft} blank={NOBODY} mine={who} onPeople={(next) => { setTeam(next); setError(""); }} onDraft={setDraft}
      me={!links && <PersonRow face={<JobFace job={role} />} name={`${who} (tu)`} does={role.trim() || "Mànager"} onClick={() => setAt(1)} tag={<Icon name="pencil" size={17} />} />}
      face={(p) => <JobFace job={p.role} />} says={(p) => p.role} choose={(p, set) => <JobChips key={team.length} value={p.role} onChange={(next) => set({ ...p, role: next })} />} />
  );

  if (links && inviting) return (
    <StepScreen onBack={() => { setInviting(false); setError(""); }} busy={busy} foot={<>{error && <StepError>{error}</StepError>}<StepGo busy={busy} disabled={!all.length} onClick={() => { const list = everyone(); if (list) void invite(list); }}>Fes els enllaços</StepGo></>}>
      <StepAsk>Qui més hi treballa?</StepAsk>
      {people}
    </StepScreen>
  );
  if (links) {
    const one = to === null ? null : links[to];
    return (
      <StepScreen foot={<>
        {left && <StepError>No s&apos;han pogut fer els enllaços de l&apos;equip.</StepError>}
        {left && <StepGo busy={busy} onClick={() => void invite(asked)}>Torna-hi</StepGo>}
        {one && <ShareLink title={`L'enllaç ${of(one.name.split(" ")[0])}`} url={one.url} text={`Entra a ${agency} a Escenari`} />}
        {!left && <StepGo soft icon="userplus" onClick={() => setInviting(true)}>Convida algú de l&apos;equip</StepGo>}
        <div className="stp-two">
          <StepGo soft={left} icon="plus" onClick={() => window.location.assign(withParams(paths.agency("grups"), { crea: "1" }))}>Crea el primer grup</StepGo>
          <StepGo soft onClick={() => window.location.assign(paths.agency())}>Obre l&apos;agència</StepGo>
        </div>
      </>}>
        <div className="stp-made"><StepLogo logo={logo} name={name} size={88} /><StepAsk small>{agency} ja és a Escenari</StepAsk></div>
        <div className="stp-list">{links.map((p, i) => <PersonRow key={p.url} face={<JobFace job={p.role} />} name={p.name} does={p.role} on={to === i} onClick={() => setTo(to === i ? null : i)} tag={<em>{to === i ? "El seu enllaç" : "Convida'l"}</em>} />)}</div>
      </StepScreen>
    );
  }
  return (
    <StepScreen at={at} busy={busy} onBack={at > 0 ? stepBack : () => leave(out)} foot={<>
      {error && <StepError>{error}</StepError>}
      {at === 0 && <StepGo disabled={!agency} onClick={() => setAt(1)} help="agencia-nova-segueix">Continua</StepGo>}
      {at === 1 && <StepGo disabled={!known} onClick={() => setAt(2)} help="agencia-nova-segueix">Continua</StepGo>}
      {at === 2 && <StepGo busy={busy} onClick={() => void create()} help="agencia-nova-crea">{busy ? "Creant l'agència…" : error ? "Torna-hi" : "Crea l'agència"}</StepGo>}
    </>}>
      {at === 0 && <>
        <StepAsk>Com es diu l&apos;agència?</StepAsk>
        <label className="stp-name" data-help="agencia-nova-nom"><input aria-label="Nom de l'agència" placeholder="Nom de l'agència" value={name} autoComplete="off" autoCapitalize="words" enterKeyHint="next" maxLength={80}
          onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && agency) setAt(1); }} /></label>
        <PickLogo logo={logo} name={name} size={128} empty={<Icon name="building" size={52} />} onPick={(f) => pick(f, undefined, setLogo)} />
        {badLogo && <p className="stp-note" role="alert">Aquesta imatge no es pot obrir. Prova-ho amb una altra.</p>}
        {!agency && <ul className="stp-has">{HAS.map(([icon, text]) => <li key={text}><span><Icon name={icon} size={22} /></span>{text}</li>)}</ul>}
      </>}
      {at === 1 && <>
        <StepAsk>{signup ? "Qui ets?" : "Què hi fas tu?"}</StepAsk>
        {signup && <div className="stp-self">
          <div className="stp-self-top"><PickLogo photo logo={own.photo} name={own.name} size={76} empty={<Icon name="user" size={34} />} onPick={(f) => pick(f, 512, (photo) => setOwn((o) => ({ ...o, photo })))} />
            <label className="stp-field"><input aria-label="El teu nom" placeholder="Nom i cognoms" value={own.name} autoComplete="name" autoCapitalize="words" maxLength={80} onChange={(e) => setOwn({ ...own, name: e.target.value })} /></label></div>
          {badLogo && <p className="stp-note" role="alert">Aquesta imatge no es pot obrir. Prova-ho amb una altra.</p>}
          <UsernameField value={own.username} onChange={(username) => setOwn((o) => ({ ...o, username }))} fullName={own.name} onReady={setUserOk} />
          <h2>Què hi fas?</h2>
        </div>}
        <JobChips value={role} onChange={setRole} />
      </>}
      {at === 2 && <><StepAsk>Qui més hi treballa?</StepAsk>{people}</>}
      {dialog}
    </StepScreen>
  );
}
