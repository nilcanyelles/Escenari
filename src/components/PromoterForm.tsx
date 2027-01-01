"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import ConfirmDialog from "@/components/ConfirmDialog";
import DeleteButton from "@/components/DeleteButton";
import Dropdown from "@/components/Dropdown";
import FoldTitle from "@/components/FoldTitle";
import Icon, { type IconName } from "@/components/Icon";
import { SectionIcon } from "@/components/RouteSheetFields";
import { InfoButton, ShareButton, type InfoRow } from "@/components/ShareBits";
import {
  clearShareLinkCodeAction, createDefaultShareLinkAction, revokeShareLinkAction, sendShareLinkEmailAction, setShareLinkCodeAction, updateShareLinkRecipientAction, type CodeValidity,
} from "@/app/(app)/concerts/share-actions";
import { capitalize, formatDate, formatDateFull, formatDateShort } from "@/lib/format";
import { answersBySection } from "@/lib/share-answers";
import { shareLinkCodeStatus, type ShareLink } from "@/lib/share-data";
import { copyText, openUrl } from "@/lib/share-out";
import { cleanRecipient, followsContact, sameEmail, type Recipient } from "@/lib/share-recipient";
import { SHARE_SECTION_ICON_TITLE, SHARE_SECTION_LABELS, shareSectionsLabel, type ShareSection } from "@/lib/share-sections";
import type { Concert } from "@/lib/types";
import { paths } from "@/lib/paths";

// Un text per a cada part del requadre, en el mateix ordre.
const HELP: InfoRow[] = [
  { icon: "edit", text: "El promotor hi omple el que falta, i queda posat a la fitxa i al full de ruta." },
  { icon: "lock", text: "Per entrar-hi cal el codi d'accés. Toca'l per copiar-lo." },
  { icon: "clock", text: "Mentre el codi sigui vàlid, hi pot tornar a entrar i canviar-ho." },
  { icon: "eye", text: "A «Més opcions» veuràs si l'ha obert i què hi ha respost." },
];
const VALIDITY: [CodeValidity, string][] = [["7", "1 setmana"], ["14", "2 setmanes"], ["30", "1 mes"], ["90", "3 mesos"], ["event", "Fins al dia de l'actuació"]];

// El dia d'un moment, igual al servidor i al navegador; amb l'any, si no és aquest.
function day(iso: string): string {
  const of = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });
  const date = of(new Date(iso));
  return date.slice(0, 4) === of(new Date()).slice(0, 4) ? formatDateShort(date) : formatDate(date);
}

type Shared = {
  concert: Concert;
  contact: { name: string; email: string }; // el de la fitxa, encara que no s'hagi desat
  savedContact: { name: string; email: string };
  onSaveGig: () => Promise<void>;
  emailReady: boolean;
};

