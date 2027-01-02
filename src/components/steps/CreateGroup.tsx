"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useContext, useRef, useState, type ReactNode } from "react";
import { createGroupAction } from "@/app/(app)/agencia/actions";
import { createGroupAsMusicianAction } from "@/app/(artist)/actions";
import BandColors from "@/components/BandColors";
import Icon from "@/components/Icon";
import InstrumentSheet from "@/components/InstrumentSheet";
import { MeName } from "@/components/MeName";
import { useSaveQuestion } from "@/components/useSaveQuestion";
import { chooseBand } from "@/lib/band-cookie";
import { COLOR_PAIRS, type Pair } from "@/lib/band-colors";
import type { CreateGroupResult } from "@/lib/group-create";
import { fitLogo } from "@/lib/logo-fit";
import { useGoBack } from "@/lib/leave-question";
import { paths } from "@/lib/paths";
import { readImage } from "@/lib/read-image";
import { normalize, of } from "@/lib/text";
import { DoesChips } from "./Choices";
import Face from "./Face";
import PeopleStep, { PersonRow, twiceIn, withDraft } from "./PeopleStep";
import ShareLink from "./ShareLink";
import StepScreen, { PickLogo, StepAsk, StepError, StepGo, StepLogo } from "./StepScreen";

type Somebody = { name: string; crew: boolean; music: string[]; roles: string[] };
const NOBODY: Somebody = { name: "", crew: false, music: [], roles: [] };
const does = (p: Somebody) => (p.crew ? p.roles : p.music);

