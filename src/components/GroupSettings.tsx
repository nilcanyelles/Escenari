"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { Band } from "@/lib/types";
import { memberPerms } from "@/lib/perms";
import { normalize } from "@/lib/text";
import { bandColor, personPhotoDataUriColored } from "@/lib/tags";
import { CURRENCIES, formatCurrency } from "@/lib/format";
import { currencyOf } from "@/lib/route-sheet";
import { AGENCY_DEFAULT_PCT } from "@/lib/payouts";
import { leaveBandAction, leaveChoicesAction, type LeaveChoices } from "@/app/(artist)/actions";
import { deleteBandAction } from "@/app/(app)/grup/actions";
import { bandContentsAction, saveBandPctAction, saveBandRateAction, type BandContents } from "@/app/(app)/grup/settings-actions";
import ConfirmDialog from "@/components/ConfirmDialog";
import Icon from "@/components/Icon";
import NumberField from "@/components/NumberField";
import { GROUP_TABS, helpMark, type HomeTab } from "@/components/GroupHome";
import { GsBtn } from "@/components/GroupParts";
import { goGroup } from "@/lib/band-cookie";
import { paths } from "@/lib/paths";

// La configuració del grup, que s'obre amb l'engranatge de l'Inici: una llista de
// seccions, cadascuna amb la seva pantalla. Només hi entra qui administra el grup.
export const SETTINGS = ["dades", "permisos", "valors", "diners"] as const;
const hue = (h: number) => ({ "--hue": h }) as CSSProperties;
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function SettingsList({ band, onOpen, children }: { band: Band; children?: ReactNode; onOpen: (t: HomeTab) => void }) {
  const people = [...new Map([...band.members, ...band.crew].map((p) => [normalize(p.name), p])).values()];
  const admins = people.filter((p) => memberPerms(p).admin).length, own = Object.values(band.defaultRouteSheet || {}).some((v) => Array.isArray(v) && v.length);
  const pct = band.agencyPct === undefined ? "" : ` · ${band.agencyPct ?? AGENCY_DEFAULT_PCT} % de comissió`;
  const says: Record<(typeof SETTINGS)[number], string> = {
    dades: "Nom, logo, portada i descripció",
    permisos: `${count(people.length, "persona", "persones")} · ${admins ? count(admins, "admin", "admins") : "cap admin"}`,
    valors: own ? "Els camps propis del grup" : "Els camps d'Escenari",
    diners: (band.rate ? formatCurrency(band.rate, currencyOf({ routeSheet: band.defaultRouteSheet })) : "Sense caixet fixat") + pct,
  };
  return (
    <div className="gc-page gs-list">
      {SETTINGS.map((t) => (
        <div key={t} className="gs-card gc-row" style={hue(GROUP_TABS[t].hue)}>
          <button type="button" className="gr-hit" aria-label={"Obre " + GROUP_TABS[t].label} data-help={helpMark[t]} onClick={() => onOpen(t)} />
          <span className="gr-ic"><Icon name={GROUP_TABS[t].icon} size={18} /></span>
          <div className="gs-t"><b>{GROUP_TABS[t].label}</b><small>{says[t]}</small></div>
          <svg className="gc-go" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
        </div>
      ))}
      {children}
    </div>
  );
}

