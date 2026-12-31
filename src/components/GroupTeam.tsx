"use client";

import { Fragment, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Band, BackupPerson, Concert, Formation, MemberPerms } from "@/lib/types";
import type { BackupRequest, LinkedMember } from "@/lib/group-data";
import { formatDate } from "@/lib/format";
import { normalize } from "@/lib/text";
import { shorterInstrument } from "@/lib/names";
import { waNumber } from "@/lib/phone";
import { socialLink } from "@/lib/social-links";
import { bandColor, instrumentIconFor, instrumentsFor, splitInstruments } from "@/lib/tags";
import CrewField from "@/components/CrewField";
import { CrewRoleSvg, crewRoleIconKey } from "@/lib/crewRoles";
import { instrumentIconKey } from "@/lib/instruments";
import { saveBandBackupsAction, setBackupRequestStatusAction, respondBackupApplicationAction, addBandPersonAction, removeBandPersonAction, moveMemberToBackupsAction, invitePersonAction } from "@/app/(app)/grup/actions";
import { openApplicantCardAction } from "@/app/p/profile-actions";
import { usePersonLayer } from "@/components/PersonLayer";
import Icon from "@/components/Icon";
import Sheet from "@/components/Sheet";
import ConfirmDialog from "@/components/ConfirmDialog";
import AddButton from "@/components/AddButton";
import PersonFace from "@/components/PersonFace";
import VerifiedTick from "@/components/VerifiedTick";
import InstrumentPicker, { InstrumentIcon } from "@/components/InstrumentPicker";
import FormationEditor, { formationSummary } from "@/components/FormationEditor";
import { formationsFor } from "@/lib/formations";
import { GsBtn, GsEmpty, GsHead, GsLink } from "@/components/GroupParts";

type Kind = "member" | "crew" | "backup";
const HUE = { member: 290, crew: 70, backup: 230, formation: 155, join: 330, request: 20 };
const hue = (k: keyof typeof HUE) => ({ "--hue": HUE[k] } as React.CSSProperties);
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const ADD: Record<Kind, string> = { member: "Afegeix un músic", crew: "Afegeix algú a la crew", backup: "Afegeix un suplent" };
const EMPTY = { name: "", instruments: [] as string[], role: "", phone: "", email: "" };

// Tal com es desen al grup, amb tots els camps: el càrrec també, que si no es
// perdria en tornar a desar la llista.
const cleanBackups = (list: BackupPerson[] = []): BackupPerson[] =>
  list.map((b) => ({ name: b.name || "", instruments: b.instruments || [], phone: b.phone || "", email: b.email || "", ...(b.role ? { role: b.role } : {}) }));
const errorText = (err: unknown) => String(err instanceof Error ? err.message : err);

// El que toca (o el que fa) algú, amb el que fa més al davant: si són una o dues
// coses, la icona i el nom de cada una; si en són més, el nom només de la primera
// i, a sota, les icones de les altres. El nom només s'escurça si sencer no hi cap;
// si n'hi ha una de sola, continua a la línia de sota.
function Does({ list }: { list: { name: string; icon: ReactNode }[] }) {
  const box = useRef<HTMLSpanElement>(null), names = list.map((x) => x.name).join("\n");
  useLayoutEffect(() => {
    const el = box.current, all = names.split("\n");
    if (!el || all.length < 2) return;
    const place = () => el.querySelectorAll(".gs-do").forEach((row, i) => {
      const text = row.querySelector("span")!;
      for (const n of [all[i], ...shorterInstrument(all[i], all)]) {
        text.textContent = n;
        if (row.scrollWidth <= row.clientWidth) break;
      }
    });
    place();
    let here = true, last = el.clientWidth;
    document.fonts?.ready.then(() => { if (here) place(); });
    const ro = new ResizeObserver(() => { if (el.clientWidth !== last) { last = el.clientWidth; place(); } });
    ro.observe(el);
    return () => { here = false; ro.disconnect(); };
  }, [names]);
  const named = list.length > 2 ? 1 : 2;
  return (
    <span className="gs-does" ref={box} aria-hidden="true">
      {list.slice(0, named).map((x, i) => <span key={i} className={list.length > 1 ? "gs-do" : undefined}>{x.icon}<span key={x.name}>{x.name}</span></span>)}
      {list.length > named && <span className="gs-also">{list.slice(named).map((x) => <Fragment key={x.name}>{x.icon}</Fragment>)}</span>}
    </span>
  );
}

