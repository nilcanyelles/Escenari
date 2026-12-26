"use client";

import { useState } from "react";
import BackLink from "@/components/BackLink";
import type { Band } from "@/lib/types";
import type { Rider, Setlist } from "@/lib/material-types";
import type { Song as LibrarySong } from "@/lib/songs";
import { RidersPanel, SetlistsPanel } from "@/components/MaterialPanels";

export default function ArtistMaterialView({ band, riders, setlists, songs, canRiders, canSetlists }: {
  band: Band;
  riders: Rider[];
  setlists: Setlist[];
  songs: LibrarySong[];
  canRiders: boolean;
  canSetlists: boolean;
}) {
  const [tab, setTab] = useState<"riders" | "setlists">(canRiders ? "riders" : "setlists");
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div className="artist-section-title" style={{ margin: 0 }}>{band.name} — material</div>
        <BackLink href="/els-meus-grups">Els meus grups</BackLink>
      </div>
      {canRiders && canSetlists && <div className="stats-tabs" style={{ alignSelf: "flex-start" }}>
        <button className={"stats-tab" + (tab === "riders" ? " active" : "")} onClick={() => setTab("riders")}>Riders</button>
        <button className={"stats-tab" + (tab === "setlists" ? " active" : "")} onClick={() => setTab("setlists")}>Setlists</button>
      </div>}
      {tab === "riders" && (
        <RidersPanel band={band} riders={riders} canEdit />
      )}
      {tab === "setlists" && (
        <SetlistsPanel band={band} setlists={setlists} canEdit songs={songs} />
      )}
    </div>
  );
}
