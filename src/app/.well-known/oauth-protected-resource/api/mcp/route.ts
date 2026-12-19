// Metadades del recurs protegit de l'endpoint MCP mateix (RFC 9728 §3.1: el
// camí que en deriva per a /api/mcp), recurs = …/api/mcp. El 401 hi envia
// tots els clients que no són ChatGPT ni Claude. Vegeu src/lib/mcp/well-known.ts.
export { mcpProtectedResource as GET, preflight as OPTIONS } from "@/lib/mcp/well-known";
