import { SignUp } from "@clerk/nextjs";
import { clerkAppearance } from "@/lib/clerk-appearance";
import { paths } from "@/lib/paths";

export const metadata = { title: "Crea el compte" };

export default function SignUpPage() {
  return (
    <div className="login-screen">
      <div className="login-glow"></div>
      <img className="login-bg-logo" src="/logo-escenari.png" alt="" />
      <div className="auth-box">
        <div className="login-logo-row">
          <img className="login-logo-img" src="/logo-escenari.png" alt="Escenari" />
        </div>
        <SignUp appearance={clerkAppearance} fallbackRedirectUrl={paths.onboarding()} signInFallbackRedirectUrl={paths.entry} />
      </div>
      <div className="login-copyright">© {new Date().getFullYear()} Escenari</div>
    </div>
  );
}
