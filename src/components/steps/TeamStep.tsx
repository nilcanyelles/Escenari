"use client";

import type { ReactNode } from "react";
import type { TeamLink, TeamPerson } from "@/lib/agency";
import { splitInstruments } from "@/lib/tags";
import { of } from "@/lib/text";
import { Does } from "./Choices";
import { JobFace } from "./Face";
import PeopleStep, { PersonRow } from "./PeopleStep";
import ShareLink from "./ShareLink";

export const NOBODY: TeamPerson = { name: "", role: "" };

/** Qui més treballa a l'agència: el nom i, a sota, les funcions de cadascú (les mateixes de la crew dels grups). */
export default function TeamStep({ me, mine, people, draft, onPeople, onDraft }: {
  me?: ReactNode; mine: string; people: TeamPerson[]; draft: TeamPerson; onPeople: (next: TeamPerson[]) => void; onDraft: (next: TeamPerson) => void;
}) {
  return (
    <PeopleStep placeholder="Nom de la persona" people={people} draft={draft} blank={NOBODY} mine={mine} me={me} onPeople={onPeople} onDraft={onDraft} help="agencia-convida-nom"
      face={(p) => <JobFace job={p.role} />} says={(p) => p.role} choose={(p, set) => <Does title={p.name.trim() || undefined} roles={splitInstruments(p.role)} onRoles={(roles) => set({ ...p, role: roles.join(", ") })} />} />
  );
}

/** Els convidats: tocant-ne un, a baix hi ha el seu enllaç (TeamShare). */
export const TeamLinks = ({ links, to, onTo }: { links: TeamLink[]; to: number | null; onTo: (next: number | null) => void }) => (
  <div className="stp-list">{links.map((p, i) => <PersonRow key={p.url} face={<JobFace job={p.role} />} name={p.name} does={p.role} on={to === i} onClick={() => onTo(to === i ? null : i)} tag={<em>{to === i ? "El seu enllaç" : "Convida'l"}</em>} />)}</div>
);
export const TeamShare = ({ agency, name, url }: { agency: string; name: string; url: string }) => <ShareLink title={`L'enllaç ${of(name.split(" ")[0])}`} url={url} text={`Entra a ${agency} a Escenari`} />;
