import {
  corsHeaders,
  fetchClerkAuthorizationServerMetadata,
  generateClerkProtectedResourceMetadata,
} from "@clerk/mcp-tools/server";
import { getPublicOrigin } from "mcp-handler";
import { MCP_PATH } from "./core";

// Els documents de descoberta OAuth que els clients MCP llegeixen abans
// d'iniciar la sessió d'un usuari (servits des de src/app/.well-known/*).
// Clerk és el servidor d'autorització: les metadades del recurs protegit
// (RFC 9728) l'anomenen, i les del servidor d'autorització (RFC 8414) són
// les seves, passades tal qual per als clients que les busquen al nostre
// domini. Públics, amb CORS obert i cacheables: no hi ha cap dada d'usuari.
// L'origen surt de cada petició, així que funcionen a qualsevol domini on
// es publiqui l'app.

const HEADERS = { ...corsHeaders, "Cache-Control": "public, max-age=3600" };

function publishableKey(): string {
  const key = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  if (!key) throw new Error("Missing NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY");
  return key;
}

function metadataFor(origin: string, resourceUrl: string): Response {
  const metadata = generateClerkProtectedResourceMetadata({
    publishableKey: publishableKey(),
    resourceUrl,
    properties: {
      scopes_supported: ["profile", "email"],
      resource_name: "Escenari",
      resource_documentation: origin,
    },
  });
  return Response.json(metadata, { headers: HEADERS });
}

// Metadades del recurs protegit per al lloc (recurs = l'origen del lloc). Hi
// envia el 401 a ChatGPT i Claude; també servit a la variant /mcp.
export function protectedResource(req: Request): Response {
  const origin = getPublicOrigin(req);
  return metadataFor(origin, origin);
}

// El mateix per a l'endpoint MCP (recurs = la seva URL, …/api/mcp), al camí
// que en deriva l'RFC 9728 §3.1. Hi envia el 401 a la resta de clients
// (Gemini CLI, p. ex., refusa metadades on el recurs no és la URL exacta).
export function mcpProtectedResource(req: Request): Response {
  const origin = getPublicOrigin(req);
  return metadataFor(origin, `${origin}${MCP_PATH}`);
}

// Metadades del servidor d'autorització (RFC 8414), tal com les publica Clerk.
export async function authorizationServer(): Promise<Response> {
  try {
    const metadata = await fetchClerkAuthorizationServerMetadata({ publishableKey: publishableKey() });
    return Response.json(metadata, { headers: HEADERS });
  } catch (err) {
    console.error("oauth-authorization-server metadata failed", err);
    return Response.json({ error: "temporarily_unavailable" }, { status: 503, headers: corsHeaders });
  }
}

// CORS preflight dels dos documents (clients MCP que corren al navegador).
export function preflight(): Response {
  return new Response(null, { status: 204, headers: corsHeaders });
}