// Crear un grup, una pregunta a cada pantalla: com es diu, què hi toques i qui més hi ha; i, un cop creat, l'enllaç
// per convidar-los. No es crea res fins a l'últim pas, i un sol cop. «agency»: el crea qui porta una agència, i a dins
// seu; si no, el porta ell mateix. «onClose», com es tanca si és a sobre d'una altra finestra. «children»: el que surt a dalt de tot del primer pas (les invitacions pendents).
export default function CreateGroup({ agency = false, self: known, initialName = "", look, offerAgency = false, hint = false, onClose, closeLabel, children }: {
  agency?: boolean; self?: { name: string; instruments: string[] }; initialName?: string; look?: "home"; offerAgency?: boolean; hint?: boolean;
  onClose?: () => void; closeLabel?: string; children?: ReactNode;
}) {
  const router = useRouter(), sending = useRef(false), myName = useContext(MeName), self = known || { name: myName, instruments: [] };
  const [at, setAt] = useState(0), [busy, setBusy] = useState(false), [error, setError] = useState(""), [made, setMade] = useState<CreateGroupResult | null>(null), [to, setTo] = useState<number | null>(null);
  const [name, setName] = useState(initialName), [logo, setLogo] = useState({ url: "", aspect: "" }), [colors, setColors] = useState<Pair>(COLOR_PAIRS[0].pair), [badLogo, setBadLogo] = useState(false);
  const [mine, setMine] = useState<string[]>(agency ? [] : self.instruments), [people, setPeople] = useState<Somebody[]>([]), [draft, setDraft] = useState<Somebody>(NOBODY);
  const all = withDraft(people, draft), group = name.trim();

  async function create(): Promise<boolean> {
    if (sending.current) return false;
    const twice = twiceIn([...(agency && !mine.length ? [] : [self.name]), ...all.map((p) => p.name)]);
    if (!group || twice) { setAt(group ? 2 : 0); setError(twice && `Hi ha dues persones que es diuen ${twice}.`); return false; }
    sending.current = true; setBusy(true); setError("");
    const input = { name: group, logo: logo.url, logoAspect: logo.aspect, color1: colors[0], color2: colors[1], city: "", tags: [], people: all.map((p) => ({ name: p.name, kind: p.crew ? "crew" as const : "musician" as const, instruments: p.crew ? [] : p.music, role: p.crew ? p.roles.join(", ") : "", email: "" })) };
    try {
      const res = agency ? await createGroupAction(input, mine.length ? { instruments: mine } : null) : await createGroupAsMusicianAction(input, mine);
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

  function pickLogo(file: File) {
    setBadLogo(false);
    fitLogo(file).then((x) => readImage(x.file, (url) => setLogo({ url, aspect: x.aspect })), () => setBadLogo(true));
  }
  function open() {
    chooseBand(made!.bandId);
    router.replace(paths.home());
    router.refresh();
  }

  if (made) {
    const who = to === null ? null : people[to];
    const url = who ? made.invites.find((i) => i.name === who.name && i.asCrew === who.crew)?.url || made.url : made.url;
    return (
      <StepScreen foot={<>
        <ShareLink title={who ? `L'enllaç ${of(who.name.split(" ")[0])}` : "Un enllaç per a tothom"} url={url} text={`Uneix-te a ${group} a Escenari`} />
        {onClose && closeLabel ? <StepGo onClick={onClose}>{closeLabel}</StepGo> : <StepGo icon="next" onClick={open}>Obre el grup</StepGo>}
      </>}>
        <div className="stp-made"><StepLogo logo={logo.url} name={group} colors={colors} size={88} /><StepAsk small>{group} ja és a Escenari</StepAsk></div>
        <div className="stp-list">
          {people.map((p, i) => <PersonRow key={i} face={<Face what={does(p)[0]} crew={p.crew} />} name={p.name} does={does(p).join(", ")} on={to === i} onClick={() => setTo(to === i ? null : i)} tag={<em>{to === i ? "El seu enllaç" : "Convida'l"}</em>} />)}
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
      {at === 1 && <StepGo onClick={() => setAt(2)} help="music-grup-crea">{agency && !mine.length ? "No hi toco" : "Continua"}</StepGo>}
      {at === 2 && <StepGo busy={busy} onClick={() => void create()} help="grup-nou-crea">{busy ? "Creant el grup…" : error ? "Torna-hi" : "Crea el grup"}</StepGo>}
    </>}>
      {at === 0 && <>
        {children}
        <StepAsk>Com es diu el grup?</StepAsk>
        <label className="stp-name" data-help="grup-nou-nom"><input aria-label="Nom del grup" placeholder="Nom del grup" value={name} autoComplete="off" autoCapitalize="sentences" enterKeyHint="next" maxLength={80}
          onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && group) setAt(1); }} /></label>
        <PickLogo logo={logo.url} name={name} colors={colors} onPick={pickLogo} />
        {badLogo && <p className="stp-note" role="alert">Aquesta imatge no es pot obrir. Prova-ho amb una altra.</p>}
        <BandColors pairsOnly colors={colors} logo={logo.url || undefined} onChange={setColors} />
      </>}
      {at === 1 && <>
        <StepAsk>Què hi toques?</StepAsk>
        <InstrumentSheet inline picked={mine} first={self.instruments} onPick={(x) => setMine(mine.some((m) => normalize(m) === normalize(x)) ? mine.filter((m) => normalize(m) !== normalize(x)) : [...mine, x])} />
      </>}
      {at === 2 && <>
        <StepAsk>Qui més hi ha?</StepAsk>
        <PeopleStep placeholder="Nom de qui hi falta" people={people} draft={draft} blank={NOBODY} mine={agency && !mine.length ? "" : self.name} help="grup-nou-persona" onPeople={(next) => { setPeople(next); setError(""); }} onDraft={setDraft}
          me={(!agency || mine.length > 0) && <PersonRow face={<Face what={mine[0]} />} name={`${self.name} (tu)`} does={mine.join(", ")} onClick={() => setAt(1)} tag={<Icon name="pencil" size={17} />} />}
          face={(p) => <Face what={does(p)[0]} crew={p.crew} />} says={(p) => does(p).join(", ") || (p.crew ? "Crew" : "Músic")}
          choose={(p, set) => <>
            <div className="stp-seg" role="group" aria-label="Músic o crew">
              {([[false, "Músic"], [true, "Crew"]] as const).map(([crew, label]) => <button key={label} type="button" aria-pressed={p.crew === crew} onClick={() => set({ ...p, crew })}>{label}</button>)}
            </div>
            <DoesChips key={p.crew ? "crew" : "music"} crew={p.crew} value={does(p)} title={p.name.trim() || undefined} used={people.filter((x) => x.crew === p.crew).flatMap(does)} onChange={(next) => set(p.crew ? { ...p, roles: next } : { ...p, music: next })} />
          </>} />
      </>}
      {dialog}
    </StepScreen>
  );
}
