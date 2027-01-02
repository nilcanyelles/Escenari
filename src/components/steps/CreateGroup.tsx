"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useContext, useRef, useState, type ReactNode } from "react";
import { createGroupAction } from "@/app/(app)/agencia/actions";
import { createGroupAsMusicianAction } from "@/app/(artist)/actions";
import BandColors from "@/components/BandColors";
import Icon from "@/components/Icon";
import { MeName } from "@/components/MeName";
import { useSaveQuestion } from "@/components/useSaveQuestion";
import { chooseBand } from "@/lib/band-cookie";
import { COLOR_PAIRS, type Pair } from "@/lib/band-colors";
import type { CreateGroupResult } from "@/lib/group-create";
import { fitLogo, type LogoBack } from "@/lib/logo-fit";
import { useGoBack } from "@/lib/leave-question";
import { paths } from "@/lib/paths";
import { readImage } from "@/lib/read-image";
import { of } from "@/lib/text";
import { Does } from "./Choices";
import Face from "./Face";
import PeopleStep, { PersonRow, twiceIn, withDraft } from "./PeopleStep";
import ShareLink from "./ShareLink";
import StepScreen, { PickLogo, StepAsk, StepError, StepGo, StepLogo } from "./StepScreen";

type Somebody = { name: string; music: string[]; roles: string[] };
type Logo = { url: string; aspect: string; file?: File; back?: LogoBack; keep?: boolean };
const NOBODY: Somebody = { name: "", music: [], roles: [] };
/** La cara d'algú: el primer instrument o, si no en toca cap, la primera funció. */
const faceOf = (p: Somebody) => <Face what={p.music[0] || p.roles[0]} crew={!p.music.length && p.roles.length > 0} />;
const says = (p: Somebody) => [...p.music, ...p.roles].join(", ");