/** El caixet i la comissió amb què surten els bolos nous. El caixet, només el canvia qui gestiona el grup. */
export function GroupMoney({ band, isManager }: { band: Band; isManager: boolean }) {
  const router = useRouter();
  const [saved, setSaved] = useState(""), [error, setError] = useState("");
  async function put(what: string, save: () => Promise<{ ok: boolean; error?: string }>) {
    setSaved(""); setError("");
    const res = await save().catch(() => ({ ok: false, error: "" }));
    if (!res.ok) return setError(res.error || "No s'ha pogut desar. Torna-ho a provar.");
    setSaved(what);
    router.refresh();
  }
  const state = (what: string) => saved === what && <small className="gc-saved" role="status"><Icon name="check" size={13} /> Desat</small>;
  return (
    <div className="gc-page gs-list">
      <label className="gs-card gc-row gc-field" style={hue(155)} data-help="grup-caixet">
        <span className="gr-ic"><Icon name="euro" size={18} /></span>
        <span className="gs-t"><b>Caixet habitual</b>{state("rate") || <small>{isManager ? "El que porten posat els bolos nous" : "El canvia qui gestiona el grup"}</small>}</span>
        <span className="gc-num"><NumberField className="field-input" value={band.rate} placeholder="0" aria-label="Caixet habitual" disabled={!isManager} onCommit={(v) => put("rate", () => saveBandRateAction(band.id, v))} /><i>{CURRENCIES[currencyOf({ routeSheet: band.defaultRouteSheet })].sign}</i></span>
      </label>
      {band.agencyPct !== undefined && (
        <label className="gs-card gc-row gc-field" style={hue(290)} data-help="grup-comissio">
          <span className="gr-ic"><Icon name="building" size={18} /></span>
          <span className="gs-t"><b>Comissió de l&apos;agència</b>{state("pct") || <small>La que porten posada els bolos nous</small>}</span>
          <span className="gc-num"><NumberField className="field-input" decimals={1} showZero value={band.agencyPct ?? AGENCY_DEFAULT_PCT} aria-label="Comissió de l'agència, en percentatge" onCommit={(v) => put("pct", () => saveBandPctAction(band.id, v))} /><i>%</i></span>
        </label>
      )}
      {error && <p className="gs-error" role="alert">{error}</p>}
      <p className="gc-note"><Icon name="check" size={14} /> Els bolos que ja hi ha no canvien.</p>
    </div>
  );
}

