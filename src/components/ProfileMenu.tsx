"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { SignOutButton } from "@clerk/nextjs";
import Icon, { type IconName } from "@/components/Icon";
import ThemeSwitch from "@/components/ThemeSwitch";
import { initialsOf } from "@/lib/nav";
import { OPEN_PROFILE_MENU } from "@/lib/help";
import { openHere } from "@/lib/use-url-param";

// El menú del teu compte, a dalt a la dreta: la teva foto o inicials obren el
// perfil, els usuaris i l'agència (gestors), la connexió amb la IA, la
// contrasenya, l'aparença, el canvi de vista (qui és gestor i músic) i tancar
// la sessió. Cada entrada obre la seva pàgina (docs/ux-ui-comun.md, regla 18).

export type ProfileMenuUser = {
  name: string;
  roleLabel: string;
  photoUrl?: string;
  // Gestor que també toca: alterna entre la vista de gestió i la de músic.
  switchView?: { href: string; label: string; mode: "manager" | "artist" };
};

type Entry = { href: string; label: string; icon: IconName; help: string };

export default function ProfileMenu({ user, view }: { user: ProfileMenuUser; view: "manager" | "artist" }) {
  const path = usePathname();
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const initials = initialsOf(user.name);

  // Es tanca en canviar de pantalla, amb Esc i en prémer fora.
  useEffect(() => setOpen(false), [path]);
  // L'ajuda el pot obrir (OPEN_PROFILE_MENU); només el que es veu (mòbil o escriptori).
  useEffect(() => {
    const show = () => { if (button.current?.getClientRects().length) setOpen(true); };
    window.addEventListener(OPEN_PROFILE_MENU, show);
    return () => window.removeEventListener(OPEN_PROFILE_MENU, show);
  }, []);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setOpen(false); button.current?.focus(); }
    };
    const down = (e: PointerEvent) => {
      if (box.current && e.target instanceof Node && !box.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", down);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("pointerdown", down);
    };
  }, [open]);

  const entries: Entry[] = [
    { href: view === "manager" ? "/perfil" : "/artista/perfil", label: "Perfil personal", icon: "user", help: "perfil-menu-perfil" },
    ...(view === "manager"
      ? [
          { href: "/agencia?tab=membres", label: "Usuaris i permisos", icon: "users", help: "perfil-menu-usuaris" } as Entry,
          { href: "/agencia", label: "Agència i pla", icon: "building", help: "perfil-menu-agencia" } as Entry,
        ]
      : []),
    { href: "/ia", label: "Connecta la IA", icon: "sparkles", help: "perfil-menu-ia" },
    { href: "/compte/security", label: "Canvia la contrasenya", icon: "key", help: "perfil-menu-contrasenya" },
  ];

  function switchView() {
    const s = user.switchView;
    if (!s) return;
    document.cookie = `escenari_view=${s.mode}; path=/; max-age=31536000; samesite=lax`;
    setOpen(false);
    startTransition(() => { router.push(s.href); router.refresh(); });
  }

  return (
    <div className="pmenu" ref={box}>
      <button ref={button} type="button" className="profile-btn" aria-haspopup="true" aria-expanded={open} aria-controls="perfil-menu"
        title="El teu compte" onClick={() => setOpen((v) => !v)} data-help="perfil-menu">
        <span className="profile-btn-avatar">
          {user.photoUrl ? <img className="profile-avatar-img" src={user.photoUrl} alt="" /> : initials}
        </span>
        <span className="sr-only">El teu compte: {user.name}</span>
      </button>
      {open && (
        <div id="perfil-menu" className="pmenu-panel" role="region" aria-label="El teu compte">
          <div className="pmenu-who">
            <span className="pmenu-avatar">{user.photoUrl ? <img className="profile-avatar-img" src={user.photoUrl} alt="" /> : initials}</span>
            <span className="pmenu-who-text">
              <span className="pmenu-name">{user.name}</span>
              <span className="pmenu-role">{user.roleLabel}</span>
            </span>
          </div>
          <nav className="pmenu-list" aria-label="El teu compte">
            {entries.map((e) => (
              <Link key={e.href} href={e.href} prefetch={false} className="pmenu-item" data-help={e.help} onClick={(ev) => { setOpen(false); if (openHere(e.href)) ev.preventDefault(); }}
                aria-current={path === e.href.split("?")[0] && !e.href.includes("?") ? "page" : undefined}>
                <Icon name={e.icon} /> {e.label}
              </Link>
            ))}
            {user.switchView && (
              <button type="button" className="pmenu-item" onClick={switchView} data-help="perfil-menu-vista">
                <Icon name="swap" /> {user.switchView.label}
              </button>
            )}
          </nav>
          <div className="pmenu-theme" data-help="perfil-menu-tema"><ThemeSwitch /></div>
          <SignOutButton redirectUrl="/">
            <button type="button" className="pmenu-item pmenu-out" data-help="perfil-menu-sortir"><Icon name="logout" /> Tanca la sessió</button>
          </SignOutButton>
        </div>
      )}
    </div>
  );
}
