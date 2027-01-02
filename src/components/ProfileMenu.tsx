"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { SignOutButton } from "@clerk/nextjs";
import Icon, { type IconName } from "@/components/Icon";
import { openOwnProfile } from "@/components/PersonLayer";
import ThemeSwitch from "@/components/ThemeSwitch";
import { initialsOf } from "@/lib/nav";
import { goGroup } from "@/lib/band-cookie";
import { OPEN_PROFILE_MENU } from "@/lib/help";
import { openHere } from "@/lib/use-url-param";
import { paths, toAgency } from "@/lib/paths";

// El menú del teu compte, a dalt a la dreta: la teva foto o inicials obren el
// perfil, la biblioteca, la disponibilitat, les suplències, els grups, l'agència
// (o crear-ne una), la connexió amb la IA, la contrasenya, l'aparença i tancar la
// sessió. Cada entrada obre la seva pàgina (docs/ux-ui-comun.md, regla 18).

export type ProfileMenuUser = {
  name: string;
  roleLabel: string;
  photoUrl?: string;
};

type Entry = { href: string; label: string; icon: IconName; help: string };

export default function ProfileMenu({ user, agency, newGroup, onSwitchGroup }: { user: ProfileMenuUser; agency: boolean; newGroup: string; onSwitchGroup?: () => void }) {
  const path = usePathname();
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

  // Per parts: el que és seu, els grups, l'agència i el compte.
  const parts: Entry[][] = [
    [
      { href: paths.profile, label: "Perfil personal", icon: "user", help: "perfil-menu-perfil" },
      { href: paths.library, label: "Biblioteca de cançons", icon: "music", help: "perfil-menu-biblioteca" },
      { href: paths.availability, label: "La meva disponibilitat", icon: "calendar", help: "perfil-menu-disponibilitat" },
      { href: paths.subJobs, label: "Suplències", icon: "swap", help: "perfil-menu-suplencies" },
    ],
    newGroup ? [{ href: paths.newGroup, label: newGroup, icon: "plus", help: "perfil-menu-grups" }] : [],
    agency
      ? [
          { href: paths.agency(), label: "La meva agència", icon: "building", help: "perfil-menu-agencia" },
          { href: paths.agency("equip"), label: "Usuaris i permisos", icon: "users", help: "perfil-menu-usuaris" },
        ]
      : [{ href: paths.newAgency, label: "Crea una agència", icon: "building", help: "perfil-menu-agencia-nova" }],
    [
      { href: paths.ai, label: "Connecta la IA", icon: "sparkles", help: "perfil-menu-ia" },
      { href: paths.password, label: "Canvia la contrasenya", icon: "key", help: "perfil-menu-contrasenya" },
    ],
  ];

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
            {parts.map((part, i) => (
              <div key={i} className="pmenu-part">
                {i === 1 && onSwitchGroup && (
                  <button type="button" className="pmenu-item" onClick={() => { setOpen(false); onSwitchGroup(); }} data-help="perfil-menu-vista"><Icon name="users" /> Canvia de grup</button>
                )}
                {part.map((e) => (
                  <Link key={e.href} href={e.href} prefetch={false} className="pmenu-item" data-help={e.help} onClick={(ev) => {
                    setOpen(false);
                    if (ev.metaKey || ev.ctrlKey || ev.shiftKey) return; // en una altra pestanya del navegador
                    const agencyAt = toAgency(e.href);
                    if (agencyAt) { ev.preventDefault(); goGroup("", agencyAt); } else if (e.help === "perfil-menu-perfil") { ev.preventDefault(); openOwnProfile(); } else if (openHere(e.href)) ev.preventDefault();
                  }}
                    aria-current={path === e.href.split("?")[0] && !e.href.includes("?") ? "page" : undefined}>
                    <Icon name={e.icon} /> {e.label}
                  </Link>
                ))}
              </div>
            ))}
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
