import "server-only";

// Les eines que pot cridar un ChatGPT / Claude connectat (les munta
// src/app/api/mcp/route.ts). L'assistent llegeix els missatges i captures de
// l'usuari amb la seva pròpia subscripció: aquí només arriben crides
// estructurades.
//
// Un domini = un mòdul d'aquí que exporta un ToolDomain ({ name,
// instructions, register }): s'importa i s'afegeix a DOMAINS. El client no
// en veu les accions com a eines: les veu darrere el router (./router.ts),
// que manté la llista d'eines petita.
//
// Cada crida s'executa com a l'usuari del token OAuth (guard →
// lib/acting-user), i cada canvi passa per la server action de l'app que
// fa el mateix des de la web, que torna a comprovar els permisos.

import type { McpServer } from "@modelcontextprotocol/server";
import type { ToolDomain } from "./shared";
import { registerRouter, ROUTER_INSTRUCTIONS } from "./router";
import { groups } from "./groups";
import { events } from "./events";
import { attendance } from "./attendance";
import { money } from "./money";
import { help } from "./help";

export const DOMAINS: ToolDomain[] = [groups, events, attendance, money, help];

export const SERVER_INSTRUCTIONS = ROUTER_INSTRUCTIONS;

export function registerTools(server: McpServer): void {
  registerRouter(server, DOMAINS);
}
