import type { ReactNode } from "react";
import type { SocialPlatform } from "@/lib/types";

// Icones monocromes de línia per a cada xarxa social — a joc amb la resta
// d'icones de l'app (mai emoji de colors), compartides entre l'editor
// d'aparença del grup i el resum de xarxes de la pestanya Inici.
export function InstagramIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="18" height="18" rx="5"></rect>
      <circle cx="12" cy="12" r="4"></circle>
      <line x1="17.5" y1="6.5" x2="17.5" y2="6.5"></line>
    </svg>
  );
}
export function YoutubeIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="5" width="20" height="14" rx="4"></rect>
      <polygon points="10 9 15 12 10 15 10 9" fill="currentColor" stroke="none"></polygon>
    </svg>
  );
}
export function TiktokIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 4v10.5a3.5 3.5 0 1 1-3.5-3.5"></path>
      <path d="M14 4c0 2.5 2 4.5 4.5 4.5"></path>
    </svg>
  );
}
export function SpotifyIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9"></circle>
      <path d="M7 10.5c3.5-1 6.5-.6 9.5 1"></path>
      <path d="M7.5 13c2.8-.7 5.2-.4 7.8.9"></path>
      <path d="M8 15.5c2.2-.5 4-.3 6 .7"></path>
    </svg>
  );
}

export const NET_ICON: Record<SocialPlatform, ReactNode> = { instagram: <InstagramIcon />, tiktok: <TiktokIcon />, spotify: <SpotifyIcon />, youtube: <YoutubeIcon /> };
