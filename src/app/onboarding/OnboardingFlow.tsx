"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { SignInButton, SignOutButton, useAuth } from "@clerk/nextjs";
import { clerkAppearance } from "@/lib/clerk-appearance";
import InstrumentPicker from "@/components/InstrumentPicker";
import CrewField from "@/components/CrewField";
import BackLink from "@/components/BackLink";
import UsernameField from "@/components/UsernameField";
import CreateAgency from "@/components/steps/CreateAgency";
import { CREW_KEY } from "@/components/steps/JoinFlow";
import { completeArtistOnboardingAction } from "./actions";
import { paths } from "@/lib/paths";

type Step = "role" | "artist" | "agency";
/** Qui ve d'un enllaç d'invitació: com es diu i què hi fa, si l'enllaç és seu. */
export type Invited = { name: string; does: string[]; crew: boolean };

function RoleIcon({ paths }: { paths: string }) {
  return (
    <span className="role-card-icon-wrap">
      <svg
        className="role-card-icon"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        dangerouslySetInnerHTML={{ __html: paths }}
      />
    </span>
  );
}

// Estrella vermella al costat de l'etiqueta d'un camp obligatori.
function Req() {
  return <span className="field-required" title="Obligatori">*</span>;
}

// Peu amb enllaç a inici de sessió — a totes les pantalles prèvies a crear
// el compte de veritat (un cop creat, ja no té sentit oferir-lo). Obre el
// formulari de Clerk directament en una modal, sense navegar a /sign-in.
// Clerk no deixa obrir la modal si ja hi ha una sessió activa (mode
// single-session) — p. ex. qui ha entrat amb Clerk però encara no ha
// acabat l'alta: en aquest cas el text es queda, però l'acció passa a ser
// tancar la sessió (per poder entrar amb un altre compte), no petar amb
// l'avís de Clerk en intentar obrir un segon inici de sessió.
function SignInHint({ redirectUrl }: { redirectUrl: string }) {
  const { isLoaded, isSignedIn } = useAuth();
  if (!isLoaded) return <p className="onboarding-signin-hint">&nbsp;</p>;
  if (isSignedIn) {
    return (
      <p className="onboarding-signin-hint">
        Ja has entrat amb un altre compte?{" "}
        <SignOutButton redirectUrl={paths.onboarding()}>
          <button type="button">Tanca la sessió</button>
        </SignOutButton>
      </p>
    );
  }
  return (
    <p className="onboarding-signin-hint">
      Ja tens el teu compte?{" "}
      <SignInButton mode="modal" appearance={clerkAppearance} fallbackRedirectUrl={redirectUrl}>
        <button type="button">Inicia sessió</button>
      </SignInButton>
    </p>
  );
}

