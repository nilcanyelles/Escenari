// Fa córrer les accions reals de l'app (src/...) dins de "node --test", amb una
// base de dades Postgres en memòria (pglite) i totes les migracions aplicades.
//
// Mai no toca la base de dades de debò: s'esborra DATABASE_URL, el paquet de
// Neon es canvia per un que falla si algú l'intenta fer servir, i la xarxa està
// tallada. Clerk i la memòria cau de Next també es canvien per versions buides.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import ts from "typescript";

const ROOT = new URL("../../", import.meta.url);

for (const k of Object.keys(process.env)) if (/DATABASE|POSTGRES|^PG|BLOB_/.test(k)) delete process.env[k];
globalThis.fetch = async () => { throw new Error("Les proves no surten a la xarxa"); };

const STUBS = {
  "server-only": "",
  "next/cache": "export const revalidatePath = () => {}; export const revalidateTag = () => {}; export const unstable_cache = (fn) => fn;",
  "next/headers": "export const cookies = async () => ({ get: (n) => (n === 'escenari_band' && globalThis.__testCookie ? { value: globalThis.__testCookie } : undefined), set() {}, delete() {} }); export const headers = async () => new Headers();",
  "next/navigation": "export const redirect = (to) => { throw new Error('redirect ' + to); }; export const notFound = () => { throw new Error('notFound'); }; export const useRouter = () => ({}); export const useSearchParams = () => new URLSearchParams(globalThis.__testUrl?.search); export const usePathname = () => globalThis.__testUrl?.pathname ?? '';",
  "@clerk/nextjs/server": "export const clerkMiddleware = (run) => (request) => run({ protect: async () => { if (!globalThis.__testUser) throw new Error('sense compte'); } }, request); export const createRouteMatcher = (list) => (r) => list.some((p) => new RegExp('^' + p.replace(/\\.(?!\\*)/g, '\\\\.') + '$').test(r.nextUrl.pathname)); export const auth = async () => ({ userId: globalThis.__testUser ?? null }); export const currentUser = async () => globalThis.__testClerk ?? null; export const clerkClient = async () => { throw new Error('Sense Clerk a les proves'); };",
  "@clerk/nextjs": "const same = ({ children }) => children ?? null; export { same as ClerkProvider, same as SignOutButton, same as SignInButton, same as SignIn, same as SignUp, same as UserProfile }; export const useAuth = () => ({ isSignedIn: true }); export const useClerk = () => ({}); export const useUser = () => ({});",
  "@neondatabase/serverless": "export class Pool { constructor() { throw new Error('Les proves no es connecten a cap base de dades de debò'); } }",
  "@vercel/blob": "const no = async () => { throw new Error('Sense magatzem a les proves'); }; const or = (k) => (...a) => (globalThis.__testBlob?.[k] || no)(...a); export const put = or('put'), get = or('get'), del = or('del'), list = or('list'), head = or('head'), issueSignedToken = or('issueSignedToken'), presignUrl = or('presignUrl');",
  "@vercel/blob/client": "export const generateClientTokenFromReadWriteToken = async (o) => 'pas:' + JSON.stringify(o); export const put = async () => { throw new Error('Sense magatzem a les proves'); };",
};

const onDisk = (url) => {
  const base = fileURLToPath(url);
  for (const p of [base, base + ".ts", base + ".tsx", base + "/index.ts", base + "/index.tsx"]) {
    if (existsSync(p) && statSync(p).isFile()) return pathToFileURL(p).href;
  }
  return null;
};

registerHooks({
  resolve(spec, context, next) {
    if (spec in STUBS) return { url: "stub:" + spec, format: "module", shortCircuit: true };
    if (/^next\/[a-z]+$/.test(spec)) return next(spec + ".js", context); // Next els resol sense extensió; Node, no
    const local = spec.startsWith("@/") ? onDisk(new URL("src/" + spec.slice(2), ROOT))
      : spec.startsWith(".") && context.parentURL?.startsWith("file:") ? onDisk(new URL(spec, context.parentURL)) : null;
    return local ? { url: local, shortCircuit: true } : next(spec, context);
  },
  load(url, context, next) {
    if (url.startsWith("stub:")) return { format: "module", source: STUBS[url.slice(5)], shortCircuit: true };
    if (url.endsWith(".css")) return { format: "module", source: "", shortCircuit: true };
    if (!/\.tsx?$/.test(url)) return next(url, context);
    const { outputText } = ts.transpileModule(readFileSync(fileURLToPath(url), "utf8"), {
      fileName: fileURLToPath(url),
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX, inlineSourceMap: true },
    });
    return { format: "module", source: outputText, shortCircuit: true };
  },
});

// Una base de dades nova i buida, amb la mateixa estructura que la de l'app.
export async function freshDb() {
  const pg = await PGlite.create();
  const dir = new URL("migrations/", ROOT);
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    try { await pg.exec(readFileSync(new URL(file, dir), "utf8")); }
    catch (err) { throw new Error(`${file}: ${err.message}`); }
  }
  const query = async (sql, params) => { const r = await pg.query(sql, params); return { rows: r.rows, rowCount: r.affectedRows ?? r.rows.length }; };
  // Només hi ha una connexió: qui en demana una per a tota una operació s'espera que
  // l'anterior acabi, com faria el bloqueig de la base de dades de debò.
  let turn = Promise.resolve();
  const connect = async () => {
    let release;
    const before = turn;
    turn = new Promise((r) => { release = r; });
    await before;
    return { query, release };
  };
  globalThis._pgPool = { query, connect };
  return { query, close: () => pg.close() };
}

export const actAs = (userId) => { globalThis.__testUser = userId; };
export const load = (path) => import(new URL("src/" + path, ROOT).href);