// Targeta d'una persona: la cara, el nom, què toca i, a sota, com contactar-hi.
// Tota la targeta es clica; els botons, a part.
function PersonCard({ name, tint, face, linked, instruments, role, reach, onOpen, openLabel, children }: {
  name: string; tint?: keyof typeof HUE; face: ReactNode; linked?: boolean; instruments: string[]; role?: string; reach?: { phone?: string; whatsapp?: string; instagram?: string };
  onOpen: () => void; openLabel: string; children?: ReactNode;
}) {
  const does = [
    ...instruments.map((x) => ({ name: x, icon: <img src={instrumentIconFor(x)} alt="" /> })),
    ...splitInstruments(role || "").map((x) => ({ name: x, icon: <CrewRoleSvg icon={crewRoleIconKey(x)} size={14} /> })),
  ];
  const all = does.map((x) => x.name).join(" · ");
  const wa = waNumber(reach?.whatsapp || reach?.phone), ig = reach?.instagram && socialLink("instagram", reach.instagram);
  return (
    <div className="gs-person" style={tint && hue(tint)}>
      <button type="button" className="gr-hit" aria-label={`${openLabel} (${all})`} title={all} onClick={onOpen} />
      {face}
      <b><span>{name}</span>{linked && <VerifiedTick size={12} />}</b>
      {does.length > 0 && <Does list={does} />}
      {(reach?.phone || wa || ig) && (
        <span className="gs-reach">
          {reach?.phone && <GsLink icon="phone" label={`Truca a ${name}`} look="tint" href={`tel:${reach.phone.replace(/\s/g, "")}`} />}
          {wa && <GsLink icon="whatsapp" label={`WhatsApp a ${name}`} look="wa" href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" />}
          {ig && <GsLink icon="instagram" label={`Instagram de ${name}`} look="tint" style={{ "--hue": 350 } as React.CSSProperties} href={ig} target="_blank" rel="noreferrer" />}
        </span>
      )}
      {children}
    </div>
  );
}

export type JoinCode = { code: string; copied: boolean; busy: boolean; copy: () => void; generate: () => void; whatsapp: () => void };

// Pestanya Equip: tots els membres en un sol bloc (primer els músics i després la
// crew), els suplents i les formacions, el codi per convidar gent i, a dalt de tot, les cerques de suplent que esperen resposta.
export default function GroupTeam({ band, photosByName, igByName, linkedMembers, formations: allFormations, openRequests, concerts, mostDone, can, isAdminLike, join, findSubs, onLeave }: {
  band: Band;
  photosByName: Record<string, string>;
  igByName: Record<string, string>;
  linkedMembers: LinkedMember[];
  formations: Formation[];
  openRequests: BackupRequest[];
  concerts: Concert[];
  mostDone: (name: string, does: string[]) => string[]; // el que fa més, al davant (vegeu lib/callup)
  can: MemberPerms;
  isAdminLike: boolean;
  join: JoinCode;
  findSubs?: string; // la borsa de suplents d'Escenari, només per a qui porta l'agència
  onLeave?: () => void;
}) {
  const router = useRouter();
  const formations = formationsFor(allFormations); // les que només són d'un bolo surten a la seva convocatòria
  const linked = new Set(linkedMembers.map((m) => m.memberName));
  const c1 = band.color1 || bandColor(band.id).color;
  const c2 = band.color2 || bandColor(band.id + "x").color;
  const face = (name: string, instrument: string | undefined, own = true) => <PersonFace name={name} photo={photosByName[normalize(name)]} instrument={instrument} c1={c1} c2={c2} own={own} />;

  const [backups, setBackups] = useState(() => cleanBackups(band.backups));
  const [saving, setSaving] = useState(false);
  async function persistBackups(next: BackupPerson[]): Promise<boolean> {
    const before = backups;
    let ok = true;
    setSaving(true);
    setBackups(next);
    try {
      await saveBandBackupsAction(band.id, next);
      router.refresh();
    } catch (err) {
      ok = false;
      setBackups(before);
      alert(errorText(err));
    }
    setSaving(false);
    return ok;
  }

  // Afegir algú: el que s'ha escrit es conserva si la finestra es tanca sense
  // voler, fins que es desa.
  const [adding, setAdding] = useState<Kind | "pick" | null>(null);
  const addSlot = useRef<HTMLSpanElement>(null);
  const [form, setForm] = useState(EMPTY);
  const [formBusy, setFormBusy] = useState(false);
  async function add() {
    if (!adding || adding === "pick" || !form.name.trim()) return;
    setFormBusy(true);
    try {
      let ok = true;
      if (adding === "backup") ok = await persistBackups(backups.concat(cleanBackups([{ ...form, name: form.name.trim() }])));
      else await addBandPersonAction(band.id, adding, form);
      if (ok) { setForm(EMPTY); setAdding(null); }
      router.refresh();
    } catch (err) {
      alert(errorText(err));
    }
    setFormBusy(false);
  }
  const roles = splitInstruments(form.role);

  // Els suplents: amb el llapis, en tocar-ne un es treu de la llista.
  const [editing, setEditing] = useState(false);
  const [target, setTarget] = useState<{ name: string; i: number } | null>(null);
  // Treure algú del grup, des del final de la seva fitxa; si és músic i crew, primer es tria de què.
  const [leaving, setLeaving] = useState<{ name: string; from: "member" | "crew" | "all" | "pick" } | null>(null);
  const [busy, setBusy] = useState(false);
  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    try {
      await work();
      setTarget(null);
      router.refresh();
    } catch (err) {
      alert(errorText(err));
    }
    setBusy(false);
  }
  // L'únic admin del grup no es pot treure: el servidor diu per què.
  const orStop = <T extends { error?: string }>(r: T): T => { if (r.error) throw new Error(r.error); return r; };
  const closing = (work: () => Promise<unknown>) => run(async () => { await work(); setLeaving(null); person.close(); });
  const toBackups = (name: string) => closing(async () => { setBackups(cleanBackups(orStop(await moveMemberToBackupsAction(band.id, name)).backups)); });

  // Convidar algú (per correu) a reclamar un perfil creat a mà.
  const [invite, setInvite] = useState<{ name: string; email: string; done?: string; error?: string } | null>(null);
  async function sendInvite() {
    if (!invite?.email.trim()) return;
    setBusy(true);
    try {
      const res = await invitePersonAction(band.id, invite.name, invite.email);
      setInvite({ ...invite, error: res.ok ? undefined : res.error || "No s'ha pogut convidar", done: res.ok ? invite.email.trim() : undefined });
      if (res.ok) router.refresh();
    } catch (err) {
      setInvite({ ...invite, error: errorText(err) });
    }
    setBusy(false);
  }

  const [formation, setFormation] = useState<{ f: Formation | null } | null>(null);
  const [answering, setAnswering] = useState("");
  async function answer(key: string, work: () => Promise<unknown>) {
    setAnswering(key);
    try { await work(); router.refresh(); } catch (err) { alert(errorText(err)); }
    setAnswering("");
  }
  const [newCode, setNewCode] = useState(false);

  // Tots els membres, primer els músics i després la crew; qui és a tots dos llocs, un sol cop.
  const same = (a: string, b: string) => normalize(a) === normalize(b);
  const team = [
    ...band.members.map((m) => { const c = band.crew.find((x) => same(x.name, m.name)); return { name: m.name, member: true, crew: !!c, p: m, instruments: instrumentsFor(m), role: c ? c.role || "Crew" : instrumentsFor(m).length ? "" : "Músic", phone: m.phone || c?.phone, whatsapp: m.whatsapp || c?.whatsapp, email: m.email || c?.email }; }),
    ...band.crew.filter((c) => !band.members.some((m) => same(m.name, c.name))).map((c) => ({ name: c.name, member: false, crew: true, p: c, instruments: [] as string[], role: c.role || "Crew", phone: c.phone, whatsapp: c.whatsapp, email: c.email })),
  ];

  // La fitxa de cadascú s'obre a sobre de la llista; el que ja se'n sap surt a l'instant.
  // Al final, passar-lo a suplent o treure'l, només qui ho pot fer i si és del grup.
  const opened = useRef("");
  const person = usePersonLayer(band.id, undefined, undefined, (card) => {
    const who = can.removeMembers && team.find((t) => normalize(t.name) === normalize(opened.current || card.name));
    return who && (<>
      <button type="button" disabled={busy} onClick={() => toBackups(who.name)} data-help="grup-membre-suplent"><Icon name="swap" />{busy && !leaving ? "Un moment…" : "Passa a suplent de confiança"}</button>
      <button type="button" className="out" disabled={busy} onClick={() => setLeaving({ name: who.name, from: who.member && who.crew ? "pick" : "all" })} data-help="grup-membre-treu"><Icon name="trash" />Elimina del grup</button>
    </>);
  });
  const hint = (name: string, instruments: string[], crew: string[] = [], isLinked = false) => ({
    name, linked: isLinked, photo: photosByName[normalize(name)] || "",
    does: [...instruments.map((x) => ({ name: x, crew: false })), ...crew.map((x) => ({ name: x, crew: true }))],
  });

  const card = (p: { name: string; phone?: string; whatsapp?: string; email?: string; instruments: string[]; role?: string; member?: boolean }, i: number, spare = false) => {
    const edit = spare && editing, isLinked = !spare && linked.has(p.name), plays = mostDone(p.name, p.instruments), runs = p.role ? mostDone(p.name, splitInstruments(p.role)) : [];
    return (
      <PersonCard
        key={p.name + i} name={p.name} tint={spare || p.member ? undefined : "crew"} face={face(p.name, plays[0], !spare)} linked={isLinked} instruments={plays} role={runs.join(", ")}
        reach={edit ? undefined : { phone: p.phone, whatsapp: p.whatsapp, instagram: igByName[normalize(p.name)] }} openLabel={edit ? `Elimina ${p.name}` : `Obre el perfil de ${p.name}`}
        onOpen={() => { if (edit) return setTarget({ name: p.name, i }); opened.current = p.name; person.open(hint(p.name, plays, runs, isLinked)); }}
      >
        {edit
          ? <button type="button" className="gs-corner out" title="Elimina" aria-label={`Elimina ${p.name}`} onClick={() => setTarget({ name: p.name, i })}><Icon name="trash" /></button>
          : !spare && !isLinked && isAdminLike && (
            <button type="button" className="gs-corner" title="Convida a reclamar aquest perfil" aria-label={`Convida ${p.name} a reclamar aquest perfil`}
              onClick={() => setInvite({ name: p.name, email: p.email || "" })}><Icon name="link" /></button>
          )}
      </PersonCard>
    );
  };

  return (
    <div className="gs gs-cols">
      {/* Cerques de suplent obertes (qui porta el grup): esperen resposta. */}
      {isAdminLike && openRequests.length > 0 && (
        <section className="gs-top" style={hue("request")}>
          <GsHead title="Cerques de suplent" n={openRequests.length} />
          <div className="gs-list wide">
            {openRequests.map((r) => {
              const c = concerts.find((x) => x.id === r.concertId);
              const does = r.instruments.length ? r.instruments : r.role ? [r.role] : [];
              return (
                <div key={r.id} className="gs-card gs-search">
                  <div className="gs-search-head">
                    <div className="gs-t">
                      <b>{c ? c.city || c.venue : "Esdeveniment"}</b>
                      <small>{[c && formatDate(c.date), r.memberName && `Substitueix ${r.memberName}`].filter(Boolean).join(" · ")}</small>
                    </div>
                    {does.map((x) => <span key={x} className="gr-pill">{r.instruments.length > 0 && <img src={instrumentIconFor(x)} alt="" />}{x}</span>)}
                    <GsBtn icon="x" label="Retira la cerca" disabled={!!answering} onClick={() => answer(r.id, () => setBackupRequestStatusAction(r.id, "cancel·lada"))} />
                  </div>
                  {r.applications.length === 0 && <small className="gs-wait"><Icon name="clock" />Encara no s&apos;hi ha apuntat ningú</small>}
                  {r.applications.map((a) => (
                    <div key={a.clerkUserId} className="gs-app">
                      <button type="button" className="gr-hit" aria-label={`Obre el perfil de ${a.name}`} onClick={() => { opened.current = a.name; person.open(hint(a.name, a.instruments, [], true), () => openApplicantCardAction(r.id, a.clerkUserId)); }} />
                      {face(a.name, a.instruments[0], false)}
                      <div className="gs-t">
                        <b><span>{a.name}</span><VerifiedTick size={12} /></b>
                        <small>{[a.instruments.join(" · "), a.message && `«${a.message}»`].filter(Boolean).join(" — ")}</small>
                      </div>
                      {a.status === "pendent" ? (
                        <>
                          <GsBtn icon="x" label={`Rebutja ${a.name}`} look="danger" disabled={!!answering} onClick={() => answer(r.id + a.clerkUserId, () => respondBackupApplicationAction(r.id, a.clerkUserId, "rebutjada"))} />
                          <GsBtn icon="check" label={`Accepta ${a.name}`} text="Accepta" look="tint" style={{ "--hue": 155 } as React.CSSProperties} disabled={!!answering} onClick={() => answer(r.id + a.clerkUserId, () => respondBackupApplicationAction(r.id, a.clerkUserId, "acceptada"))} />
                        </>
                      ) : <span className="gr-pill" style={{ "--hue": a.status === "acceptada" ? 155 : 20 } as React.CSSProperties}>{a.status}</span>}
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section className="gs-team" style={hue("member")}>
        <div className="gs-head">
          <h2>
            {!team.length && "Equip"}
            {band.members.length > 0 && <span style={hue("member")}>{count(band.members.length, "músic", "músics")}</span>}
            {band.crew.length > 0 && <span style={hue("crew")}>{band.crew.length} crew</span>}
          </h2>
          {can.members && <span ref={addSlot} className="ev-new-slot gs-add-slot" />}
        </div>
        {team.length
          ? <div className="gs-people" data-help="grup-persona">{team.map((t, i) => card(t, i))}</div>
          : <GsEmpty icon="users">Encara no hi ha ningú</GsEmpty>}
      </section>
      {can.members && <AddButton slotRef={addSlot} word="Afegir membre" wordWidth={108} label="Afegir membre" help="grup-membre-afegeix" onClick={() => setAdding("pick")} />}

      <div className="gs-main">
        <section style={{ ...hue("formation"), order: 4 }}>
          <GsHead title="Formacions" n={formations.length}>
            {can.members && <GsBtn icon="plus" label="Nova formació" look="tint" data-help="grup-formacio-nova" onClick={() => setFormation({ f: null })} />}
          </GsHead>
          {formations.length ? (
            <div className="gs-formations">
              {formations.map((f) => (
                <div key={f.id} className="gs-card gs-formation" title={formationSummary(f)}>
                  {can.members && <button type="button" className="gr-hit" aria-label={`Edita la formació ${f.name}`} onClick={() => setFormation({ f })} />}
                  <span className="gs-stage" aria-hidden="true">
                    {f.slots.map((s) => <i key={s.id} style={{ left: s.x + "%", top: s.y + "%" }}><InstrumentIcon name={s.instrument} icon={instrumentIconKey(s.instrument)} size={f.slots.length > 16 ? 16 : 20} /></i>)}
                    {!f.slots.length && <Icon name="users" />}
                  </span>
                  <div className="gs-t">
                    <b><span>{f.name}</span>{f.preferred && <Icon name="star" className="gs-star" />}</b>
                    <small>{f.slots.length} {f.slots.length === 1 ? "músic" : "músics"}{f.preferred && <span className="gs-sr"> · formació de preferència</span>}</small>
                  </div>
                </div>
              ))}
            </div>
          ) : <GsEmpty icon="music">Encara no hi ha cap formació</GsEmpty>}
        </section>
      </div>

      <div className="gs-side">
        <section style={{ ...hue("backup"), order: 3 }}>
          <GsHead title="Suplents de confiança" n={backups.length} busy={saving}>
            {isAdminLike && backups.length > 0 && <GsBtn icon={editing ? "check" : "pencil"} label={editing ? "Fet" : "Edita els suplents"} on={editing} onClick={() => setEditing(!editing)} />}
            {isAdminLike && <GsBtn icon="plus" label="Afegeix un suplent" look="tint" data-help="grup-suplent-afegeix" onClick={() => setAdding("backup")} />}
          </GsHead>
          {backups.length
            ? <div className="gs-people">{backups.map((b, i) => card(b, i, true))}</div>
            : <GsEmpty icon="userplus">Els primers de la llista quan algú falla en un bolo</GsEmpty>}
          {findSubs && <Link href={findSubs} className="access-chip gs-find" data-help="grup-suplents-busca"><Icon name="search" size={15} />Busca suplents</Link>}
        </section>

        {isAdminLike && (
          <section style={{ ...hue("join"), order: 5 }}>
            <GsHead title="Invitacions">
              {join.code
                ? <GsBtn icon={join.copied ? "check" : "userplus"} label="Copia la invitació per enviar-la a qui vulguis" text={join.copied ? "Invitació copiada" : "Convida algú"} look="main" data-help="grup-codi" onClick={join.copy} />
                : <GsBtn icon="userplus" label="Crea el codi per convidar gent" text={join.busy ? "Un moment…" : "Convida algú"} look="main" data-help="grup-codi-genera" disabled={join.busy} onClick={join.generate} />}
            </GsHead>
            {join.code ? (
              <div className="gs-card gs-join">
                <div className="gs-t">
                  <strong>{join.code}</strong>
                  <small>Qui obri l&apos;enllaç s&apos;uneix al grup</small>
                </div>
                <GsBtn icon="refresh" label="Genera un codi nou" disabled={join.busy} onClick={() => setNewCode(true)} />
                <GsBtn icon="whatsapp" label="Envia-la per WhatsApp" look="wa" onClick={join.whatsapp} />
              </div>
            ) : (
              <div className="gs-card gs-join">
                <div className="gs-t"><small>Qui obri la invitació s&apos;unirà al grup</small></div>
              </div>
            )}
          </section>
        )}
      </div>

      {onLeave && (
        <div className="gs-leave"><GsBtn icon="exit" label="Surt del grup" text="Surt del grup" look="danger" data-help="grup-surt" onClick={onLeave} /></div>
      )}

      {adding === "pick" && (
        <Sheet alone title="Afegir membre" onClose={() => setAdding(null)}>
          <div className="te-modes gs-pick">
            {([["member", "music", "Músic", "grup-membre-music"], ["crew", "headphones", "Crew", "grup-membre-crew"]] as const).map(([k, icon, label, help]) => (
              <button key={k} type="button" className="te-mode ne-kind" style={{ "--k": `oklch(var(--tag-l) 0.15 ${HUE[k]})`, "--k-soft": `oklch(0.7 0.15 ${HUE[k]} / 0.16)` } as React.CSSProperties} data-help={help} onClick={() => setAdding(k)}><Icon name={icon} />{label}</button>
            ))}
          </div>
        </Sheet>
      )}
      {adding && adding !== "pick" && (
        <Sheet alone title={ADD[adding]} onClose={() => { if (!formBusy) setAdding(null); }}>
          <div className="gs-form">
            <input className="field-input" placeholder="Nom" aria-label="Nom" autoComplete="off" data-help="grup-persona-nom" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <div className="gs-form-two">
              <input className="field-input" type="tel" placeholder="Telèfon" aria-label="Telèfon" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              {adding !== "backup" && <input className="field-input" type="email" placeholder="Correu" aria-label="Correu" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />}
            </div>
            {adding !== "crew" && <InstrumentPicker value={form.instruments} onChange={(instruments) => setForm({ ...form, instruments })} />}
            {adding !== "member" && <CrewField value={roles} onChange={(next) => setForm({ ...form, role: next.join(", ") })} />}
            <div className="te-sheet-foot"><button type="button" className="btn-save" disabled={formBusy || !form.name.trim()} onClick={add} data-help="grup-persona-desa">{formBusy ? "Desant…" : "Afegeix"}</button></div>
          </div>
        </Sheet>
      )}

      {target && (
        <ConfirmDialog
          title="Treure de suplents?" message={<><strong>{target.name}</strong> deixarà de ser a la llista de suplents.</>} confirmLabel="Treu" busy={busy}
          onCancel={() => setTarget(null)} onConfirm={() => run(() => persistBackups(backups.filter((_, j) => j !== target.i)))}
        />
      )}
      {leaving?.from === "pick" && (
        <Sheet alone title="De què es treu?" sub={leaving.name} onClose={() => setLeaving(null)}>
          <div className="gs-choices">
            {([["member", "music", "De músic"], ["crew", "headphones", "De crew"], ["all", "trash", "De tot"]] as const).map(([from, icon, label]) => (
              <button key={from} type="button" style={hue(from === "all" ? "request" : from)} onClick={() => setLeaving({ ...leaving, from })}><span className="gr-ic"><Icon name={icon} /></span>{label}</button>
            ))}
          </div>
        </Sheet>
      )}
      {leaving && leaving.from !== "pick" && (
        <ConfirmDialog
          title={leaving.from === "all" ? "Eliminar del grup?" : leaving.from === "member" ? "Treure de músic?" : "Treure de crew?"}
          message={<><strong>{leaving.name}</strong> {leaving.from === "all" ? "deixarà de veure el grup." : leaving.from === "member" ? "continuarà al grup, només com a crew." : "continuarà al grup, només com a músic."}</>}
          confirmLabel={leaving.from === "all" ? "Elimina" : "Treu"} busy={busy}
          onCancel={() => setLeaving(null)} onConfirm={() => closing(async () => { orStop(await removeBandPersonAction(band.id, leaving.from as "member" | "crew" | "all", leaving.name)); })}
        />
      )}
      {newCode && (
        <ConfirmDialog
          title="Generar un codi nou?" message="El codi i l'enllaç d'ara deixaran de funcionar." confirmLabel="Genera'n un de nou" busy={join.busy}
          onCancel={() => setNewCode(false)} onConfirm={() => { setNewCode(false); join.generate(); }}
        />
      )}

      {invite && (
        <Sheet alone title={`Convida ${invite.name}`} sub={invite.done ? undefined : "Quan es registri amb aquest correu, aquest perfil serà el seu."} onClose={() => { if (!busy) setInvite(null); }}>
          {invite.done ? (
            <div className="gs-done"><span className="gr-ic" style={hue("formation")}><Icon name="check" /></span><p>Fet. Quan <b>{invite.done}</b> es registri i ho accepti, quedarà vinculat a {invite.name}.</p></div>
          ) : (
            <form className="gs-form" noValidate onSubmit={(e) => { e.preventDefault(); sendInvite(); }}>
              <input className="field-input" type="email" placeholder="Correu" aria-label="Correu" value={invite.email} onChange={(e) => setInvite({ ...invite, email: e.target.value, error: undefined })} />
              {invite.error && <p className="gs-error" role="alert">{invite.error}</p>}
              <div className="te-sheet-foot"><button type="submit" className="btn-save" disabled={busy || !invite.email.trim()}>{busy ? "Un moment…" : "Convida"}</button></div>
            </form>
          )}
        </Sheet>
      )}

      {formation && <FormationEditor band={band} formation={formation.f} onClose={() => { setFormation(null); router.refresh(); }} />}
      {person.layer}
    </div>
  );
}
