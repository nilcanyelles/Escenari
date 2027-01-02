"use client";

import { goGroup } from "@/lib/band-cookie";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Icon, { type IconName } from "@/components/Icon";
import { showSoon } from "@/components/Soon";
import { SOON } from "@/lib/soon";
import { flat, searchTasks, taskVisible, type HelpAccess, type HelpTask } from "@/lib/help";
import { loadTasks, startGuide } from "@/components/Help";
import { openOwnProfile, usePersonLayer } from "@/components/PersonLayer";
import { openCardAction, openPersonCardAction } from "@/app/p/profile-actions";
import type { Found, FoundKind } from "@/lib/search";
import { canLeave } from "@/lib/leave-guard";
import { goTo } from "@/lib/use-url-param";
import { paths } from "@/lib/paths";

// El cercador general: la lupa de la capçalera, Ctrl+K o «/». Porta directe a
// un bolo, un grup, un contacte, una cançó o una persona, i a qualsevol
// pantalla pel seu nom. Només consulta la base de dades quan algú escriu (una
// consulta de lectura, 250 ms després de l'última tecla). Portat del cercador
// d'ACTO (docs/ux-ui-comun.md 3.7, a Zero Infinito).

type Screen = { title: string; detail: string; href: string; other?: string; quiet?: boolean; soon?: boolean };

// Les pantalles de cada vista, per anar-hi escrivint el nom. No toquen la base.
const SCREENS: Record<"manager" | "artist", Screen[]> = {
  manager: [
    { title: "Inici", detail: "Resum", href: paths.entry, other: "resum inicio home portada" },
    { title: "La meva agència", detail: "Tots els grups", href: paths.agency(), other: "agencia tots els grups inici" },
    { title: "Grups de l'agència", detail: "Agència", href: paths.groups, other: "grups bandes crear grup" },
    { title: "Usuaris i permisos", detail: "Agència", href: paths.agency("equip"), other: "membres usuaris permisos convidar gestors equip", quiet: true },
    { title: "Documents de tots els grups", detail: "Agència", href: paths.agency("recursos"), other: "riders vehicles carpetes fitxers documents", quiet: true },
    { title: "Configuració de l'agència", detail: "Nom i logo", href: paths.agency("config"), other: "agencia logo nom ajustos configuracio", quiet: true },
    { title: "Pla i subscripció", detail: "Agència", href: paths.plan, other: "pla subscripcio pagar targeta rebuts preu", quiet: true },
    { title: "La meva disponibilitat", detail: "El teu compte", href: paths.availability, other: "no disponible vacances google calendar calendari agenda calendario" },
    { title: "Esdeveniments", detail: "Bolos i assajos", href: paths.events, other: "bolos concerts assajos actuacions llista" },
    { title: "Calendari", detail: "Esdeveniments", href: paths.calendar(), other: "calendari calendario agenda mes setmana any" },
    { title: "Rutes i gires", detail: "Esdeveniments", href: paths.trips, other: "viatges gires rutes trajectes desplaçaments" },
    { title: "Estadístiques", detail: "Números", href: paths.stats, other: "diners ingressos despeses catxets xifres", soon: SOON.stats },
    { title: "Facturació", detail: "Factures", href: paths.invoices(), other: "factures cobraments facturas" },
    { title: "Contactes", detail: "Promotors, sales i proveïdors", href: paths.contacts(), other: "promotors ajuntaments sales contactos" },
    { title: "Base de dades", detail: "Persones", href: paths.people, other: "musics tecnics persones base dades" },
    { title: "Busca suplents", detail: "Equip", href: paths.subs, other: "suplencies suplents substituts suplentes" },
    { title: "Biblioteca de cançons", detail: "El teu compte", href: paths.library, other: "cancons partitures practica" },
    { title: "Suplències", detail: "El teu compte", href: paths.subJobs, other: "suplencies borsa fer de suplent" },
    { title: "Perfil personal", detail: "El teu compte", href: paths.profile, other: "perfil foto telefon", quiet: true },
    { title: "Connecta la IA", detail: "El teu compte", href: paths.ai, other: "ia claude chatgpt assistent mcp connector", quiet: true },
    { title: "Canvia la contrasenya", detail: "El teu compte", href: paths.password, other: "contrasenya seguretat compte correu password", quiet: true },
  ],
  artist: [
    { title: "La meva disponibilitat", detail: "El teu compte", href: paths.availability, other: "no disponible vacances google calendar calendari agenda calendario" },
    { title: "Esdeveniments", detail: "Bolos i assajos", href: paths.events, other: "bolos concerts assajos actuacions" },
    { title: "Calendari", detail: "Esdeveniments", href: paths.calendar(), other: "calendari calendario agenda mes setmana any" },
    { title: "Rutes i gires", detail: "Esdeveniments", href: paths.trips, other: "viatges gires rutes" },
    { title: "Estadístiques", detail: "Números", href: paths.stats, other: "diners catxets cobrat xifres", soon: SOON.stats },
    { title: "Contactes", detail: "Contactes", href: paths.contacts(), other: "contactes companys contactos" },
    { title: "Biblioteca de cançons", detail: "Repertori", href: paths.library, other: "cancons repertori partitures audios setlist" },
    { title: "Pràctica", detail: "Repertori", href: paths.practice, other: "practicar assajar estudiar" },
    { title: "Suplències", detail: "Suplents", href: paths.subJobs, other: "suplents substituts suplentes" },
    { title: "Crea un grup", detail: "El teu compte", href: paths.newGroup, other: "grups nou invitacio banda colla" },
    { title: "Perfil personal", detail: "El teu compte", href: paths.profile, other: "perfil foto instruments telefon", quiet: true },
    { title: "Connecta la IA", detail: "El teu compte", href: paths.ai, other: "ia claude chatgpt assistent mcp connector", quiet: true },
    { title: "Canvia la contrasenya", detail: "El teu compte", href: paths.password, other: "contrasenya seguretat compte correu password", quiet: true },
  ],
};

