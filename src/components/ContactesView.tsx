"use client";

import Icon from "@/components/Icon";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { Band, Contact, ContactKind } from "@/lib/types";
import { deleteContactAction } from "@/app/(app)/contactes/actions";
import VerifiedTick from "@/components/VerifiedTick";
import ConfirmDialog from "@/components/ConfirmDialog";
import { personPhotoDataUri, splitInstruments } from "@/lib/tags";
import ContactCard from "@/components/ContactCard";
import ContactModal from "@/components/ContactModal";
import RowMenu from "@/components/RowMenu";
import { usePersonLayer } from "@/components/PersonLayer";
import { openContactCardAction } from "@/app/p/profile-actions";
import ContactFollowups from "@/components/ContactFollowups";
import type { ContactInteraction } from "@/lib/contacts-data";
import { normalize } from "@/lib/text";
import { GsBtn, GsEmpty, GsHead } from "@/components/GroupParts";
import { useUrlParam } from "@/lib/use-url-param";

const PAGE_SIZE = 50;

const KIND_META: Record<ContactKind, { label: string; hue: number }> = {
  grup: { label: "Artista", hue: 290 },
  ruta: { label: "Full de ruta", hue: 220 },
  empresa: { label: "Empresa", hue: 155 },
};
const FILTERS: { kind: "tots" | ContactKind; label: string }[] = [
  { kind: "tots", label: "Tots" },
  { kind: "grup", label: "Músics i crew" },
  { kind: "ruta", label: "Full de ruta" },
  { kind: "empresa", label: "Empreses" },
];

// Membre trobat als grups amb aquest nom: instruments (músic) o funcions
// (crew), combinats de tots els grups on toca — perquè les bombolles concordin amb la seva fitxa. Els
// grups que la persona ha amagat del seu propi perfil ("hiddenBandIds") no
// hi compten, perquè Contactes mostri el mateix que el seu perfil públic.
function bandBadgesFor(name: string, allBands: Band[], hiddenBandIds: string[] = []) {
  const instruments: string[] = [];
  const functions: string[] = [];
  const bandNames: string[] = [];
  const seenI: Record<string, boolean> = {};
  const seenF: Record<string, boolean> = {};
  const seenB: Record<string, boolean> = {};
  let inBands = false;
  let isMusician = false;
  let isCrew = false;
  allBands.forEach((b) => {
    if (hiddenBandIds.includes(b.id)) return;
    let inThisBand = false;
    (b.members || []).forEach((p) => {
      if (p.name !== name) return;
      inBands = true; inThisBand = true; isMusician = true;
      const list = p.instruments && p.instruments.length ? p.instruments : splitInstruments(p.role);
      list.forEach((i) => { const k = i.toLowerCase(); if (!seenI[k]) { seenI[k] = true; instruments.push(i); } });
    });
    (b.crew || []).forEach((p) => {
      if (p.name !== name) return;
      inBands = true; inThisBand = true; isCrew = true;
      splitInstruments(p.role).forEach((fn) => { const k = fn.toLowerCase(); if (!seenF[k]) { seenF[k] = true; functions.push(fn); } });
    });
    if (inThisBand) {
      const k = b.name.toLowerCase();
      if (!seenB[k]) { seenB[k] = true; bandNames.push(b.name); }
    }
  });
  return { inBands, isMusician, isCrew, instruments, functions, bandNames };
}

// Telèfon/correu "del perfil": el primer que no sigui buit entre totes les
// seves pertinences a grups (músic o crew) — com a la
// seva fitxa. Es fa servir només com a valor per defecte a la fila/edició de
// Contactes — mai es desa de tornada aquí, només al contacte mateix.
function profileContactFor(name: string, allBands: Band[]): { phone: string; email: string } {
  let phone = "";
  let email = "";
  for (const b of allBands) {
    const m = (b.members || []).concat(b.crew || []).find((p) => p.name === name);
    if (m?.phone && !phone) phone = m.phone;
    if (m?.email && !email) email = m.email;
    if (phone && email) break;
  }
  return { phone, email };
}

