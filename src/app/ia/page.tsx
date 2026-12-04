import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { getProfile } from "@/lib/current-user";
import BackLink from "@/components/BackLink";
import { MCP_PATH } from "@/lib/mcp/core";
import CopyUrl from "./CopyUrl";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Escenari a Claude i ChatGPT",
  description: "Com connectar el teu compte d'Escenari a Claude o ChatGPT.",
};

// Guia pública per connectar Escenari a Claude o ChatGPT (el connector MCP de
// src/app/api/mcp). Pública perquè es pugui compartir i perquè els clients hi
// enllacin; amb sessió, porta de tornada al perfil.

// L'adreça del connector al mateix domini on es mira la pàgina (a
// www.escenari.app, la de www). No NEXT_PUBLIC_APP_URL: si apuntés a un domini
// que redirigeix (escenari.app → www), alguns clients no seguirien la
// redirecció en connectar-s'hi.
function firstValue(v: string | null): string | undefined {
  return v?.split(",")[0]?.trim() || undefined;
}

async function connectorUrl(): Promise<string> {
  const h = await headers();
  const host = firstValue(h.get("x-forwarded-host")) || firstValue(h.get("host"));
  if (!host) return (process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || "http://localhost:3000") + MCP_PATH;
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  const proto = firstValue(h.get("x-forwarded-proto")) || (local ? "http" : "https");
  return `${proto}://${host}${MCP_PATH}`;
}

const EXAMPLES = [
  "Quins bolos tenim aquest mes i qui ha confirmat?",
  "[enganxes el WhatsApp del regidor] Afegeix aquest bolo al grup.",
  "No puc venir a l'assaig de dijous.",
  "Estic de vacances del 20 al 31 d'agost.",
  "Passa el bolo de Gràcia a confirmat i posa-hi 1.800 €.",
  "Apunta 45 € de benzina al bolo de dissabte; ho paga el grup.",
];

function Steps({ items }: { items: React.ReactNode[] }) {
  return (
    <ol className="ia-steps">
      {items.map((it, i) => (
        <li key={i}><span className="ia-step-n">{i + 1}</span><span>{it}</span></li>
      ))}
    </ol>
  );
}

const IconLink = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
    <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
  </svg>
);
const IconChat = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
  </svg>
);
const IconSpark = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8" />
  </svg>
);
const IconShield = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
  </svg>
);

export default async function ConnectAiPage() {
  const [url, profile] = await Promise.all([connectorUrl(), getProfile()]);
  const back = !profile ? null : profile.role === "manager" && profile.workspaceId ? "/perfil" : "/artista/perfil";

  return (
    <div className="pf-screen ia-page">
      <div className="pf-container">
        {back && <BackLink href={back}>Perfil</BackLink>}
        <div className="pf-hero">
          <div className="pf-brand">ESCENARI</div>
          <h1 className="pf-hero-date">Escenari a Claude i ChatGPT</h1>
          <p className="pf-hero-text">
            Connecta el teu compte i porta els bolos, els assajos, l&apos;assistència i les despeses parlant amb
            l&apos;assistent. Llegeix els teus missatges i captures amb la teva pròpia subscripció; a Escenari només
            li arriben les accions concretes que li demanes.
          </p>
        </div>

        <section className="pf-card">
          <div className="pf-card-head">
            <span className="pf-card-icon"><IconLink /></span>
            <div>
              <div className="pf-card-title">L&apos;adreça del connector</div>
              <div className="pf-card-sub">La necessitaràs a Claude o a ChatGPT.</div>
            </div>
          </div>
          <CopyUrl url={url} />
        </section>

        <section className="pf-card">
          <div className="pf-card-head">
            <span className="pf-card-icon"><IconChat /></span>
            <div>
              <div className="pf-card-title">A Claude</div>
              <div className="pf-card-sub">A claude.ai o a l&apos;app d&apos;escriptori.</div>
            </div>
          </div>
          <Steps items={[
            <>Obre <b>Settings → Connectors</b>.</>,
            <>Clica <b>Add custom connector</b>, posa-li de nom <b>Escenari</b> i enganxa l&apos;adreça de dalt.</>,
            <>Clica <b>Connect</b>, entra amb el teu compte d&apos;Escenari i accepta (<b>Allow</b>).</>,
            <>Ja està: en qualsevol xat li pots demanar coses d&apos;Escenari.</>,
          ]} />
          <p className="ia-note">Cal un pla de Claude que permeti connectors personalitzats.</p>
        </section>

        <section className="pf-card">
          <div className="pf-card-head">
            <span className="pf-card-icon"><IconChat /></span>
            <div>
              <div className="pf-card-title">A ChatGPT</div>
              <div className="pf-card-sub">A chatgpt.com o a l&apos;app d&apos;escriptori.</div>
            </div>
          </div>
          <Steps items={[
            <>Ves a <b>Plugins → Personal → Add</b>.</>,
            <>Tria <b>Add custom MCP server</b>, enganxa l&apos;adreça de dalt i tria <b>OAuth</b> com a autenticació.</>,
            <>Clica <b>Create as a plugin</b>, entra amb el teu compte d&apos;Escenari i accepta (<b>Allow</b>).</>,
          ]} />
          <p className="ia-note">Cal un pla de ChatGPT que permeti plugins personalitzats.</p>
        </section>

        <section className="pf-card">
          <div className="pf-card-head">
            <span className="pf-card-icon"><IconSpark /></span>
            <div>
              <div className="pf-card-title">Què li pots demanar</div>
              <div className="pf-card-sub">Parla-li com a un company del grup.</div>
            </div>
          </div>
          <ul className="ia-examples">
            {EXAMPLES.map((e) => <li key={e}>{e}</li>)}
          </ul>
        </section>

        <section className="pf-card">
          <div className="pf-card-head">
            <span className="pf-card-icon"><IconShield /></span>
            <div>
              <div className="pf-card-title">Com funciona</div>
            </div>
          </div>
          <ul className="ia-points">
            <li>Abans de desar res, et mostra què canviarà. Només ho desa quan li dius que sí.</li>
            <li>T&apos;avisa si el grup ja té un esdeveniment aquell dia o si algú s&apos;ha marcat com a no disponible.</li>
            <li>Veu i pot fer el mateix que tu a l&apos;app, amb els mateixos permisos a cada grup.</li>
            <li>Per desconnectar-lo, treu el connector a la configuració de Claude o de ChatGPT.</li>
          </ul>
        </section>

        {!profile && (
          <p className="ia-footer">
            Encara no tens compte? <Link href="/sign-up">Crea&apos;l a Escenari</Link>.
          </p>
        )}
      </div>
    </div>
  );
}
