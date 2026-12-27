"use client";

import EventHead, { EventPills } from "@/components/EventHead";
import Icon from "@/components/Icon";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { Band, Concert, Contact, FormationSlot } from "@/lib/types";
import type { Setlist } from "@/lib/material-types";
import { setConcertMaterialAction } from "@/app/(app)/grup/material-actions";
import Dropdown from "@/components/Dropdown";
import { saveConcertAction, setConvocatoriaAction, setVenuePointAction } from "@/app/(app)/concerts/actions";
import { setShareLinkCodeAction, clearShareLinkCodeAction } from "@/app/(app)/concerts/share-actions";
import type { ShareLink } from "@/lib/share-data";
import { formatCurrency, formatDateFull, capitalize, formatDate, formatConcertTime } from "@/lib/format";
import { personPhotoDataUri, instrumentIconFor } from "@/lib/tags";
import { callupCount, excludedNames, playsAt } from "@/lib/callup";
import { normalize } from "@/lib/text";
import { rsCompletionPercent, venuePointOf } from "@/lib/route-sheet";
import { EXPENSE_PAYER_LABELS } from "@/lib/finance";
import { AGENCY_PAYOUT_NAME, type PayoutSummary } from "@/lib/payouts";
import { mapsHrefFor, readNavAppCookie, type NavApp } from "@/lib/nav-app";
import RouteSheetPreview from "@/components/RouteSheetPreview";
import TripsPanel from "@/components/TripsPanel";
import RouteSheetEditor from "@/components/RouteSheetEditor";
import VenueSearchField, { linkToVenue, resolvePlaceToVenueFields, type VenuePick } from "@/components/VenueSearchField";
import AddressInput from "@/components/AddressInput";
import AttendanceButtons from "@/app/(artist)/artista/AttendanceButtons";
import VerifiedTick from "@/components/VerifiedTick";
import BackLink from "@/components/BackLink";
import DiaTopActions from "@/components/DiaTopActions";
import { DateField, TimeField } from "@/components/WheelPicker";
import DeleteButton from "@/components/DeleteButton";

const KIND_LABELS: Record<string, string> = { bolo: "Bolo", assaig: "Assaig", reunio: "Reunió", altre: "Esdeveniment", premsa: "Premsa" };
const STATUS_OPTIONS = ["pendent", "reservat", "confirmat", "cancel·lat"];

type Tab = "info" | "ruta" | "viatges" | "assistencia" | "diners";