/** Sortir d'un grup, preguntant-ho. Un admin hi tria qui ho serà quan marxi, entre qui hi té compte. */
export function LeaveDialog({ band, manages, photosByName = {}, onInvite, onClose }: { band: Band; manages: boolean; photosByName?: Record<string, string>; onInvite?: () => void; onClose: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [who, setWho] = useState<LeaveChoices | null>(manages ? { ask: false, stuck: false, people: [] } : null), [next, setNext] = useState(""), [turn, setTurn] = useState(0);
  useEffect(() => {
    if (manages) return;
    let on = true;
    leaveChoicesAction(band.id).then((c) => { if (on) { setWho(c); setNext((n) => (c.people.some((p) => p.account && p.name === n) ? n : c.people.find((p) => p.admin)?.name || "")); } })
      .catch(() => { if (on) setError("No s'ha pogut carregar l'equip. Torna-ho a provar."); });
    return () => { on = false; };
  }, [band.id, manages, turn]);
  const c1 = band.color1 || bandColor(band.id).color, c2 = band.color2 || bandColor(band.id + "x").color;
  return (
    <ConfirmDialog
      title={`Vols sortir de ${band.name}?`}
      message={<>
        {who?.stuck ? <>Ets l&apos;únic admin i ningú més del grup no té compte a Escenari. Primer has de convidar algú.</>
          : manages
          ? <>Deixaràs de ser a l&apos;equip i a les convocatòries. Com que el portes des de l&apos;agència, <strong>el continuaràs gestionant</strong>.</>
          : <>Deixaràs de veure&apos;n els esdeveniments, les cançons i la resta. Només hi tornaràs a entrar si et conviden.</>}
        {who?.ask && (
          <div className="gl-next" role="radiogroup" aria-label="Qui serà admin quan marxis?">
            <b>Qui serà admin quan marxis?</b>
            <div>
              {[...who.people].sort((a, b) => Number(b.account) - Number(a.account)).map((p) => {
                const photo = photosByName[normalize(p.name)];
                return (
                  <button key={p.name} type="button" role="radio" aria-checked={next === p.name} disabled={!p.account || busy} onClick={() => { setNext(p.name); setError(""); }}>
                    <img src={photo ? `/api/file/${photo}` : personPhotoDataUriColored(p.name, c1, c2)} alt="" />
                    <span>{p.name}{!p.account ? <small>Encara no té compte</small> : p.admin && <small>Ja n&apos;és admin</small>}</span>
                    <i>{next === p.name && <Icon name="check" size={14} />}</i>
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {error && <div className="fin-neg" role="alert" style={{ fontSize: 13.5, marginTop: 10 }}>{error}</div>}
      </>}
      confirmLabel={who?.stuck ? "Convida algú" : "Surt del grup"} danger={!who?.stuck} busy={busy} blocked={!who || (who.ask && !next)}
      onCancel={onClose}
      onConfirm={async () => {
        if (who?.stuck) { onClose(); onInvite?.(); return; }
        setBusy(true); setError("");
        const res = await leaveBandAction(band.id, who?.ask ? next : "").catch(() => ({ ok: false, error: "", stillManages: false }));
        setBusy(false);
        if (!res.ok) { setError(res.error || "No s'ha pogut fer. Torna-ho a provar."); setTurn((t) => t + 1); return; }
        onClose();
        if (!res.stillManages) window.location.assign(paths.entry); // l'entrada de l'app: obre un altre dels seus grups
        else router.refresh();
      }}
    />
  );
}

/** El que es perd en eliminar un grup, en poques paraules. */
export const lossOf = (c: BandContents): string[] =>
  ([[c.events, "esdeveniment", "esdeveniments"], [c.invoices, "factura", "factures"], [c.songs, "cançó", "cançons"], [c.setlists, "setlist", "setlists"], [c.riders, "rider", "riders"]] as [number, string, string][])
    .filter(([n]) => n > 0).map((x) => count(...x));

const ALL = ["Tots els esdeveniments", "Les factures", "Les cançons, les setlists i els riders"]; // si no s'han pogut comptar

/** Sortir del grup i eliminar-lo: dos botons al final de la configuració. Cadascú hi veu el que pot fer. */
export function GroupExits({ band, inTeam, manages, canDelete, photosByName, onInvite }: { band: Band; inTeam: boolean; manages: boolean; canDelete: boolean; photosByName: Record<string, string>; onInvite: () => void }) {
  const router = useRouter();
  const [ask, setAsk] = useState<"" | "leave" | "delete">("");
  const [loss, setLoss] = useState<string[] | null>(null);
  const [text, setText] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  function openDelete() {
    setText(""); setError(""); setLoss(null); setAsk("delete");
    bandContentsAction(band.id).then((c) => setLoss(c ? lossOf(c) : ALL)).catch(() => setLoss(ALL));
  }
  async function remove() {
    if (text.trim() !== band.name) return setError("El nom no coincideix.");
    setBusy(true);
    const res = await deleteBandAction(band.id, text.trim()).catch(() => ({ ok: false, error: "" }));
    if (!res.ok) { setError(res.error || "No s'ha pogut eliminar."); setBusy(false); return; }
    goGroup("", paths.home()); // s'acaba a l'agència
  }
  return (
    <div className="gc-exits">
      {inTeam && <GsBtn icon="exit" label="Surt del grup" text="Surt del grup" look="danger" data-help="grup-surt" onClick={() => setAsk("leave")} />}
      {canDelete && <GsBtn icon="trash" label="Eliminar grup" text="Eliminar grup" look="danger" data-help="grup-elimina" onClick={openDelete} />}
      {ask === "leave" && <LeaveDialog band={band} manages={manages} photosByName={photosByName} onInvite={onInvite} onClose={() => setAsk("")} />}
      {ask === "delete" && (
        <ConfirmDialog
          title={`Vols eliminar ${band.name}?`}
          message={<>
            <p style={{ margin: "0 0 10px" }}>S&apos;esborrarà per a tothom i no es podrà recuperar:</p>
            <div className="gc-loss" role="status">
              {!loss ? <span className="gr-pill">Comptant…</span> : [...loss, "L'equip, els permisos i les formacions"].map((t) => <span key={t} className="gr-pill">{t}</span>)}
            </div>
            <label>
              <span style={{ display: "block", margin: "14px 0 6px" }}>Escriu <strong>{band.name}</strong> per confirmar-ho.</span>
              <input className="field-input" style={{ width: "100%" }} placeholder={band.name} value={text} onChange={(e) => { setText(e.target.value); setError(""); }} />
            </label>
            {error && <div className="fin-neg" role="alert" style={{ fontSize: 13, marginTop: 8 }}>{error}</div>}
          </>}
          confirmLabel="Eliminar el grup" busy={busy}
          onCancel={() => setAsk("")} onConfirm={remove}
        />
      )}
    </div>
  );
}