export default function OnboardingFlow({ defaultName, next, invited }: { defaultName: string; next?: string; invited?: Invited }) {
  const router = useRouter();
  // Qui arriba des d'un enllaç d'invitació a un grup ja sap que hi entra com a músic o com a
  // crew — no té sentit oferir-li triar "agència".
  const forcedArtist = !!invited;
  const [step, setStep] = useState<Step>(forcedArtist ? "artist" : "role");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Artista
  const [artistName, setArtistName] = useState(defaultName);
  const [artistUsername, setArtistUsername] = useState("");
  const [artistUsernameReady, setArtistUsernameReady] = useState(false);
  const [instruments, setInstruments] = useState<string[]>(invited && !invited.crew ? invited.does : []);
  // Només qui ve d'un enllaç de grup tria entre músic i crew — la resta
  // (alta sense cap grup encara) sempre és músic.
  const [joinAs, setJoinAs] = useState<"music" | "crew">(invited?.crew ? "crew" : "music");
  const [crewFunctions, setCrewFunctions] = useState<string[]>(invited?.crew ? invited.does : []);

  const isCrewSignup = forcedArtist && joinAs === "crew";
  const artistCanSubmit = !!artistName.trim() && artistUsernameReady && (isCrewSignup ? crewFunctions.length > 0 : instruments.length > 0);

  async function submitArtist() {
    if (busy || !artistCanSubmit) return;
    setBusy(true);
    setError("");
    try {
      const result = await completeArtistOnboardingAction({
        name: artistName,
        instruments: isCrewSignup ? [] : instruments,
        username: artistUsername,
        isCrew: isCrewSignup,
      });
      if (!result.ok) { setError(result.error); return; }
      // Si venia d'un enllaç d'invitació a un grup, hi torna i hi entra sol. Què hi fa com a crew encara no té on desar-se.
      if (isCrewSignup) try { sessionStorage.setItem(CREW_KEY, JSON.stringify(crewFunctions)); } catch { /* entrarà com a crew, sense dir què */ }
      router.push(next && next.startsWith("/") ? next : paths.entry);
      router.refresh();
    } catch {
      setError("No s'ha pogut completar l'alta. Torna-ho a provar.");
    } finally {
      setBusy(false);
    }
  }

  const signInRedirectUrl = next && next.startsWith("/") ? next : paths.onboarding();

  if (step === "agency") return <CreateAgency signup me={defaultName} onBack={() => setStep("role")} />;
  return (
    <div className={"onboarding-card" + (step === "role" ? " wide" : "")}>
      {step === "role" && (
        <>
          <h1 className="onboarding-title center">Com faràs servir Escenari?</h1>
          <div className="role-cards">
            <button className="role-card" onClick={() => setStep("agency")}>
              <RoleIcon paths='<path d="M3 21h18"></path><path d="M5 21V7l7-4 7 4v14"></path><path d="M9 21v-6h6v6"></path><path d="M9 10h.01"></path><path d="M15 10h.01"></path><path d="M9 13h.01"></path><path d="M15 13h.01"></path>' />
              <div className="role-card-title">Soc una agència</div>
            </button>
            <button className="role-card" onClick={() => setStep("artist")}>
              <RoleIcon paths='<path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle>' />
              <div className="role-card-title">Soc artista</div>
            </button>
          </div>
          <SignInHint redirectUrl={signInRedirectUrl} />
        </>
      )}

      {step === "artist" && (
        <div className="onboarding-form">
          {!forcedArtist && <BackLink className="onboarding-back" onClick={() => setStep("role")}>Torna enrere</BackLink>}
          <h1 className="onboarding-title">El teu perfil d&apos;artista</h1>
          <div className="field-group">
            <label className="field-label">El teu nom<Req /></label>
            <input
              className="field-input"
              value={artistName}
              onChange={(e) => setArtistName(e.target.value)}
              placeholder="Nom i cognoms"
              autoFocus
            />
          </div>
          <UsernameField value={artistUsername} onChange={setArtistUsername} fullName={artistName} onReady={setArtistUsernameReady} required />

          {forcedArtist && (
            <div className="field-group">
              <label className="field-label">Com t&apos;hi uneixes?<Req /></label>
              <div className="stats-tabs">
                <button type="button" className={"stats-tab" + (joinAs === "music" ? " active" : "")} onClick={() => setJoinAs("music")}>Músic</button>
                <button type="button" className={"stats-tab" + (joinAs === "crew" ? " active" : "")} onClick={() => setJoinAs("crew")}>Crew</button>
              </div>
            </div>
          )}

          {isCrewSignup ? (
            <div className="field-group">
              <label className="field-label">Quina funció hi faràs?<Req /></label>
              <CrewField value={crewFunctions} onChange={setCrewFunctions} />
            </div>
          ) : (
            <div className="field-group">
              <label className="field-label">Instruments que toques<Req /></label>
              <InstrumentPicker value={instruments} onChange={setInstruments} />
            </div>
          )}
          <div className="onboarding-error">{error}</div>
          <button className="btn-primary" onClick={submitArtist} disabled={busy || !artistCanSubmit}>
            {busy ? "Un moment..." : "Continua"}
          </button>
          <SignInHint redirectUrl={signInRedirectUrl} />
        </div>
      )}
    </div>
  );
}
