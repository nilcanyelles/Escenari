import { db } from "./db";
import { cleanAnswers, type ShareAnswer } from "./share-answers";
import { ALL_SHARE_SECTIONS } from "./share-sections";
import { cleanRecipient, followsContact } from "./share-recipient";

export type ShareLink = {
  id: string;
  concertId: string;
  scope: "info" | "ruta" | "both";
  // Seccions concretes que aquest enllaç deixa veure/omplir — l'origen de
  // veritat des de la introducció d'enllaços amb abast fi; "scope" es
  // manté per compatibilitat amb el que ja hi havia.
  sections: string[];
  // L'enllaç de tot el formulari: el que es crea sol en fer un bolo nou, o amb
  // "Crear enllaç" si s'ha eliminat. Els d'abans que se'n feien a part no ho són.
  isDefault: boolean;
  recipientEmail: string;
  recipientName: string;
  expiresAt: string;
  revoked: boolean;
  lastOpenedAt: string | null;
  submittedAt: string | null; // l'últim cop que hi ha afegit alguna dada
  answers: ShareAnswer[]; // quines, i quan
  emailSentAt: string | null;
  createdAt: string;
  // Codi d'accés de la pantalla d'avís (/formulari/[token]) — null = enllaç sense
  // codi, obert amb l'enllaç sol (compatibilitat amb els d'abans).
  accessCode: string | null;
  codeExpiresAt: string | null;
  // Cops que s'ha obert el formulari — mai es reinicia en canviar/eliminar
  // el codi d'accés, és del formulari en si.
  openCount: number;
};

function iso(v: Date | string | null): string | null {
  if (!v) return null;
  return typeof v === "string" ? v : v.toISOString();
}

function mapRow(r: Record<string, unknown>): ShareLink {
  return {
    id: r.id as string,
    concertId: r.concert_id as string,
    scope: r.scope as ShareLink["scope"],
    sections: Array.isArray(r.sections) ? r.sections as string[] : ALL_SHARE_SECTIONS,
    isDefault: !!r.is_default,
    recipientEmail: (r.recipient_email as string) || "",
    recipientName: (r.recipient_name as string) || "",
    expiresAt: iso(r.expires_at as Date | string)!,
    revoked: !!r.revoked,
    lastOpenedAt: iso(r.last_opened_at as Date | string | null),
    submittedAt: iso(r.submitted_at as Date | string | null),
    answers: cleanAnswers(r.answers),
    emailSentAt: iso(r.email_sent_at as Date | string | null),
    createdAt: iso(r.created_at as Date | string)!,
    accessCode: (r.access_code as string | null) || null,
    codeExpiresAt: iso(r.code_expires_at as Date | string | null),
    openCount: Number(r.open_count) || 0,
  };
}

export async function getShareLinks(workspaceId: string, concertId: string): Promise<ShareLink[]> {
  const { rows } = await db().query(
    "select * from share_links where workspace_id=$1 and concert_id=$2 order by created_at desc",
    [workspaceId, concertId]
  );
  return rows.map(mapRow);
}

// El contacte del bolo ha canviat: els enllaços que el seguien, també.
export async function moveRecipientsWithContact(concertId: string, workspaceId: string, before: unknown, after: { name?: string; email?: string }): Promise<void> {
  const to = cleanRecipient(after);
  const { rows } = await db().query("select id, recipient_name, recipient_email from share_links where concert_id=$1 and workspace_id=$2 and not revoked", [concertId, workspaceId]);
  for (const l of rows) {
    if (l.recipient_name === to.name && l.recipient_email === to.email) continue;
    if (!followsContact({ name: l.recipient_name, email: l.recipient_email }, before as { name?: string; email?: string } | null)) continue;
    await db().query("update share_links set recipient_name=$1, recipient_email=$2 where id=$3", [to.name, to.email, l.id]);
  }
}

export function shareLinkStatus(l: ShareLink): "activa" | "caducada" | "revocada" {
  if (l.revoked) return "revocada";
  if (new Date(l.expiresAt).getTime() < Date.now()) return "caducada";
  return "activa";
}

// Estat del codi d'accés de la pantalla d'avís (independent de l'estat de
// l'enllaç en si): "cap" si l'enllaç encara no en té (compatibilitat amb
// els d'abans, oberts amb l'enllaç sol).
export function shareLinkCodeStatus(l: ShareLink): "cap" | "vigent" | "caducat" {
  if (!l.accessCode) return "cap";
  if (!l.codeExpiresAt || new Date(l.codeExpiresAt).getTime() < Date.now()) return "caducat";
  return "vigent";
}
