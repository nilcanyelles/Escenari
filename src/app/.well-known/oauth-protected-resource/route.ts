// Metadades OAuth del recurs protegit per a tot el lloc (recurs = l'origen):
// on el 401 envia ChatGPT i Claude. La variant /api/mcp anomena l'endpoint
// mateix (RFC 9728 §3.1), per a la resta de clients; la /mcp serveix aquest
// mateix document. Vegeu src/lib/mcp/well-known.ts.
export { protectedResource as GET, preflight as OPTIONS } from "@/lib/mcp/well-known";