// Fitxa del concert per al músic: la mateixa portada de pòster que el gestor
// (amb compartir i, per als admins del grup, el full de ruta), informació,
// assistència i diners. Un admin del grup hi pot fer exactament el mateix
// que el gestor: editar informació, full de ruta i assistència de tothom
// (caixet, despeses, comissió i repartiment, ara mateix només lectura —
// s'editen des d'Estadístiques); la resta, només el que els toca.
export default function ArtistConcertDetail({ concert, band, slots, myName, myAmount, showFees, isAdmin = false, money = null, photosByName = {}, setlists = [], canSetlists = false, linkedNames = [], contacts = [], today, canEvents = false, shareLink = null }: {
  concert: Concert;
  band: Band | null;
  slots?: FormationSlot[]; // places de la formació triada, si n'hi ha
  myName: string;
  myAmount: number | null; // null = no forma part del repartiment
  showFees: boolean;       // el grup mostra el caixet total als membres
  isAdmin?: boolean;
  money?: PayoutSummary | null; // només per als admins: tot el desglossament
  photosByName?: Record<string, string>;
  setlists?: Setlist[];
  canSetlists?: boolean; // amb el permís "Setlists" pot triar-la des d'aquí
  linkedNames?: string[]; // membres amb compte d'Escenari vinculat (tick lila)
  contacts?: Contact[];
  today: string;
  // Permís "Editar esdeveniments" (sense ser Admin del grup): pot generar
  // i gestionar l'enllaç de regidor del bolo.
  canEvents?: boolean;
  shareLink?: ShareLink | null;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("info");
  const [shareCopied, setShareCopied] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);
  const shareUrl = shareLink && typeof window !== "undefined" ? `${window.location.origin}/f/${shareLink.id}` : "";
  const [rsOpen, setRsOpen] = useState(false);
  const [setlistId, setSetlistId] = useState<string>(concert.setlistId || "");
  const selectedSetlist = setlists.find((s) => s.id === setlistId) || null;
  const accent = band?.color1 || "#8b7bff";
  const attExcluded = excludedNames(band, concert.convocatoriaExcluded, slots, concert.formationAssignments);
  const members = (band?.members || []).filter((m) => !attExcluded[m.name]);
  const attendance = concert.attendance || {};
  const callup = callupCount(band, attendance, concert.convocatoriaExcluded, slots, concert.formationAssignments);
  const rsPct = rsCompletionPercent(concert);
  const isFuture = concert.date >= today;
  const myAnswer = attendance[myName] === "yes" ? "yes" : attendance[myName] === "no" ? "no" : null;
  const linkedSet = new Set(linkedNames.map(normalize));
  const kind = concert.kind || "bolo";
  const amountShown = money ? money.amount : showFees ? concert.amount : 0;
  const [navApp, setNavApp] = useState<NavApp>("google");
  useEffect(() => { setNavApp(readNavAppCookie()); }, []);
  const mapsQuery = [concert.venue, concert.address, concert.city].filter(Boolean).join(", ");

  // Formulari d'informació de l'esdeveniment: només per als admins. El
  // caixet real (money.amount, que ja arriba sense el filtre de "show_fees")
  // es conserva tal qual en desar qualsevol altre camp — mai concert.amount,
  // que un grup sense el caixet visible als membres rep sempre a 0.
  const [form, setForm] = useState({
    status: concert.status, date: concert.date, time: concert.time, exactTime: concert.exactTime,
    venue: concert.venue, city: concert.city, address: concert.address, festaEntitat: concert.festaEntitat,
  });
  const [savingInfo, setSavingInfo] = useState(false);
  async function commitVenue({ lat, lon, placeId, ...v }: VenuePick) {
    if (lat != null && lon != null && v.address) await setVenuePointAction(concert.id, { address: v.address, lat, lon, placeId }).catch(() => {});
    await persistInfo({ venue: v.venue, city: v.city ?? form.city, address: v.address ?? form.address });
  }
  async function persistInfo(patch: Partial<typeof form>) {
    const next = { ...form, ...patch };
    setForm(next);
    setSavingInfo(true);
    await saveConcertAction({
      id: concert.id, bandId: band?.id, bandName: concert.bandName,
      date: next.date, time: next.time, exactTime: next.exactTime,
      venue: next.venue, city: next.city, address: next.address,
      festaEntitat: next.festaEntitat, amount: money?.amount ?? concert.amount, status: next.status,
      attendance: concert.attendance, substitutes: concert.substitutes, noSubstitute: concert.noSubstitute,
      convocatoriaExcluded: concert.convocatoriaExcluded, contact: concert.contact,
      canAnnounce: concert.canAnnounce, announceAfter: concert.announceAfter, ticketType: concert.ticketType,
    });
    setSavingInfo(false);
    router.refresh();
  }

  const [savingAtt, setSavingAtt] = useState<string | null>(null);
  async function setAttendanceFor(name: string, val: "yes" | "no" | null) {
    setSavingAtt(name);
    const att: Record<string, "yes" | "no"> = { ...(concert.attendance as Record<string, "yes" | "no">) };
    if (val === null) delete att[name]; else att[name] = val;
    await setConvocatoriaAction(concert.id, att, concert.substitutes || {});
    setSavingAtt(null);
    router.refresh();
  }

  const infoRows: [string, string][] = [
    ["Tipus", KIND_LABELS[kind] || "Bolo"],
    ["Data", capitalize(formatDateFull(concert.date))],
    ["Hora", concert.exactTime ? `${concert.exactTime}h` : concert.time ? formatConcertTime(concert.time) : "—"],
    ["Població", concert.city ? concert.city.split(",")[0] : "—"],
    ["Ubicació", concert.venue || "—"],
    ["Adreça", concert.address || "—"],
    ["Festa / entitat", concert.festaEntitat || "—"],
  ];

  const personRow = (n: string, extra?: React.ReactNode) => (
    <div key={n} className="acd-money-row">
      <img className="member-photo" style={{ width: 26, height: 26, borderRadius: 8 }} src={photosByName[normalize(n)] ? `/api/file/${photosByName[normalize(n)]}` : personPhotoDataUri(n)} alt="" />
      <span className="acd-money-name">{n}{linkedSet.has(normalize(n)) && <VerifiedTick size={12} />}{normalize(n) === normalize(myName) ? <span className="t-dim"> (tu)</span> : null}</span>
      {extra}
    </div>
  );

  return (
    <div className="glow concert-detail" style={{ ["--band-accent" as string]: accent }}>
      <div className="glow-blooms" aria-hidden="true"></div>

      <div className="cd-topbar">
        <BackLink href="/artista/concerts">Concerts</BackLink>
        {isAdmin && <span className="badge" style={{ background: "oklch(0.68 0.19 290 / 0.16)", color: "var(--accent-text)" }}>Admin del grup</span>}
      </div>

      {/* La mateixa capçalera que a la fitxa del gestor. */}
      <EventHead city={concert.city} venue={concert.venue} kind={kind} bandName={concert.bandName} date={concert.date}
        beside={<EventPills where="cd-kind-desk" kind={kind} status={concert.status} />}
        sub={<>
          {concert.festaEntitat && <div>{concert.festaEntitat}</div>}
          {concert.venue && <a className="cd-head-place" href={mapsHrefFor(navApp, mapsQuery, venuePointOf(concert))} target="_blank" rel="noreferrer" title="Obre la ubicació"><Icon name="pin" size={14} />{concert.venue}</a>}
        </>}>
          <EventPills where="cd-kind-mob" kind={kind} status={concert.status} />
          {amountShown > 0 && <div className="cd-hero-amount">{formatCurrency(amountShown)}</div>}
          {isFuture && myName && (
            <AttendanceButtons concertId={concert.id} current={myAnswer} />
          )}
          <div className="cd-poster-actions">
            {kind === "bolo" && (
              <Link href={`/artista/concerts/${concert.id}/dia`} className="cd-poster-icon-btn" title="Tota la info del dia del bolo en una sola pantalla de mòbil" data-help="music-dia">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="2" width="14" height="20" rx="2" ry="2"></rect><line x1="12" y1="18" x2="12.01" y2="18"></line></svg>
              </Link>
            )}
            {/* Compartir (Instagram / WhatsApp) i, només per als admins, el full de ruta. */}
            <DiaTopActions concert={concert} band={band} base="/artista" iconBtnClass="cd-poster-icon-btn" showRouteSheet={isAdmin} />
          </div>
      </EventHead>

      <div className="stats-tabs cd-tabs" data-help="music-bolo-tabs">
        {tab === "info" && isAdmin && savingInfo && <span className="t-dim" style={{ fontSize: 11 }}>Desant…</span>}
        {[["info", "Informació"], ...(isAdmin ? ([["ruta", "Full de ruta"]] as [Tab, string][]) : []), ["assistencia", "Assistència"], ["viatges", "Viatges"], ["diners", isAdmin ? "Diners" : "El meu caixet"]].map(([k, label]) => (
          <button key={k} type="button" className={"stats-tab" + (tab === k ? " active" : "")} onClick={() => setTab(k as Tab)}>{label}</button>
        ))}
      </div>

      {tab === "info" && (
        <div className="panel cd-section">
          <div className="panel-title cd-section-title">Informació</div>
          {!isAdmin ? (
            <div className="acd-info-rows">
              {infoRows.map(([label, value]) => (
                <div key={label} className="acd-info-row">
                  <span className="t-dim">{label}</span>
                  <span className="t-strong">{value}</span>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {STATUS_OPTIONS.map((s) => (
                  <button key={s} type="button" className={"access-chip" + (form.status === s ? " active" : "")}
                    onClick={() => persistInfo({ status: s as Concert["status"] })}>{s}</button>
                ))}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div><label className="form-label">Data</label>
                  <DateField className="field-input compact-field" title="Data" value={form.date} onChange={(date) => persistInfo({ date })} /></div>
                <div><label className="form-label">Hora exacta</label>
                  <TimeField className="field-input compact-field" title="Hora exacta" suggest={form.time} value={form.exactTime} onChange={(exactTime) => persistInfo({ exactTime })} /></div>
              </div>
              <div><label className="form-label">Recinte</label>
                <VenueSearchField venue={form.venue} onCommit={commitVenue} /></div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div><label className="form-label">Població</label>
                  <input className="field-input compact-field" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} onBlur={() => persistInfo({})} /></div>
                <div><label className="form-label">Adreça</label>
                  <AddressInput className="field-input compact-field" value={form.address} onText={(address) => setForm({ ...form, address })} onBlur={() => persistInfo({})}
                    onPlace={(p) => { const v = linkToVenue(p); commitVenue({ ...v, venue: form.venue || v.venue }); }} /></div>
              </div>
              <div><label className="form-label">Festa / entitat</label>
                <input className="field-input compact-field" value={form.festaEntitat} onChange={(e) => setForm({ ...form, festaEntitat: e.target.value })} onBlur={() => persistInfo({})} /></div>
            </div>
          )}
        </div>
      )}

      {/* Setlist de l'esdeveniment: es veu sempre; es tria des d'aquí amb el
          permís "Setlists" (o des de la setlist mateixa, al grup). */}
      {tab === "info" && (
        <div className="panel cd-section">
          <div className="panel-title cd-section-title">Setlist</div>
          {canSetlists && (
            <Dropdown
              className="field-input compact-field" style={{ maxWidth: 360 }}
              value={setlistId}
              onChange={async (e) => {
                const v = e.target.value;
                setSetlistId(v);
                await setConcertMaterialAction(concert.id, "setlist", v || null);
                router.refresh();
              }}
            >
              <option value="">— Cap setlist assignada —</option>
              {setlists.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Dropdown>
          )}
          {selectedSetlist ? (
            <div className="cd-material-actions" style={{ marginTop: canSetlists ? 10 : 0, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <span className="t-strong" style={{ fontSize: 13.5 }}>{selectedSetlist.name}</span>
              <span className="t-dim" style={{ fontSize: 12 }}>{selectedSetlist.songs.filter((x) => x.title.trim()).length} cançons</span>
              <button type="button" className="btn-outline stage-mode-btn" onClick={() => router.push(`/escenari-mode/${selectedSetlist.id}?concert=${concert.id}`)}><Icon name="play" /> Escenari</button>
              <button type="button" className="btn-outline" onClick={() => window.open(`/m/${selectedSetlist.publicToken}`, "_blank")}>Obre / PDF</button>
            </div>
          ) : (
            !canSetlists && <div className="t-dim" style={{ fontSize: 13 }}>Cap setlist assignada a aquest esdeveniment.</div>
          )}
        </div>
      )}

      {/* Enllaç de regidor: per a qui pugui editar/crear esdeveniments,
          encara que no sigui Admin del grup — mateix enllaç que es genera
          sol en crear el bolo, perquè l'ajuntament/promotor/sala hi
          ompli la informació que falta. */}
      {tab === "info" && canEvents && shareLink && (
        <div className="panel cd-section">
          <div className="panel-title cd-section-title">Enllaç de regidor</div>
          <div className="t-dim" style={{ fontSize: 13, marginBottom: 10 }}>
            Perquè l&apos;ajuntament, el promotor o la sala omplin la informació que falta.
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <input className="field-input compact-field" readOnly value={shareUrl} style={{ flex: 1, minWidth: 220 }} onClick={(e) => (e.target as HTMLInputElement).select()} />
            <button
              type="button" className="btn-outline"
              onClick={async () => { await navigator.clipboard.writeText(shareUrl); setShareCopied(true); window.setTimeout(() => setShareCopied(false), 1600); }}
            >{shareCopied ? "Copiat ✓" : "Copia"}</button>
          </div>
          <div style={{ marginTop: 10, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            {shareLink.accessCode ? (
              <>
                <span className="t-dim" style={{ fontSize: 13 }}>Codi d&apos;accés: <strong className="t-strong">{shareLink.accessCode}</strong></span>
                <DeleteButton disabled={shareBusy} onClick={async () => { setShareBusy(true); await clearShareLinkCodeAction(shareLink!.id); setShareBusy(false); router.refresh(); }}>Eliminar codi</DeleteButton>
              </>
            ) : (
              <button
                type="button" className="btn-outline" disabled={shareBusy}
                onClick={async () => { setShareBusy(true); await setShareLinkCodeAction(shareLink!.id, "event"); setShareBusy(false); router.refresh(); }}
              >{shareBusy ? "Un moment…" : "Genera un codi d&apos;accés"}</button>
            )}
          </div>
        </div>
      )}

      {tab === "ruta" && isAdmin && (
        <div className="panel cd-section">
          <div className="panel-header-row cd-section-title">
            <div className="panel-title">Full de ruta</div>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <span className="t-dim" style={{ fontSize: 12 }}>{rsPct}% complet</span>
              <button type="button" className="btn-outline" onClick={() => setRsOpen(true)}>Vista prèvia / PDF</button>
            </div>
          </div>
          <RouteSheetEditor
            concert={concert}
            venue={form.venue} city={form.city}
            onVenueCityChange={async (v) => {
              await commitVenue(await resolvePlaceToVenueFields(v));
            }}
            address={form.address}
            onAddressChange={(v) => { setForm({ ...form, address: v }); persistInfo({ address: v }); }}
            exactTime={form.exactTime}
            onExactTimeChange={(v) => persistInfo({ exactTime: v })}
            vehicles={band?.vehicles || []}
            bandDefaultRouteSheet={band?.defaultRouteSheet || null}
            contacts={contacts}
            onSaved={() => router.refresh()}
          />
        </div>
      )}

      {tab === "viatges" && <TripsPanel concertId={concert.id} base="/artista" />}

      {tab === "assistencia" && (
        <div className="panel cd-section">
          <div className="panel-header-row cd-section-title">
            <div className="panel-title">Assistència</div>
            <div className="t-dim" style={{ fontSize: 12 }}>
              {callup.music.yes}/{callup.music.total} confirmats
            </div>
          </div>
          <div className="cd-attendance-list">
            {members.map((m) => {
              const att = attendance[m.name];
              const inss = playsAt(m, slots, concert.formationAssignments, concert.personRoles);
              return (
                <div key={m.name} className={"cd-att-row" + (att === "no" ? " att-no" : att === "yes" ? " att-yes" : "")}>
                  <img className="member-photo backup-photo" src={photosByName[normalize(m.name)] ? `/api/file/${photosByName[normalize(m.name)]}` : personPhotoDataUri(m.name)} alt="" />
                  <div className="cd-att-main">
                    <div className="member-name">{m.name}{m.name === myName ? " (tu)" : ""}{linkedSet.has(normalize(m.name)) && <VerifiedTick size={12} />}</div>
                    <div className="member-instruments">
                      {inss.slice(0, 3).map((ins) => {
                        const icon = instrumentIconFor(ins);
                        return <span key={ins} className="member-instrument-chip">{icon && <img src={icon} alt="" />}{ins}</span>;
                      })}
                    </div>
                  </div>
                  {isAdmin ? (
                    <div style={{ display: "flex", gap: 6 }}>
                      <button type="button" className={"cd-att-btn yes" + (att === "yes" ? " active" : "")} disabled={savingAtt === m.name}
                        onClick={() => setAttendanceFor(m.name, att === "yes" ? null : "yes")}>Sí</button>
                      <button type="button" className={"cd-att-btn no" + (att === "no" ? " active" : "")} disabled={savingAtt === m.name}
                        onClick={() => setAttendanceFor(m.name, att === "no" ? null : "no")}>No</button>
                    </div>
                  ) : (
                    <span className={"cfm-badge " + (att === "yes" ? "yes" : att === "no" ? "no" : "pending")}>
                      {att === "yes" ? "Hi serà ✓" : att === "no" ? "No hi serà" : "Pendent"}
                    </span>
                  )}
                </div>
              );
            })}
            {members.length === 0 && <div className="t-dim" style={{ fontSize: 13 }}>Sense membres assignats.</div>}
          </div>
        </div>
      )}

      {tab === "diners" && (
        <div className="panel cd-section">
          <div className="panel-title cd-section-title">{isAdmin ? "Diners" : "El meu caixet"}</div>
          {!isAdmin ? (
            myAmount === null ? (
              <div className="t-dim" style={{ fontSize: 13.5 }}>
                No formes part del repartiment d&apos;aquest bolo{attendance[myName] === "no" ? " (has dit que no hi seràs)" : ""}.
              </div>
            ) : (
              <div className="acd-payout">
                <div className="acd-payout-amount">{formatCurrency(myAmount)}</div>
                <div className="t-dim" style={{ fontSize: 12.5 }}>
                  El que et toca del bolo del {formatDate(concert.date)}. Només lectura — el repartiment el fa el gestor.
                  {!showFees && " El grup no mostra el caixet total als membres."}
                </div>
              </div>
            )
          ) : money && (
            <div className="acd-money">
              <div className="kpi-grid">
                <div className="card card-centered"><div className="card-title">Caixet</div><div className="card-value">{formatCurrency(money.amount)}</div></div>
                <div className="card card-centered"><div className="card-title">Despeses</div><div className="card-value">{formatCurrency(money.totalExpenses)}</div></div>
                <div className="card card-centered"><div className="card-title">Agència ({Math.round(money.agencyPct * 100) / 100} %)</div><div className="card-value">{formatCurrency(money.agencyNet)}</div></div>
                <div className="card card-centered"><div className="card-title">Per al grup</div><div className="card-value">{formatCurrency(money.bandPool)}</div></div>
                {myAmount !== null && <div className="card card-centered"><div className="card-title">El que et toca</div><div className="card-value">{formatCurrency(myAmount)}</div></div>}
              </div>

              {money.expenseList.length > 0 && (
                <div className="acd-money-block">
                  <div className="cd-subtitle">Despeses</div>
                  {money.expenseList.map((e) => (
                    <div key={e.id} className="acd-money-row">
                      <span className="acd-money-name">{e.label}</span>
                      <span className="badge">{EXPENSE_PAYER_LABELS[e.payer]}</span>
                      <span className={"acd-money-amt" + (e.payer === "altre" ? " t-dim" : "")}>{formatCurrency(e.amount)}</span>
                    </div>
                  ))}
                </div>
              )}
              <div className="t-dim" style={{ fontSize: 11.5 }}>
                Les despeses, la comissió i el repartiment només els pot canviar un admin.
              </div>

              <div className="acd-money-block">
                <div className="cd-subtitle">Comissió de l&apos;agència</div>
                <div className="acd-money-row"><span className="acd-money-name t-dim">Base (caixet − despeses compartides)</span><span className="acd-money-amt">{formatCurrency(money.sharedNet)}</span></div>
                <div className="acd-money-row"><span className="acd-money-name t-dim">Comissió ({Math.round(money.agencyPct * 100) / 100} %)</span><span className="acd-money-amt">{formatCurrency(money.agencyAmt)}</span></div>
                {money.expenses.agencia > 0 && <div className="acd-money-row"><span className="acd-money-name t-dim">Despeses a càrrec de l&apos;agència</span><span className="acd-money-amt fin-neg">−{formatCurrency(money.expenses.agencia)}</span></div>}
                <div className="acd-money-row t-strong"><span className="acd-money-name">Net per a l&apos;agència</span><span className="acd-money-amt">{formatCurrency(money.agencyNet)}</span></div>
                <div className="acd-money-row"><span className="acd-money-name t-dim">Queda per al grup</span><span className="acd-money-amt"><strong>{formatCurrency(money.bandPool)}</strong>{money.amount > 0 && <span className="t-dim"> · {Math.round((money.bandPool / money.amount) * 100)} % del caixet</span>}</span></div>
              </div>

              <div className="acd-money-block">
                <div className="cd-subtitle">Repartiment entre músics i crew</div>
                {Object.entries(money.payouts).filter(([n]) => n !== AGENCY_PAYOUT_NAME).map(([n, v]) =>
                  personRow(n, <span className="acd-money-amt">{formatCurrency(v)}</span>)
                )}
                {Object.keys(money.payouts).filter((n) => n !== AGENCY_PAYOUT_NAME).length === 0 && (
                  <div className="t-dim" style={{ fontSize: 13 }}>Encara no hi ha ningú al repartiment.</div>
                )}
                {!money.saved && (
                  <div className="t-dim" style={{ fontSize: 12, marginTop: 8 }}>Repartiment predeterminat (parts iguals) — el gestor encara no l&apos;ha ajustat a mà.</div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {rsOpen && (
        <RouteSheetPreview concert={concert} onClose={() => setRsOpen(false)} onEdit={() => setRsOpen(false)} />
      )}
    </div>
  );
}