type Kind = FoundKind | "pantalla" | "ajuda";
const ICON: Record<Kind, IconName> = {
  bolo: "calendar",
  grup: "users",
  contacte: "user",
  canco: "music",
  persona: "user",
  factura: "receipt",
  pantalla: "home",
  ajuda: "help",
};
const GROUP: Record<Kind, string> = {
  bolo: "Esdeveniments",
  grup: "Grups",
  contacte: "Contactes",
  canco: "Cançons",
  persona: "Persones",
  factura: "Factures",
  pantalla: "Pantalles",
  ajuda: "Com es fa",
};

type Row = { key: string; kind: Kind; title: string; detail: string; href: string; status?: Found["status"]; bandId?: string; task?: HelpTask; soon?: boolean };

const inField = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

// La capçalera del mòbil i la de l'escriptori porten cadascuna la seva lupa,
// però hi ha una sola finestra (SearchDialog): les lupes l'obren amb aquest avís.
const OPEN = "escenari:cerca";

export function SearchButton() {
  return (
    <button type="button" className="head-search-btn" onClick={() => window.dispatchEvent(new Event(OPEN))} aria-keyshortcuts="Control+K" title="Cerca (Ctrl+K)" data-help="cerca-obrir">
      <Icon name="search" size={17} />
      <span className="head-search-label" aria-hidden="true">Cerca…</span>
      <span className="sr-only">Cerca</span>
      <kbd className="head-search-kbd" aria-hidden="true">Ctrl K</kbd>
    </button>
  );
}

// La fitxa de qui s'ha trobat, a sobre de la pantalla on ets.
function FoundPerson({ api }: { api: { open: (name: string, bandId: string) => void } }) {
  const card = usePersonLayer("", (who) => ("token" in who ? openCardAction(who.token) : Promise.reject(new Error("No s'ha pogut obrir"))), "persona");
  api.open = (name, bandId) => card.open({ name }, () => openPersonCardAction(bandId, { name }));
  return card.layer;
}

