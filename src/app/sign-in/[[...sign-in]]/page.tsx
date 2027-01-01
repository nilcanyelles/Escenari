import { SignIn } from "@clerk/nextjs";
import { ForgetEvents } from "@/components/event/SavedEvents";
import { clerkAppearance } from "@/lib/clerk-appearance";
import { paths } from "@/lib/paths";

export const metadata = { title: "Entra" };

export default function SignInPage() {
  return (
    <div className="login-screen">
      <ForgetEvents />
      <div className="login-glow"></div>
      <img className="login-bg-logo" src="/logo-escenari.png" alt="" />
      <div className="auth-box">
        <div className="login-logo-row">
          <img className="login-logo-img" src="/logo-escenari.png" alt="Escenari" />
        </div>
        <SignIn appearance={clerkAppearance} fallbackRedirectUrl={paths.entry} signUpFallbackRedirectUrl={paths.onboarding()} />
      </div>
      <div className="login-copyright">© {new Date().getFullYear()} Escenari</div>
    </div>
  );
}
