"use client";

import Icon from "@/components/Icon";
import Link from "next/link";
import { SignOutButton } from "@clerk/nextjs";
import ThemeSwitch from "@/components/ThemeSwitch";

// Al peu del perfil personal: l'aparença, la IA i tancar la sessió.
export default function ProfileViewSwitch() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, maxWidth: 320 }}>
      <ThemeSwitch />
      {/* La guia per fer servir Escenari des de Claude o ChatGPT (src/app/ia). */}
      <Link href="/ia" className="btn-outline ia-profile-link"><Icon name="sparkles" /> Connecta amb Claude o ChatGPT</Link>
      <SignOutButton redirectUrl="/">
        <button className="btn-danger-outline" type="button">Tanca sessió</button>
      </SignOutButton>
    </div>
  );
}