// Compartir el formulari del promotor: el mateix a l'ordinador i al mòbil. A la
// vista, el codi i les quatre maneres de fer-lo arribar; la resta, a
// «Més opcions». Un enllaç de tot el formulari; si s'elimina, se'n pot tornar a fer un.
export default function PromoterForm({ links, limit, ...shared }: Shared & {
  links: ShareLink[]; // els actius
  limit: ReactNode; // l'avís del pla, si ja no s'hi pot fer cap més enllaç
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function create() {
    setBusy(true); setError("");
    try {
      const r = await createDefaultShareLinkAction(shared.concert.id);
      if (r.error) setError(r.error);
      router.refresh();
    } catch { setError("No s'ha pogut crear l'enllaç. Torna-ho a provar."); } finally { setBusy(false); }
  }
  return (
    <section className="cd-fsec sh-form" id="cd-comparteix" data-help="bolo-promotor">
      <div className="cd-fsec-head">
        <FoldTitle>Formulari del promotor</FoldTitle>
        <InfoButton title="Formulari del promotor" rows={HELP} />
      </div>
      <div className="cd-fbox">
        {links.map((l, i) => <PromoterLink key={l.id} link={l} first={i === 0} several={links.length > 1} {...shared} />)}
        {!links.length && (limit || (
          <div className="sh-none">
            <span className="t-dim">No hi ha cap enllaç actiu.</span>
            <button type="button" className="btn-save" disabled={busy} onClick={create} data-help="promotor-crea"><Icon name="link" /> {busy ? "Creant…" : "Crear enllaç"}</button>
          </div>
        ))}
        {error && <div className="sh-error" role="alert">{error}</div>}
      </div>
    </section>
  );
}

type Ask = "" | "codi" | "correu" | "desa" | "sense" | "apagat" | "elimina";

function PromoterLink({ link: l, first, several, concert, contact, savedContact, onSaveGig, emailReady }: Shared & { link: ShareLink; first: boolean; several: boolean }) {
  const router = useRouter();
  const [ask, setAsk] = useState<Ask>("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<"" | "copiat" | "codi" | "enviat">("");
  const [more, setMore] = useState(false);
  const [codeMenu, setCodeMenu] = useState(false);
  const [validity, setValidity] = useState<CodeValidity>("event");
  const [edit, setEdit] = useState<Recipient | null>(null);
  const [section, setSection] = useState<ShareSection | null>(null);

  const url = () => window.location.origin + paths.links.form(l.id);
  const code = shareLinkCodeStatus(l);
  // El destinatari segueix el contacte del bolo mentre ningú no l'hagi canviat a mà.
  const own = cleanRecipient({ name: l.recipientName, email: l.recipientEmail });
  const follows = followsContact(own, savedContact);
  const to = follows ? cleanRecipient(contact) : own;
  const unsaved = follows && (to.name !== savedContact.name.trim() || !sameEmail(to.email, savedContact.email));

  const flash = (what: "copiat" | "codi" | "enviat") => { setDone(what); window.setTimeout(() => setDone((v) => (v === what ? "" : v)), 1800); };
  async function run(fn: () => Promise<void>, fail: string) {
    setBusy(true); setError("");
    try { await fn(); } catch { setError(fail); } finally { setBusy(false); }
  }
  // Sense un codi actiu no es comparteix: s'avisa i es pot generar allà mateix.
  const withCode = (fn: () => void) => { setError(""); if (code !== "vigent") { setValidity("event"); setAsk("codi"); } else fn(); };

  const text = () => `Hola${to.name ? " " + to.name : ""}! Ens falten dades del concert de ${concert.bandName} (${capitalize(formatDateFull(concert.date))}${concert.city ? ", " + concert.city : ""}). Les pots omplir aquí: ${url()}${code === "vigent" ? ` El codi d'accés és: ${l.accessCode}` : ""}`;
  const copy = () => { void copyText(url()).then((ok) => (ok ? flash("copiat") : setError(`No s'ha pogut copiar. L'enllaç és ${url()}`))); };
  const copyCode = () => { setError(""); void copyText(l.accessCode || "").then((ok) => (ok ? flash("codi") : setError("No s'ha pogut copiar el codi."))); };
  const mail = () => setAsk(!emailReady ? "apagat" : unsaved ? "desa" : to.email ? "correu" : "sense");
  const saveCode = () => run(async () => { await setShareLinkCodeAction(l.id, validity); setCodeMenu(false); setAsk(""); router.refresh(); }, "No s'ha pogut generar el codi. Torna-ho a provar.");
  const saveRecipient = (r: Recipient, typed = true) => {
    if (typed && r.email.trim() && !/^\S+@\S+\.\S+$/.test(r.email.trim())) { setError("Revisa l'adreça de correu."); return; }
    void run(async () => { await updateShareLinkRecipientAction(l.id, r.name, r.email); setEdit(null); router.refresh(); }, "No s'ha pogut desar el destinatari. Torna-ho a provar.");
  };

  const validityPicker = (
    <Dropdown className="field-input compact-field" value={validity} onChange={(e) => setValidity(e.target.value as CodeValidity)}>
      {VALIDITY.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
    </Dropdown>
  );
  const step = (icon: IconName, label: string, when: string | null, extra = "", hint = "") => (
    <li className={when ? "on" : ""} title={when ? hint : undefined}>
      <span className="sh-step-ico"><Icon name={icon} /></span>
      <b>{label}</b><span>{when ? <>{extra && <>{extra} · </>}{day(when)}</> : <><span aria-hidden="true">—</span><span className="sr-only">Pendent</span></>}</span>
    </li>
  );
  // Només el que s'ha respost des del formulari, mai el que ja era a la fitxa.
  const tracks = answersBySection(l.answers), shown = tracks.find((t) => t.key === section);
  const lastAnswer = l.answers.reduce((d, a) => (a.at > d ? a.at : d), "") || null;

  return (
    <div className="sh-link">
      {several && <div className="sh-scope">{shareSectionsLabel(l.sections) === "Tot" ? "Tot el formulari" : shareSectionsLabel(l.sections)}</div>}
      <div className="sh-main">
        <div className={"sh-code " + code}>
          {code === "vigent" ? (
            <button type="button" className={"sh-code-copy" + (done === "codi" ? " done" : "")} title="Copia el codi d'accés" onClick={copyCode}>
              <Icon name={done === "codi" ? "check" : "lock"} /><span className="sr-only">Copia el codi d&apos;accés: </span><code>{l.accessCode}</code>
              <span className="sh-code-until">{done === "codi" ? "Copiat" : <>fins al {day(l.codeExpiresAt!)}</>}</span>
            </button>
          ) : <><Icon name="lock" /><span className="sh-code-until">{code === "caducat" ? "Codi caducat" : "Sense codi"}</span></>}
          {code === "cap" ? <button type="button" className="sh-pill" aria-expanded={codeMenu} onClick={() => setCodeMenu(!codeMenu)}>Genera codi</button> : <>
            <button type="button" className="sh-mini" title="Regenera el codi" aria-label="Regenera el codi" aria-expanded={codeMenu} onClick={() => setCodeMenu(!codeMenu)}><Icon name="refresh" /></button>
            <button type="button" className="sh-mini" title="Treu el codi" aria-label="Treu el codi" disabled={busy}
              onClick={() => run(async () => { setCodeMenu(false); await clearShareLinkCodeAction(l.id); router.refresh(); }, "No s'ha pogut treure el codi. Torna-ho a provar.")}><Icon name="x" /></button>
          </>}
        </div>
        <div className="sh-icons">
          <ShareButton icon="whatsapp" tone="wa" label="Envia per WhatsApp" onClick={() => withCode(() => void openUrl(`https://wa.me/?text=${encodeURIComponent(text())}`))} />
          <ShareButton icon="mail" label="Envia per correu" done={done === "enviat" ? "Enviat" : ""} onClick={() => withCode(mail)} />
          <ShareButton icon="external" label="Obre el formulari" onClick={() => window.open(url(), "_blank")} />
          <ShareButton icon="link" label="Copia l'enllaç" done={done === "copiat" ? "Copiat" : ""} onClick={() => withCode(copy)} />
        </div>
      </div>
      {codeMenu && (
        <div className="sh-code-menu"><span className="t-dim">Vàlid</span>{validityPicker}
          <button type="button" className="btn-save" disabled={busy} onClick={saveCode}>{busy ? "Generant…" : "Genera"}</button></div>
      )}
      <span className="sr-only" role="status">{done === "copiat" ? "Enllaç copiat" : done === "codi" ? "Codi copiat" : done === "enviat" ? "Correu enviat" : ""}</span>
      {error && !ask && <div className="sh-error" role="alert">{error}</div>}
      {first && <p className="sh-note"><Icon name="alert" /> Envia&apos;l només a gent de l&apos;organització</p>}
      <button type="button" className="sh-more" aria-expanded={more} onClick={() => setMore(!more)}>
        Més opcions
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {more && (
        <div className="sh-options">
          <div className="sh-block">
            <h4>Seguiment</h4>
            <ol className="sh-steps">
              {l.emailSentAt && step("mail", "Enviat", l.emailSentAt, "", "Correu enviat")}
              {step("eye", "Obert", l.lastOpenedAt, l.openCount > 1 ? `${l.openCount} cops` : "", l.openCount > 1 ? "L'últim cop que s'ha obert" : "")}
              {step("check", "Respost", lastAnswer, "", "L'últim cop que hi ha afegit alguna dada")}
            </ol>
            {tracks.length > 0 ? (
              <div className="sh-chips">
                {tracks.map((t) => (
                  <button key={t.key} type="button" className="sh-chip" aria-expanded={section === t.key} title={t.labels.length === 1 ? "1 resposta" : `${t.labels.length} respostes`} onClick={() => setSection(section === t.key ? null : t.key)}>
                    <SectionIcon title={SHARE_SECTION_ICON_TITLE[t.key]} size={14} />{SHARE_SECTION_LABELS[t.key]} <b>{t.labels.length}</b>
                  </button>
                ))}
              </div>
            ) : (
              // Els enllaços d'abans de tenir aquest registre: se sap quan, però no què.
              <span className="t-dim">{l.submittedAt ? `S'hi va desar alguna cosa el ${day(l.submittedAt)}, quan encara no s'apuntava què.` : "Encara no s'hi ha respost res."}</span>
            )}
            {shown && (
              <ul className="sh-fields" aria-label={SHARE_SECTION_LABELS[shown.key]}>
                {shown.labels.map((f) => <li key={f}><Icon name="check" />{f}</li>)}
              </ul>
            )}
          </div>
          <div className="sh-block">
            <h4>Destinatari</h4>
            {edit ? (
              <form className="sh-edit" onSubmit={(e) => { e.preventDefault(); saveRecipient(edit); }}>
                <input className="field-input" placeholder="Nom" aria-label="Nom del destinatari" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
                <input className="field-input" inputMode="email" autoCapitalize="none" autoFocus placeholder="Correu" aria-label="Correu del destinatari" value={edit.email} onChange={(e) => setEdit({ ...edit, email: e.target.value })} />
                <button type="submit" className="sh-mini ok" title="Desa" aria-label="Desa el destinatari" disabled={busy}><Icon name="check" /></button>
                <button type="button" className="sh-mini" title="Cancel·la" aria-label="Cancel·la" disabled={busy} onClick={() => { setEdit(null); setError(""); }}><Icon name="x" /></button>
              </form>
            ) : (
              <div className="sh-who">
                <span className="sh-tip-ico"><Icon name="user" /></span>
                <div><b>{to.name || to.email || "Encara no n'hi ha cap"}</b>{to.name && <span>{to.email || "Sense correu"}</span>}
                  <small>{follows ? "El contacte del bolo" : "Canviat a mà"}</small></div>
                <button type="button" className="sh-mini" title="Canvia el destinatari" aria-label="Canvia el destinatari" onClick={() => { setError(""); setEdit(to); }}><Icon name="pencil" /></button>
                {!follows && <button type="button" className="sh-pill" disabled={busy} onClick={() => saveRecipient(cleanRecipient(savedContact), false)}>Torna al contacte del bolo</button>}
              </div>
            )}
          </div>
          <DeleteButton className="sh-del" onClick={() => { setError(""); setAsk("elimina"); }}>Eliminar l&apos;enllaç</DeleteButton>
        </div>
      )}

      {ask === "codi" && (
        <ConfirmDialog title="Genera un codi d'accés" confirmLabel={busy ? "Generant…" : "Genera codi"} danger={false} busy={busy} onCancel={() => setAsk("")} onConfirm={saveCode}
          message={<><p className="sh-ask">Abans de compartir, genera un codi d&apos;accés.</p><div className="sh-code-menu"><span className="t-dim">Vàlid</span>{validityPicker}</div>{error && <div className="sh-error" role="alert">{error}</div>}</>} />
      )}
      {ask === "correu" && (
        <ConfirmDialog title="Enviar el formulari per correu?" confirmLabel={busy ? "Enviant…" : "Enviar"} danger={false} busy={busy} onCancel={() => { setError(""); setAsk(""); }}
          onConfirm={() => run(async () => {
            const r = await sendShareLinkEmailAction(l.id, to.email);
            router.refresh();
            if (!r.ok) { setError(r.error || "No s'ha pogut enviar."); return; }
            setAsk(""); flash("enviat");
          }, "No s'ha pogut enviar. Torna-ho a provar.")}
          message={<><div className="sh-to"><Icon name="mail" />{to.name && <b>{to.name}</b>}<span>{to.email}</span></div>
            {l.emailSentAt && <p className="sh-ask t-dim">Ja es va enviar el {day(l.emailSentAt)}.</p>}{error && <div className="sh-error" role="alert">{error}</div>}</>} />
      )}
      {ask === "desa" && (
        <ConfirmDialog title="Primer cal desar el bolo" confirmLabel={busy ? "Desant…" : "Desar el bolo"} danger={false} busy={busy} onCancel={() => { setError(""); setAsk(""); }}
          onConfirm={() => run(async () => { await onSaveGig(); setAsk(to.email ? "correu" : "sense"); }, "No s'ha pogut desar. Torna-ho a provar.")}
          message={<><p className="sh-ask">Has canviat el contacte i encara no s&apos;ha desat.</p>{error && <div className="sh-error" role="alert">{error}</div>}</>} />
      )}
      {ask === "sense" && (
        <ConfirmDialog title="Falta l'adreça de correu" confirmLabel="Posar-la" danger={false} onCancel={() => setAsk("")}
          onConfirm={() => { setAsk(""); setMore(true); setEdit(to); }}
          message={<p className="sh-ask">{follows ? "El contacte del bolo no té cap correu." : "El destinatari no té cap correu."}</p>} />
      )}
      {ask === "apagat" && (
        <ConfirmDialog title="Encara no es poden enviar correus" confirmLabel="Copiar l'enllaç" danger={false} onCancel={() => setAsk("")} onConfirm={() => { setAsk(""); copy(); }}
          message={<p className="sh-ask">El correu no està configurat. El pots enviar per WhatsApp o copiar-ne l&apos;enllaç.</p>} />
      )}
      {ask === "elimina" && (
        <ConfirmDialog title="Eliminar l'enllaç del formulari" confirmLabel="Eliminar l'enllaç" busy={busy} onCancel={() => { setError(""); setAsk(""); }}
          onConfirm={() => run(async () => { await revokeShareLinkAction(l.id); setAsk(""); router.refresh(); }, "No s'ha pogut eliminar. Torna-ho a provar.")}
          message={<>Qui el tingui ja no hi podrà entrar. Les dades que ja hagi omplert no s&apos;esborren.{error && <div className="sh-error" role="alert">{error}</div>}</>} />
      )}
    </div>
  );
}
