// El mateix document que /.well-known/oauth-protected-resource (recurs =
// l'origen del lloc), per als clients que el busquen aquí. Vegeu
// src/lib/mcp/well-known.ts.
export { protectedResource as GET, preflight as OPTIONS } from "@/lib/mcp/well-known";
