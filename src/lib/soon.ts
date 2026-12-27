// El que encara no està a punt: es veu, però no s'obre, i en tocar-ho surt
// «Ben aviat» (vegeu components/Soon.tsx). Per obrir-ne una part, posa-la a
// false i treu el «soon: true» de les seves tasques de l'ajuda (help-tasks.ts).
export const SOON: Record<"stats" | "newRider" | "contracts" | "tickets", boolean> = { stats: true, newRider: true, contracts: true, tickets: true };
// «tickets»: tren, avió i vaixell. Els que ja hi ha desats es continuen veient i editant.
export const soonMode = (mode: string) => SOON.tickets && ["tren", "avio", "vaixell"].includes(mode);
