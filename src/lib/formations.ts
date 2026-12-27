import type { Formation } from "./types";

// Una formació pot ser del grup (la fan servir tots els bolos que la tenen triada) o
// d'un sol bolo: la que s'ha canviat «només per a aquest bolo». Es desa igual, i a
// qui pertany es llegeix de l'identificador: «bolo:<esdeveniment>:<quan>».
const OWN = "bolo:";
export const gigFormationId = (concertId: string) => `${OWN}${concertId}:${Date.now()}`;
/** L'esdeveniment d'una formació que només és d'un bolo; buit, si és del grup. */
export const gigOf = (formationId: string) => (formationId.startsWith(OWN) ? formationId.slice(OWN.length, formationId.lastIndexOf(":")) : "");
/** Les del grup i, si es diu quin, les d'aquell bolo. */
export const formationsFor = (list: Formation[], concertId = "") => list.filter((f) => !gigOf(f.id) || gigOf(f.id) === concertId);

export type FormationDraft = Pick<Formation, "name" | "preferred" | "slots"> & { id: string | null };