// Crear un grup, una pregunta a cada pantalla: com es diu, què hi fas i qui més hi ha; i, un cop creat, l'enllaç
// per convidar-los. No es crea res fins a l'últim pas, i un sol cop. «agency»: el crea qui porta una agència, i a dins
// seu, amb les funcions que hi té («jobs») ja triades; si no, el porta ell mateix. «onClose», com es tanca si és a sobre d'una altra finestra. «children»: el que surt a dalt de tot del primer pas (les invitacions pendents).
export default function CreateGroup({ agency = false, jobs = ["Mànager"], self: known, initialName = "", look, offerAgency = false, hint = false, onClose, closeLabel, children }: {
  agency?: boolean; jobs?: string[]; self?: { name: string; instruments: string[] }; initialName?: string; look?: "home"; offerAgency?: boolean; hint?: boolean;
  onClose?: () => void; closeLabel?: string; children?: ReactNode;
}) {
  const router = useRouter(), sending = useRef(false), myName = useContext(MeName), self = known || { name: myName, instruments: [] };
  const [at, setAt] = useState(0), [busy, setBusy] = useState(false), [error, setError] = useState(""), [made, setMade] = useState<CreateGroupResult | null>(null), [to, setTo] = useState<number | null>(null);
  const [name, setName] = useState(initialName), [logo, setLogo] = useState<Logo>({ url: "", aspect: "" }), [colors, setColors] = useState<Pair>(COLOR_PAIRS[0].pair), [badLogo, setBadLogo] = useState(false);
  const [mine, setMine] = useState<Somebody>({ name: self.name, music: agency ? [] : self.instruments, roles: agency ? jobs : [] }), [people, setPeople] = useState<Somebody[]>([]), [draft, setDraft] = useState<Somebody>(NOBODY);
  const all = withDraft(people, draft), group = name.trim();

  async function create(): Promise<boolean> {
    if (sending.current) return false;
    const twice = twiceIn([self.name, ...all.map((p) => p.name)]);
    if (!group || twice) { setAt(group ? 2 : 0); setError(twice && `Hi ha dues persones que es diuen ${twice}.`); return false; }
    sending.current = true; setBusy(true); setError("");
    const input = { name: group, logo: logo.url, logoAspect: logo.aspect, color1: colors[0], color2: colors[1], city: "", tags: [], people: all.map((p) => ({ name: p.name, kind: p.roles.length && !p.music.length ? "crew" as const : "musician" as const, instruments: p.music, role: p.roles.join(", "), email: "" })) };
    try {
      const res = agency ? await createGroupAction(input, { instruments: mine.music, roles: mine.roles }) : await createGroupAsMusicianAction(input, mine.music, mine.roles);
      setPeople(all); setDraft(NOBODY); setMade(res);
      router.refresh(); // que el selector de dalt ja el tingui
    } catch {
      sending.current = false; setAt(2); setError("No s'ha pogut crear. No has perdut res.");
    }
    setBusy(false);
    return false; // encara no se surt: falta convidar la gent
  }
  const dirty = !made && (group !== initialName.trim() || !!logo.url || colors !== COLOR_PAIRS[0].pair || at > 0);
  const stepBack = () => { if (!busy && at > 0) setAt(at - 1); return busy || at > 0; };
  const { leave, dialog } = useSaveQuestion({ dirty, saving: busy, onSave: create, close: onClose, back: stepBack, make: { ask: "Crear el grup?", yes: "Crea'l" } });
  const back = useGoBack(agency ? paths.groups : undefined), out = () => leave(back);

  const lastLogo = useRef(0);
  function pickLogo(file: File, keep = false) {
    const n = ++lastLogo.current;
    setBadLogo(false);
    fitLogo(file, keep).then((x) => readImage(x.file, (url) => { if (n === lastLogo.current) setLogo({ url, aspect: x.aspect, file, back: x.back, keep }); }), () => { if (n === lastLogo.current) setBadLogo(true); });
  }
  function open() {
    chooseBand(made!.bandId);
    router.replace(paths.home());
    router.refresh();
  }

  if (made) {
    const who = to === null ? null : people[to];
    const url = who ? made.invites.find((i) => i.name === who.name)?.url || made.url : made.url;
    return (
      <StepScreen foot={<>
        <ShareLink title={who ? `L'enllaç ${of(who.name.split(" ")[0])}` : "Un enllaç per a tothom"} url={url} text={`Uneix-te a ${group} a Escenari`} />
        {onClose && closeLabel ? <StepGo onClick={onClose}>{closeLabel}</StepGo> : <StepGo icon="next" onClick={open}>Obre el grup</StepGo>}
      </>}>
        <div className="stp-made"><StepLogo logo={logo.url} name={group} colors={colors} size={88} /><StepAsk small>{group} ja és a Escenari</StepAsk></div>
        <div className="stp-list">
          {people.map((p, i) => <PersonRow key={i} face={faceOf(p)} name={p.name} does={says(p)} on={to === i} onClick={() => setTo(to === i ? null : i)} tag={<em>{to === i ? "El seu enllaç" : "Convida'l"}</em>} />)}
        </div>
      </StepScreen>
    );
  }
  return (
    <StepScreen at={at} look={look} busy={busy} onBack={at > 0 ? stepBack : look === "home" ? undefined : out} foot={<>
      {at === 0 && !group && hint && <p className="stp-hint"><Icon name="link" size={17} />Si t&apos;han convidat, obre l&apos;enllaç que t&apos;han passat.</p>}
      {at === 0 && !group && offerAgency && <Link className="stp-agency" href={paths.newAgency} data-help="agencia-nova"><Icon name="building" size={18} />Crea una agència</Link>}
      {error && <StepError>{error}</StepError>}
      {at === 0 && <StepGo disabled={!group} onClick={() => setAt(1)} help="music-grup-crea">Continua</StepGo>}
      {at === 1 && <StepGo onClick={() => setAt(2)} help="music-grup-crea">Continua</StepGo>}
      {at === 2 && <StepGo busy={busy} onClick={() => void create()} help="grup-nou-crea">{busy ? "Creant el grup…" : error ? "Torna-hi" : "Crea el grup"}</StepGo>}
    </>}>
      {at === 0 && <>
        {children}
        <StepAsk>Com es diu el grup?</StepAsk>
        <label className="stp-name" data-help="grup-nou-nom"><input aria-label="Nom del grup" placeholder="Nom del grup" value={name} autoComplete="off" autoCapitalize="sentences" enterKeyHint="next" maxLength={80}
          onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && group) setAt(1); }} /></label>
        <PickLogo logo={logo.url} name={name} colors={colors} onPick={(file) => pickLogo(file)} />
        {logo.file && logo.back === "flat" && <div className="stp-seg mid" role="group" aria-label="El fons del logo">
          {([[false, "Retalla el fons"], [true, "Amb el fons"]] as const).map(([keep, label]) => <button key={label} type="button" aria-pressed={!!logo.keep === keep} onClick={() => pickLogo(logo.file!, keep)}>{label}</button>)}
        </div>}
        {logo.file && logo.back === "busy" && <p className="stp-hint">Aquest fons no es pot retallar: no és d&apos;un sol color.</p>}
        {badLogo && <p className="stp-note" role="alert">Aquesta imatge no es pot obrir. Prova-ho amb una altra.</p>}
        <BandColors pairsOnly colors={colors} logo={logo.url || undefined} onChange={setColors} />
      </>}
      {at === 1 && <>
        <StepAsk>Què hi fas?</StepAsk>
        <div className="stp-card">
          <PersonRow face={faceOf(mine)} name={`${self.name} (tu)`} />
          <Does title="Què hi fas" help="grup-nou-jo" music={mine.music} roles={mine.roles} onMusic={(music) => setMine((m) => ({ ...m, music }))} onRoles={(roles) => setMine((m) => ({ ...m, roles }))} />
        </div>
      </>}
      {at === 2 && <>
        <StepAsk>Qui més hi ha?</StepAsk>
        <PeopleStep placeholder="Nom de qui hi falta" people={people} draft={draft} blank={NOBODY} mine={self.name} help="grup-nou-persona" onPeople={(next) => { setPeople(next); setError(""); }} onDraft={setDraft}
          me={<PersonRow face={faceOf(mine)} name={`${self.name} (tu)`} does={says(mine)} onClick={() => setAt(1)} tag={<Icon name="pencil" size={17} />} />}
          face={faceOf} says={says}
          choose={(p, set) => <Does title={p.name.trim() || undefined} help="grup-nou-que-fa" music={p.music} roles={p.roles} onMusic={(music) => set({ ...p, music })} onRoles={(roles) => set({ ...p, roles })} />} />
      </>}
      {dialog}
    </StepScreen>
  );
}
