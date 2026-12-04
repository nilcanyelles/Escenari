// Les metadades del servidor d'autorització OAuth de Clerk, al nostre domini
// per als clients MCP que les busquen aquí. Vegeu src/lib/mcp/well-known.ts.
export { authorizationServer as GET, preflight as OPTIONS } from "@/lib/mcp/well-known";
