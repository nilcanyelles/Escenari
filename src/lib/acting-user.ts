import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";

// Qui actua quan no hi ha sessió de navegador: el connector de ChatGPT /
// Claude (src/app/api/mcp) s'autentica amb un token OAuth de Clerk, no amb
// la cookie de sessió, així que auth() de Clerk no hi troba cap usuari. Per
// poder cridar les mateixes server actions de l'app sense tocar-les (mateixa
// validació, mateixos permisos, mateix revalidatePath), el guard de les
// eines (src/lib/mcp/tools/shared.ts) executa cada crida dins de
// runAsActingUser(userId), amb l'id que la ruta ha VERIFICAT al token, i
// getProfile (lib/current-user) el fa servir abans que auth().
//
// Seguretat:
//   - El context només existeix dins el callback de runAsActingUser
//     (AsyncLocalStorage segueix aquella cadena async): cap altra petició
//     (pàgines, rutes, server actions des del navegador) no el veu mai.
//   - Res del que envia el client el pot fixar: l'únic que el crida és el
//     guard, amb l'id del token verificat, mai amb arguments de l'eina.
//     scripts/test-mcp.mjs falla si runAsActingUser es crida enlloc més.
//   - Dins del context, les cookies i capçaleres són les dels servidors
//     d'OpenAI o Anthropic, no les de l'usuari: getViewMode les ignora.

interface ActingUser {
  readonly userId: string;
  readonly via: "mcp";
}

const store = new AsyncLocalStorage<ActingUser>();

// L'id de Clerk verificat de la crida del connector en curs, o null (qualsevol petició del navegador).
export function actingUserId(): string | null {
  return store.getStore()?.userId ?? null;
}

// Cert mentre s'executa una crida del connector (MCP).
export function isActingUser(): boolean {
  return store.getStore() != null;
}

// Executa `fn` com a `userId`. NOMÉS el guard de les eines MCP ho crida, amb
// l'id del token OAuth que withMcpAuth ha verificat. Una crida niada manté
// l'usuari de fora: un segon id diferent es refusa en comptes de canviar de
// compte en silenci.
export function runAsActingUser<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  if (typeof userId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(userId)) {
    throw new Error("Invalid acting user");
  }
  const outer = store.getStore();
  if (outer && outer.userId !== userId) throw new Error("Acting user mismatch");
  return store.run(Object.freeze({ userId, via: "mcp" as const }), fn);
}
