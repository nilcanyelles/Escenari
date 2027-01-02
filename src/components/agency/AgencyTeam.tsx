"use client";

import { useSearchParams, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { removeAgencyMemberAction, revokeAgencyInvitationAction, setAgencyMemberAction } from "@/app/(app)/agencia/actions";
import { inviteAgencyTeamAction } from "@/app/(artist)/actions";
import ConfirmDialog from "@/components/ConfirmDialog";
import Icon from "@/components/Icon";
import PlanLock from "@/components/PlanLock";
import SaveButton from "@/components/SaveButton";
import Sheet from "@/components/Sheet";
import { InfoButton, type InfoRow } from "@/components/ShareBits";
import { Does } from "@/components/steps/Choices";
import { JobFace } from "@/components/steps/Face";
import { twiceIn, withDraft } from "@/components/steps/PeopleStep";
import StepScreen, { StepAsk, StepError, StepGo } from "@/components/steps/StepScreen";
import TeamStep, { NOBODY, TeamLinks, TeamShare } from "@/components/steps/TeamStep";
import { useSaveQuestion } from "@/components/useSaveQuestion";
import type { AgencyInvitation, AgencyMember, TeamLink, TeamPerson } from "@/lib/agency";
import { useGoBack } from "@/lib/leave-question";
import { paths, withParams } from "@/lib/paths";
import type { BillingInfo } from "@/lib/plans";
import { personPhotoDataUri, splitInstruments } from "@/lib/tags";
import { Face, GroupsFor, type OneGroup } from "./GroupChips";

type Member = AgencyMember & { others?: boolean }; // «others»: també porta grups que qui mira no veu
type Pending = AgencyInvitation & { others?: boolean };
const SHOWN = 4; // els logos que es veuen a la fila

/** Quins grups porta, al final de la fila. */
function Groups({ all, ids, others, groups }: { all: boolean; ids: string[]; others?: boolean; groups: OneGroup[] }) {
  const mine = groups.filter((g) => ids.includes(g.id)), more = mine.length - SHOWN;
  if (all) return <span className="ag-of">Tots els grups</span>;
  if (!mine.length) return <span className="ag-of">{others ? "Altres grups" : "Cap grup"}</span>;
  return <span className="ag-of" role="img" aria-label={mine.map((g) => g.name).join(", ")}>{mine.slice(0, more > 0 ? SHOWN - 1 : SHOWN).map((g) => <Face key={g.id} g={g} />)}{more > 0 && <i>+{more + 1}</i>}</span>;
}
const Switch = ({ on, label, help, disabled, onChange }: { on: boolean; label: string; help?: string; disabled?: boolean; onChange: (v: boolean) => void }) => (
  <button type="button" role="switch" aria-checked={on} className="ag-switch" data-help={help} disabled={disabled} onClick={() => onChange(!on)}><span>{label}</span><i /></button>
);
/** «Admin de l'agència», amb la «i» que diu què pot fer. */
const ADMIN_CAN: InfoRow[] = [
  { icon: "grid", title: "Tots els grups", text: "Els veu tots, en crea i en pot eliminar." },
  { icon: "users", title: "L'equip", text: "Convida gent, la treu i decideix què pot fer cadascú." },
  { icon: "receipt", title: "L'agència", text: "En canvia el nom, el logo i el pla." },
];
const LINK_IS: InfoRow = { icon: "link", title: "L'enllaç és personal", text: "Qui l'obri primer hi entra com a admin: passa'l només a qui toca." };
const AdminSwitch = ({ many = false, invites = false, ...look }: { many?: boolean; invites?: boolean; on: boolean; help?: string; disabled?: boolean; onChange: (v: boolean) => void }) => (
  <div className="ag-switch-info"><Switch label={many ? "Admins de l'agència" : "Admin de l'agència"} {...look} /><InfoButton title="Què pot fer un admin" rows={invites ? [...ADMIN_CAN, LINK_IS] : ADMIN_CAN} /></div>
);

const Part = ({ title, help, children }: { title: string; help?: string; children: ReactNode }) => <section data-help={help}><h4>{title}</h4>{children}</section>;

// L'equip de l'agència: qui hi és i quins grups porta. Tocant algú, el que pot fer; només ho canvia un admin.
export default function AgencyTeam({ agency, me, owner, groups, members, invitations, billing }: {
  agency: string; me: string; owner: boolean; groups: OneGroup[]; members: Member[]; invitations: Pending[]; billing: BillingInfo;
}) {
  const [open, setOpen] = useState(""), [waiting, setWaiting] = useState(""), can = owner && billing.caps.agency;
  const who = members.find((m) => m.clerkUserId === open), sent = invitations.find((i) => i.id === waiting);
  const inviting = useSearchParams().get("convida") === "1" && can; // l'«enrere» ho tanca
  return (
    <div className="glow ag" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="glow-blooms" aria-hidden="true"></div>
      <header className="ag-head"><h1>Equip de l&apos;agència</h1><small>{members.length}</small></header>
      <div className="ag-people" data-help="agencia-equip">
        {members.map((m) => (
          <button key={m.clerkUserId} type="button" aria-haspopup="dialog" onClick={() => setOpen(m.clerkUserId)}>
            <img src={m.photoFileId ? `/api/file/${m.photoFileId}` : personPhotoDataUri(m.name)} alt="" />
            <span className="ag-who"><b>{m.name}{m.clerkUserId === me && " (tu)"}</b><span>{m.agencyRole && <small>{m.agencyRole}</small>}{m.agencyOwner && <em>Admin</em>}</span></span>
            <Groups all={m.agencyOwner || m.viewAllGroups} ids={m.assignedBandIds} others={m.others} groups={groups} />
          </button>
        ))}
        {invitations.map((i) => (
          <button key={i.id} type="button" className="off" aria-haspopup="dialog" onClick={() => setWaiting(i.id)}>
            <span className="ag-face"><JobFace job={i.roleLabel} /></span>
            <span className="ag-who"><b>{i.name || i.email}</b><span>{i.roleLabel && <small>{i.roleLabel}</small>}{i.agencyOwner && <em>Admin</em>}<em className="wait">Convidat</em></span></span>
            <Groups all={i.viewAllGroups} ids={i.assignedBandIds} others={i.others} groups={groups} />
          </button>
        ))}
      </div>
      {owner && <div className="ag-foot">{can
        ? <button type="button" className="ag-new" data-help="agencia-convida" onClick={() => window.history.pushState(null, "", withParams(paths.home("equip"), { convida: "1" }))}><Icon name="userplus" size={18} />Convida algú</button>
        : <PlanLock billing={billing} feature="agency" compact canUpgrade title="Convidar gent a l'agència necessita un pla d'Agència" />}</div>}
      {who && <MemberSheet key={who.clerkUserId} m={who} me={who.clerkUserId === me} edits={owner} groups={groups} onClose={() => setOpen("")} />}
      {sent && <PendingSheet i={sent} agency={agency} edits={owner} groups={groups} onClose={() => setWaiting("")} />}
      {inviting && <Invite agency={agency} groups={groups} here={[...members.map((m) => m.name), ...invitations.map((i) => i.name)]} />}
    </div>
  );
}

// El que pot fer algú de l'agència. Un admin ho pot tot: no cal dir-ne res més.
function MemberSheet({ m, me, edits, groups, onClose }: { m: Member; me: boolean; edits: boolean; groups: OneGroup[]; onClose: () => void }) {
  const router = useRouter(), first = { agencyRole: m.agencyRole, agencyOwner: m.agencyOwner, canCreateGroups: m.canCreateGroups, viewAllGroups: m.viewAllGroups, assignedBandIds: m.assignedBandIds };
  const [now, setNow] = useState(first), [kept, setKept] = useState(first), [busy, setBusy] = useState(false), [error, setError] = useState(""), [out, setOut] = useState(false);
  const put = (p: Partial<typeof first>) => { setError(""); setNow((n) => ({ ...n, ...p })); }, dirty = JSON.stringify(now) !== JSON.stringify(kept);
  async function save(): Promise<boolean> {
    if (busy) return false;
    setBusy(true); setError("");
    const sent = { ...now, agencyRole: now.agencyRole.trim() }, { agencyOwner, ...rest } = sent;
    try { await setAgencyMemberAction(m.clerkUserId, agencyOwner === kept.agencyOwner ? rest : sent); } catch { setError("No s'ha pogut desar. Torna-ho a provar."); setBusy(false); return false; }
    setKept(now); setBusy(false);
    router.refresh();
    return true;
  }
  const { leave, done, dialog } = useSaveQuestion({ dirty, saving: busy, onSave: save, close: onClose });
  async function remove() {
    setBusy(true);
    try { await removeAgencyMemberAction(m.clerkUserId); router.refresh(); done(); } catch { setOut(false); setError("No s'ha pogut treure. Torna-ho a provar."); setBusy(false); }
  }
  return (
    <Sheet alone tall={edits} title={m.name + (me ? " (tu)" : "")} sub={edits ? m.email : m.agencyRole} onClose={() => leave()} action={edits && <SaveButton dirty={dirty} saving={busy} failed={!!error} help="agencia-membre-desa" onSave={() => void save()} />}>
      <div className="me stp-part ag-can">
        {edits ? <>
          <Part title="Què hi fa"><Does title={m.name} roles={splitInstruments(now.agencyRole)} onRoles={(roles) => put({ agencyRole: roles.join(", ") })} /></Part>
          {!now.agencyOwner && <Part title="Quins grups porta" help="agencia-membre-grups">{groups.length ? <GroupsFor groups={groups} all={now.viewAllGroups} ids={now.assignedBandIds} onChange={(viewAllGroups, assignedBandIds) => put({ viewAllGroups, assignedBandIds })} /> : <p>Encara no hi ha grups.</p>}</Part>}
          <div className="ag-switches">
            {!now.agencyOwner && <Switch on={now.canCreateGroups} label="Pot crear grups" help="agencia-membre-crear-grups" onChange={(canCreateGroups) => put({ canCreateGroups })} />}
            <AdminSwitch on={now.agencyOwner} help="agencia-membre-admin" disabled={me} onChange={(agencyOwner) => put({ agencyOwner })} />
          </div>
          {error && <StepError>{error}</StepError>}
          {!me && !kept.agencyOwner && <button type="button" className="ag-out" onClick={() => setOut(true)}><Icon name="exit" size={17} />Treu de l&apos;agència</button>}
        </> : <>
          <Part title="Quins grups porta"><div className="ag-has"><Groups all={m.agencyOwner || m.viewAllGroups} ids={m.assignedBandIds} others={m.others} groups={groups} /></div></Part>
          <p className="ag-may">{m.agencyOwner ? "Admin de l'agència" : m.canCreateGroups ? "Pot crear grups" : "No pot crear grups"}</p>
        </>}
      </div>
      {out && <ConfirmDialog title={`Treure ${m.name}?`} message="Deixarà de veure els grups de l'agència." confirmLabel="Treu" busy={busy} onCancel={() => setOut(false)} onConfirm={() => void remove()} />}
      {dialog}
    </Sheet>
  );
}

// Algú convidat que encara no ha entrat: el seu enllaç, per tornar-l'hi a enviar, i anul·lar-lo.
function PendingSheet({ i, agency, edits, groups, onClose }: { i: Pending; agency: string; edits: boolean; groups: OneGroup[]; onClose: () => void }) {
  const router = useRouter(), [ask, setAsk] = useState(false), [busy, setBusy] = useState(false), name = i.name || i.email;
  async function revoke() {
    setBusy(true);
    try { await revokeAgencyInvitationAction(i.id); router.refresh(); onClose(); } catch { setBusy(false); setAsk(false); }
  }
  return (
    <Sheet alone title={name} sub={i.roleLabel} onClose={onClose}>
      <div className="me stp-part ag-can">
        <div className="ag-has"><Groups all={i.viewAllGroups} ids={i.assignedBandIds} others={i.others} groups={groups} /></div>
        {i.url && <TeamShare agency={agency} name={name} url={i.url} />}
        {edits && <button type="button" className="ag-out" onClick={() => setAsk(true)}><Icon name="x" size={17} />Anul·la la invitació</button>}
      </div>
      {ask && <ConfirmDialog title="Anul·lar la invitació?" message={`L'enllaç de ${name} deixarà de funcionar.`} confirmLabel="Anul·la-la" cancelLabel="Enrere" busy={busy} onCancel={() => setAsk(false)} onConfirm={() => void revoke()} />}
    </Sheet>
  );
}

// Convidar algú: el mateix que en crear l'agència i, a sota, si en serà admin i, si no, quins grups portarà. Un que no ho
// és no pot crear grups, si no se li dona després des de la seva fitxa.
function Invite({ agency, groups, here }: { agency: string; groups: OneGroup[]; here: string[] }) {
  const router = useRouter(), [team, setTeam] = useState<TeamPerson[]>([]), [draft, setDraft] = useState(NOBODY), [all, setAll] = useState(true), [ids, setIds] = useState<string[]>([]), [admin, setAdmin] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [links, setLinks] = useState<TeamLink[] | null>(null), [to, setTo] = useState<number | null>(null);
  const people = withDraft(team, draft), close = useGoBack(paths.home("equip"));
  async function invite(): Promise<boolean> {
    const twice = twiceIn([...here, ...people.map((p) => p.name)]);
    if (busy || !people.length) return false;
    if (twice) { setError(`Hi ha dues persones que es diuen ${twice}.`); return false; }
    setBusy(true); setError("");
    const made = await inviteAgencyTeamAction(people, { agencyOwner: admin, canCreateGroups: admin, viewAllGroups: admin || all, assignedBandIds: ids }).catch(() => null);
    setBusy(false);
    if (!made) { setError("No s'han pogut fer els enllaços."); return false; }
    setLinks(made); setTeam([]); setDraft(NOBODY);
    if (made.length === 1) setTo(0);
    router.refresh();
    return false; // encara no se surt: falta enviar-los
  }
  const { leave, dialog } = useSaveQuestion({ dirty: !links && people.length > 0, saving: busy, onSave: invite, make: { ask: "Convidar-los?", yes: "Convida'ls" } });
  if (links) {
    const one = to === null ? null : links[to];
    return <StepScreen foot={<>{one && <TeamShare agency={agency} name={one.name} url={one.url} />}<StepGo soft={!!one} onClick={close}>Fet</StepGo></>}><StepAsk small>{links.length === 1 ? "Envia-li l'enllaç" : "Envia'ls l'enllaç"}</StepAsk><TeamLinks links={links} to={to} onTo={setTo} /></StepScreen>;
  }
  return (
    <StepScreen busy={busy} onBack={() => leave(close)} foot={<>{error && <StepError>{error}</StepError>}<StepGo busy={busy} disabled={!people.length} help="agencia-convida-crea" onClick={() => void invite()}>{people.length > 1 ? "Fes els enllaços" : "Fes l'enllaç"}</StepGo></>}>
      <StepAsk>Qui més hi treballa?</StepAsk>
      <TeamStep mine="" people={team} draft={draft} onPeople={(next) => { setTeam(next); setError(""); }} onDraft={(next) => { setDraft(next); setError(""); }} />
      {people.length > 0 && <div className="stp-part ag-can">
        <div className="ag-switches"><AdminSwitch invites on={admin} many={people.length > 1} help="agencia-convida-admin" onChange={setAdmin} /></div>
        {!admin && groups.length > 0 && <section><h4>Quins grups {people.length > 1 ? "portaran" : "portarà"}</h4><GroupsFor groups={groups} all={all} ids={ids} onChange={(a, x) => { setAll(a); setIds(x); }} /></section>}
      </div>}
      {dialog}
    </StepScreen>
  );
}