// "embedded": dins d'una altra pàgina (pestanya Contactes de l'Agència) —
// sense el fons "glow" propi, que ja el posa la pàgina que la conté.
// "bandId": només els d'aquest grup.
// "canEdit": la llista és de tota l'agència i només l'edita el gestor; un
// músic amb el permís la consulta, truca i escriu.
export default function ContactesView({ contacts, allBands, photosByName = {}, bandId, interactions = [], hiddenBandsByName = {}, embedded = false, canEdit = true }: { contacts: Contact[]; allBands: Band[]; photosByName?: Record<string, string>; bandId?: string; interactions?: ContactInteraction[]; hiddenBandsByName?: Record<string, string[]>; embedded?: boolean; canEdit?: boolean }) {
  const [search, setSearch] = useState("");
  const [kindFilter, setKindFilter] = useState<"tots" | ContactKind>("tots");
  const [openId, setOpenId] = useState<string | null>(null), [cardId, setCardId] = useState<string | null>(null); // el que s'edita, i la fitxa oberta
  // ?contacte=<id> (el cercador de la capçalera) obre directament la fitxa d'aquell contacte.
  // La fitxa d'algú dels grups pren el seu lloc a l'adreça: enrere no el torna a obrir.
  useUrlParam("contacte", (id) => {
    const c = contacts.find((x) => x.id === id), q = new URLSearchParams(window.location.search);
    if (!c || !inBands(c)) return setCardId(id);
    if (!q.has("contacte")) return;
    q.delete("contacte");
    window.history.replaceState(null, "", window.location.pathname + (q.size ? "?" + q : ""));
    openCard(c);
  });
  const person = usePersonLayer(bandId, (who) => openContactCardAction(who, bandId));
  const [creating, setCreating] = useState(false);
  const router = useRouter();
  const [removing, setRemoving] = useState<Contact | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [visible, setVisible] = useState(PAGE_SIZE);

  const badgesByName = useMemo(() => {
    const map: Record<string, ReturnType<typeof bandBadgesFor>> = {};
    contacts.forEach((c) => {
      if (c.kinds.includes("grup")) map[c.name] = bandBadgesFor(c.name, allBands, hiddenBandsByName[normalize(c.name)] || []);
    });
    return map;
  }, [contacts, allBands, hiddenBandsByName]);

  // Cerca sense distingir accents ni majúscules.
  const q = normalize(search.trim());
  const list = contacts.filter((c) => {
    if (kindFilter !== "tots" && !c.kinds.includes(kindFilter)) return false;
    if (!q) return true;
    const info = badgesByName[c.name];
    const typeLabels = c.kinds.includes("grup")
      ? [info?.isMusician && "artista", info?.isCrew && "crew"].filter(Boolean).join(" ")
      : c.kinds.map((k) => KIND_META[k]?.label || k).join(" ");
    return (
      normalize(c.name).includes(q) ||
      normalize(c.company).includes(q) ||
      normalize(c.phone).includes(q) ||
      normalize(c.email).includes(q) ||
      normalize(c.role).includes(q) ||
      normalize(typeLabels).includes(q) ||
      (info?.instruments.some((i) => normalize(i).includes(q)) ?? false) ||
      (info?.functions.some((f) => normalize(f).includes(q)) ?? false) ||
      (info?.bandNames.some((b) => normalize(b).includes(q)) ?? false)
    );
  });

  useEffect(() => { setVisible(PAGE_SIZE); }, [search, kindFilter]);

  const openContact = openId ? contacts.find((c) => c.id === openId) || null : null;

  // En tocar algú del grup surt la seva fitxa; els altres, la del contacte.
  const photoOf = (c: Contact) => (c.kinds.includes("grup") && photosByName[normalize(c.name)]) || "";
  function inBands(c: Contact) { return c.kinds.includes("grup") && !!badgesByName[c.name]?.inBands; }
  function openCard(c: Contact) {
    const info = badgesByName[c.name], known = profileContactFor(c.name, allBands);
    person.open({
      name: c.name, photo: photoOf(c), phone: known.phone || c.phone, email: known.email || c.email,
      does: [...info.instruments.map((name) => ({ name, crew: false })), ...info.functions.map((name) => ({ name, crew: true }))],
    });
  }
  const tagsOf = (c: Contact) => {
    const info = badgesByName[c.name];
    return !c.kinds.includes("grup") ? c.kinds.map((k) => KIND_META[k] || { label: k, hue: 258 })
      : [...(info?.isMusician || !info?.isCrew ? [KIND_META.grup] : []), ...(info?.isCrew ? [{ label: "Crew", hue: 70 }] : [])];
  };
  const pills = (c: Contact) => tagsOf(c).map((k) => <span key={k.label} className="gr-pill" style={{ "--hue": k.hue } as React.CSSProperties}>{k.label}</span>);
  const shownCard = cardId ? contacts.find((c) => c.id === cardId) || null : null;

  const followups = <ContactFollowups contacts={contacts} interactions={interactions} canEdit={canEdit} />;
  const filters = FILTERS.map((f) => ({ ...f, n: f.kind === "tots" ? contacts.length : contacts.filter((c) => c.kinds.includes(f.kind as ContactKind)).length })).filter((f) => f.n > 0);
  // Els seguiments pendents, a dalt de tot; si no n'hi ha cap, a sota.
  const pending = interactions.some((i) => i.nextDate && !i.done);

  return (
    <div className={"gs" + (embedded ? "" : " glow")} style={{ "--hue": 230 } as React.CSSProperties}>
      {!embedded && <div className="glow-blooms" aria-hidden="true"></div>}
      {pending && followups}
      <section>
        <GsHead title="Contactes" n={contacts.length}>
          {canEdit && <GsBtn icon="plus" label="Nou contacte" text="Contacte" look="main" onClick={() => setCreating(true)} data-help="contacte-nou" />}
        </GsHead>
        {contacts.length > 0 && (
          <label className="gs-find">
            <Icon name="search" />
            <input type="search" placeholder="Cerca nom, instrument, empresa…" aria-label="Cerca contactes" value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
        )}
        {filters.length > 2 && (
          <div className="gs-chips gs-filters" role="group" aria-label="Quins contactes">
            {filters.map((f) => (
              <button key={f.kind} type="button" className={"ev-chip" + (kindFilter === f.kind ? " on" : "")} aria-pressed={kindFilter === f.kind} onClick={() => setKindFilter(f.kind)}>{f.label}<small>{f.n}</small></button>
            ))}
          </div>
        )}

        {list.length ? (
          <div className="contactes-list">
            <div className="t-row t-head contactes-cols">
              <div>Nom</div><div>Tipus</div><div>Instrument/càrrec</div><div>Grup/Empresa</div><div>Telèfon</div><div>Correu</div><div></div>
            </div>
            <div className="table-wrap no-clip">
              {list.slice(0, visible).map((c) => {
                const info = badgesByName[c.name], person = c.kinds.includes("grup"), profile = person ? profileContactFor(c.name, allBands) : null;
                // Qui té compte d'Escenari: el que hi ha posat ell mana, i aquí no es pot editar.
                const own = !!c.linked && !!info?.inBands, phone = (own && profile?.phone) || c.phone || profile?.phone || "", email = (own && profile?.email) || c.email || profile?.email || "";
                const place = person ? info?.bandNames.join(", ") : c.company, open = () => (inBands(c) ? openCard(c) : setCardId(c.id));
                // Al mòbil, l'etiqueta va al costat del nom; a l'ordinador té la seva columna.
                const tags = (where: string) => <div className={"ct-kinds " + where}>{pills(c)}</div>;
                return (
                  <div key={c.id} className={"t-row contactes-cols clickable"} style={{ "--hue": tagsOf(c)[0]?.hue ?? 258 } as React.CSSProperties} onClick={open}>
                    <div className="ct-name"><img src={photoOf(c) ? `/api/file/${photoOf(c)}` : personPhotoDataUri(c.name)} alt="" loading="lazy" /><div className="ct-who"><button type="button">{c.name}</button>{own && <VerifiedTick size={14} title="Té compte d'Escenari: les dades són les del seu compte" />}{tags("phone")}</div></div>
                    <div className="ct-sub">
                      {tags("desk")}
                      <div className="ct-does" title={[...(info?.instruments || []), ...(info?.functions || [])].join(" · ") || undefined}>
                        {[...(info?.instruments || []), ...(info?.functions || [])].map((x) => <span key={x} className="ct-it">{x}</span>)}
                        {!info?.instruments.length && !info?.functions.length && c.role}
                      </div>
                      <div className={"ct-place" + (person ? " of-band" : "")}>{place}</div>
                    </div>
                    <div className="ct-acts" onClick={(e) => e.stopPropagation()}>
                      <div>{phone && <a className="ct-link" href={`tel:${phone.replace(/\s/g, "")}`} title={`Truca: ${phone}`} aria-label={`Truca a ${c.name}: ${phone}`}><Icon name="phone" /><span>{phone}</span></a>}</div>
                      <div>{email && <a className="ct-link" href={`mailto:${email}`} title={`Escriu a ${email}`} aria-label={`Escriu a ${c.name}: ${email}`}><Icon name="mail" /><span>{email}</span></a>}</div>
                      <div className="ct-more">
                        {c.address && <a className="gs-ghost" title={`Mapa: ${c.address}`} aria-label={`${c.name} al mapa`} href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c.address)}`} target="_blank" rel="noreferrer"><Icon name="pin" /></a>}
                        {canEdit && !own && <button type="button" className="gs-ghost" title="Edita el contacte" aria-label={`Edita el contacte de ${c.name}`} onClick={() => setOpenId(c.id)}><Icon name="pencil" /></button>}
                        {canEdit && <button type="button" className="gs-ghost" title="Elimina el contacte" aria-label={`Elimina el contacte de ${c.name}`} onClick={() => setRemoving(c)}><Icon name="trash" /></button>}
                      </div>
                      {/* Al mòbil, només els tres punts: trucar i escriure és a la fitxa. */}
                      {canEdit && <div className="ct-dots"><RowMenu name={c.name} className="gs-ghost" items={[
                        ...(own ? [] : [{ icon: "pencil" as const, label: "Edita", onClick: () => setOpenId(c.id) }]),
                        { icon: "trash", label: "Elimina", danger: true, onClick: () => setRemoving(c) },
                      ]} /></div>}
                    </div>
                  </div>
                );
              })}
            </div>
            {visible < list.length && (
              <button type="button" className="gs-more" onClick={() => setVisible((v) => v + PAGE_SIZE)}>
                Mostra&apos;n {Math.min(PAGE_SIZE, list.length - visible)} més (en queden {list.length - visible})
              </button>
            )}
          </div>
        ) : <GsEmpty icon="users">{contacts.length ? "Cap contacte coincideix amb la cerca" : "Encara no hi ha cap contacte"}</GsEmpty>}
      </section>
      {!pending && followups}

      {removing && (
        <ConfirmDialog
          title="Eliminar el contacte?" message={<>S&apos;eliminarà <strong>{removing.name}</strong> dels contactes.</>} busy={removeBusy}
          onCancel={() => setRemoving(null)}
          onConfirm={async () => {
            setRemoveBusy(true);
            await deleteContactAction(removing.id);
            setRemoveBusy(false);
            setRemoving(null);
            router.refresh();
          }}
        />
      )}
      {person.layer}
      {shownCard && (
        <ContactCard contact={shownCard} tags={<span className="cc-tags">{pills(shownCard)}</span>} onClose={() => setCardId(null)}
          onEdit={canEdit && !shownCard.linked ? () => { setCardId(null); setOpenId(shownCard.id); } : undefined} />
      )}
      {openContact && (
        <ContactModal
          key={openContact.id} contact={openContact} onClose={() => setOpenId(null)}
          defaults={openContact.kinds.includes("grup") ? profileContactFor(openContact.name, allBands) : undefined}
        />
      )}
      {creating && <ContactModal key="new" contact={null} onClose={() => setCreating(false)} />}
    </div>
  );
}
