import { auth } from "@clerk/nextjs/server";
import { verifyClerkToken } from "@clerk/mcp-tools/server";
import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { registerTools, SERVER_INSTRUCTIONS } from "@/lib/mcp/tools";
import { MCP_RESOURCE_METADATA_PATH, SITE_RESOURCE_METADATA_PATH, usesSiteResource } from "@/lib/mcp/core";
import { paths } from "@/lib/paths";

// El servidor MCP remot amb què parlen ChatGPT (apps / connectors) i Claude
// (connectors personalitzats): Streamable HTTP, sense estat. L'usuari hi
// connecta el seu compte d'Escenari amb OAuth — Clerk és el servidor
// d'autorització (vegeu src/app/.well-known i lib/mcp/well-known.ts) — i
// cada petició porta un token d'accés OAuth de Clerk, verificat aquí abans
// que s'executi cap eina. Sense token (o amb un de dolent) la resposta és un
// 401 amb una capçalera WWW-Authenticate que apunta a les nostres metadades:
// així és com els clients comencen l'inici de sessió.
//
// El middleware deixa passar aquesta ruta sense sessió (src/middleware.ts);
// auth() de Clerk hi llegeix igualment el token "Bearer".
//
// Posada en marxa (un cop per instància de Clerk, a Configure → OAuth
// applications → Settings), la mateixa configuració que fa servir CareerMode:
//   - Publish CIMD support: on (ChatGPT i Claude s'hi registren sols)
//   - Publish DCR support: on (el pla B; força la pantalla de consentiment)
//   - Only allow pre-registered clients: off
//   - Default scopes: openid profile email (sense, Clerk respon invalid_scope)
//   - Access token format: opaque (revocar un token té efecte a l'instant)
// I la migració 0072_mcp_usage.sql aplicada: sense la taula, les lectures
// funcionen però els canvis es refusen.
//
// Connectar-s'hi: a Claude, Settings → Connectors → Add custom connector amb
// https://<domini>/api/mcp; a ChatGPT, Plugins → Add custom MCP server amb la
// mateixa URL i OAuth.

// El nom i la descripció del connector tal com els mostren ChatGPT i Claude.
// El tipus de mcp-handler només anomena `name` i `version`; l'objecte arriba
// sencer al McpServer de l'SDK.
// websiteUrl: la guia /ia, si es coneix el domini canònic (NEXT_PUBLIC_APP_URL).
const APP_URL = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
const SERVER_INFO = {
  name: "escenari",
  title: "Escenari",
  version: "1.0.0",
  description: "Run your music groups from the chat: gigs, rehearsals, attendance, unavailable days, fees and expenses.",
  ...(APP_URL ? { websiteUrl: APP_URL + paths.ai } : {}),
};

const handler = createMcpHandler((server) => registerTools(server), {
  serverInfo: SERVER_INFO as { name: string; version: string },
  instructions: SERVER_INSTRUCTIONS,
});

const verify = async (_req: Request, token?: string) => {
  if (!token) return undefined;
  const clerkAuth = await auth({ acceptsToken: "oauth_token" });
  return verifyClerkToken(clerkAuth, token);
};

const forSiteResource = withMcpAuth(handler, verify, { required: true, resourceMetadataPath: SITE_RESOURCE_METADATA_PATH });
const forEndpointResource = withMcpAuth(handler, verify, { required: true, resourceMetadataPath: MCP_RESOURCE_METADATA_PATH });

const authHandler = (req: Request) =>
  usesSiteResource(req.headers.get("user-agent")) ? forSiteResource(req) : forEndpointResource(req);

export { authHandler as GET, authHandler as POST, authHandler as DELETE };

// Una crida fa unes quantes consultes; molt per sota d'això.
export const maxDuration = 60;