/** La finestra del cercador, una sola per pantalla: l'obren les lupes, Ctrl+K i «/» fora d'un camp. */
export function SearchDialog({ access, newGroup }: { access: HelpAccess; newGroup: boolean }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [found, setFound] = useState<Found[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [sel, setSel] = useState(0);
  // Les tasques de l'ajuda («crear un bolo» → com es fa), descarregades en obrir el cercador.
  const [tasks, setTasks] = useState<HelpTask[]>([]);

  // Ctrl+K (o ⌘K), i «/» fora d'un camp.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.key?.toLowerCase() === "k" && (e.ctrlKey || e.metaKey) && !e.altKey) || (e.key === "/" && !inField(e.target) && !e.ctrlKey && !e.metaKey && !e.altKey)) {
        e.preventDefault();
        setOpen(true);
      }
    };
    const show = () => setOpen(true);
    document.addEventListener("keydown", key);
    window.addEventListener(OPEN, show);
    return () => {
      document.removeEventListener("keydown", key);
      window.removeEventListener(OPEN, show);
    };
  }, []);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      field.current?.select();
      void loadTasks().then(setTasks);
    }
    if (!open && d.open) d.close();
  }, [open]);

  // La base de dades, només en escriure: dues lletres com a mínim i un quart de segon d'espera.
  const q = text.trim();
  useEffect(() => {
    setFailed(false);
    if (q.length < 2) {
      setFound([]);
      setBusy(false);
      return;
    }
    setBusy(true);
    const abort = new AbortController();
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/cerca?q=${encodeURIComponent(q)}`, { signal: abort.signal });
        if (!r.ok) throw new Error(String(r.status));
        const { results } = (await r.json()) as { results: Found[] };
        setFound(results);
        setBusy(false);
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
        setFound([]);
        setBusy(false);
        setFailed(true);
      }
    }, 250);
    return () => {
      clearTimeout(t);
      abort.abort();
    };
  }, [q]);

  const rows = useMemo<Row[]>(() => {
    const k = flat(q);
    const all = SCREENS[access.view].filter((s) => newGroup || s.href !== paths.newGroup);
    const screens = (k ? all.filter((p) => flat(`${p.title} ${p.detail} ${p.other ?? ""}`).includes(k)) : all.filter((p) => !p.quiet))
      .slice(0, k ? 5 : 12)
      .map((p): Row => ({ key: `p${p.href}`, kind: "pantalla", title: p.title, detail: p.soon ? "Ben aviat" : p.detail, href: p.href, soon: p.soon }));
    const helps =
      q.length >= 3
        ? searchTasks(tasks.filter((t) => taskVisible(t, access)), q)
            .slice(0, 3)
            .map((t): Row => ({ key: `a${t.id}`, kind: "ajuda", title: t.title, detail: t.summary, href: t.route, task: t }))
        : [];
    return [...found.map((h): Row => ({ key: `${h.kind}${h.id}`, kind: h.kind, title: h.title, detail: h.detail, href: h.href, status: h.status, bandId: h.bandId })), ...screens, ...helps];
  }, [q, found, tasks, access, newGroup]);

  useEffect(() => setSel(0), [q, found]);
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  const person = useRef<{ open: (name: string, bandId: string) => void }>({ open: () => {} }).current;
  const close = () => {
    setOpen(false);
    setText("");
  };
  const go = (r: Row | undefined) => {
    if (!r) return;
    close();
    if (r.soon) showSoon(r.title);
    else if (r.href === paths.profile && !r.task) openOwnProfile();
    else if (!canLeave()) return; // el formulari obert té canvis sense desar: ho pregunta ell
    else if (r.kind === "persona" && r.bandId) person.open(r.title, r.bandId);
    else if (r.task) startGuide(r.task, router, r.task.steps.some((p) => p.help));
    else if (r.bandId) {
      // La pàgina del grup (i la de la cançó) mostra el grup de la cookie escenari_band, com selectBand a AppShell.
      goGroup(r.bandId, r.href);
    } else goTo(router, r.href);
  };

  return (
    <>
      <Suspense><FoundPerson api={person} /></Suspense>
      <dialog ref={dialog} className="cmdk" onClose={close} onClick={(e) => { if (e.target === dialog.current) close(); }} aria-label="Cerca">
        {open && (
          <div className="cmdk-body">
            <div className="cmdk-head">
              <span className="cmdk-head-icon">{busy ? <Icon name="loader" className="cmdk-spin" /> : <Icon name="search" />}</span>
              <input
                ref={field}
                className="cmdk-input"
                type="text"
                role="combobox"
                aria-expanded="true"
                aria-controls="cerca-llista"
                aria-autocomplete="list"
                aria-activedescendant={rows[sel] ? `cerca-${sel}` : undefined}
                aria-label="Cerca bolos, grups, contactes, cançons, persones o pantalles"
                placeholder="Bolo, poble, grup, contacte, cançó, persona…"
                autoComplete="off"
                spellCheck={false}
                enterKeyHint="go"
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(rows.length - 1, s + 1)); }
                  else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
                  else if (e.key === "Enter") { e.preventDefault(); go(rows[sel]); }
                }}
              />
              <button type="button" className="cmdk-close" onClick={close} aria-label="Tanca el cercador"><Icon name="x" /></button>
            </div>
            <div ref={list} id="cerca-llista" role="listbox" aria-label="Resultats" className="cmdk-list">
              {rows.map((r, i) => {
                const head = i === 0 || rows[i - 1].kind !== r.kind;
                return (
                  <div key={r.key}>
                    {head && <div className="cmdk-group">{GROUP[r.kind]}</div>}
                    <div id={`cerca-${i}`} role="option" aria-selected={i === sel}
                      onMouseMove={() => i !== sel && setSel(i)} onClick={() => go(r)}
                      className={"cmdk-opt" + (i === sel ? " sel" : "")}>
                      <span className="cmdk-opt-icon"><Icon name={ICON[r.kind]} /></span>
                      <span className="cmdk-opt-text">
                        <span className="cmdk-title">{r.title}</span>
                        {r.detail && <span className="cmdk-detail">{r.detail}</span>}
                      </span>
                      {r.status && <span className={"cmdk-status" + (r.status.tone === "ok" ? " ok" : r.status.tone === "bad" ? " bad" : "")}>{r.status.text}</span>}
                      {i === sel && <span className="cmdk-enter" aria-hidden="true"><Icon name="enter" /></span>}
                    </div>
                  </div>
                );
              })}
              {q.length >= 2 && !busy && !failed && found.length === 0 && (
                <p className="cmdk-msg">Res amb «{q}».{rows.length > 0 ? " Potser buscaves una d'aquestes pantalles." : ""}</p>
              )}
              {failed && <p className="cmdk-msg bad">No s&apos;ha pogut cercar. Comprova la connexió i torna a escriure.</p>}
              {q.length === 1 && <p className="cmdk-msg">Escriu almenys dues lletres.</p>}
            </div>
            <div className="cmdk-foot cmdk-keys">
              <span><kbd>↑↓</kbd> moure&apos;t</span>
              <span><kbd>Intro</kbd> obrir</span>
              <span><kbd>Esc</kbd> tancar</span>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
