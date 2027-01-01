"use server";

import { LOGO_ASPECT } from "@/lib/logo";
import { db } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { requireManagerAction } from "@/lib/current-user";
import { requireBandAccess } from "@/lib/band-access";
import { normalize } from "@/lib/text";
import { PERM_LABELS } from "@/lib/perms";
import type { DefaultsSection } from "@/lib/route-sheet";
import { cleanSeats } from "@/lib/vehicles";
import type { MemberPerms, Vehicle, SocialLinks, Person } from "@/lib/types";
import { deleteBlobs, deleteFileBlob, spaceProblem, uploadFileBlob } from "@/lib/blob-storage";
import { blobsOfBand, dropUnused } from "@/lib/file-cleanup";
import { instrumentsFor } from "@/lib/tags";
import { isLastAdmin, LAST_ADMIN } from "@/lib/group-admins";

export type BackupPerson = { name: string; instruments: string[]; phone: string; email: string; role?: string };

// Tot el que mostra l'equip d'un grup (gestor i músics).
function revalidateGroup() {
  revalidatePath("/grup");
  revalidatePath("/grups");
  revalidatePath("/concerts");
  revalidatePath("/artista");
  revalidatePath("/artista/grup");
}

// Elimina un grup sencer i tot el que en depèn — concerts, factures,
// enllaços de regidor, sol·licituds de suplent, riders, setlists, membres...
// Irreversible: només un admin de l'agència pot fer-ho, i cal escriure el
// nom del grup exactament (comprovat també aquí, mai només al client).
export async function deleteBandAction(bandId: string, confirmName: string): Promise<{ ok: boolean; error?: string }> {
  const { workspaceId, agencyOwner } = await requireManagerAction();
  if (!agencyOwner) return { ok: false, error: "Només un admin de l'agència pot eliminar un grup" };
  const band = (await db().query("select name from bands where id=$1 and workspace_id=$2", [bandId, workspaceId])).rows[0];
  if (!band) return { ok: false, error: "Grup no trobat" };
  if ((confirmName || "").trim() !== band.name) return { ok: false, error: "El nom no coincideix" };

  const pool = db(), blobs = await blobsOfBand(bandId); // els fitxers, per esborrar-los també del magatzem
  // concerts.band_id és "on delete set null" (no cascada) — cal buidar-los
  // primer, com fa deleteConcertAction per a un de sol, perquè el grup se
  // n'endugui de veres tot el seu historial en comptes de deixar-lo orfe.
  await pool.query("delete from invoices where concert_id in (select id from concerts where band_id=$1)", [bandId]);
  await pool.query("delete from concerts where band_id=$1", [bandId]);
  // La resta (membres, riders, setlists, xarxes, cerques de suplent...) ja
  // cascada sola en eliminar el grup mateix.
  await pool.query("delete from bands where id=$1 and workspace_id=$2", [bandId, workspaceId]);
  await dropUnused(blobs.files);
  await deleteBlobs(blobs.drive);

  revalidateGroup();
  revalidatePath("/agencia");
  revalidatePath("/agenda");
  revalidatePath("/estadistiques");
  return { ok: true };
}

// Desa la llista de suplents de confiança d'un grup.
export async function saveBandBackupsAction(bandId: string, backups: BackupPerson[]) {
  const { workspaceId } = await requireBandAccess(bandId, "admin");
  await db().query(
    "update bands set backups=$1 where id=$2 and workspace_id=$3",
    [JSON.stringify(backups || []), bandId, workspaceId]
  );
  revalidatePath("/grup");
}

// Afegeix una persona (de la borsa de suplències) als suplents de confiança
// d'un grup, si no hi és ja.
export async function addTrustedBackupAction(bandId: string, person: BackupPerson): Promise<{ ok: boolean }> {
  const { workspaceId } = await requireBandAccess(bandId, "admin");
  const band = (await db().query("select backups from bands where id=$1 and workspace_id=$2", [bandId, workspaceId])).rows[0];
  if (!band) throw new Error("Grup no trobat");
  const backups: BackupPerson[] = band.backups || [];
  const name = (person.name || "").trim();
  if (!name) return { ok: false };
  if (!backups.some((b) => normalize(b.name) === normalize(name))) {
    backups.push({ name, instruments: person.instruments || [], phone: person.phone || "", email: person.email || "" });
    await db().query("update bands set backups=$1 where id=$2", [JSON.stringify(backups), bandId]);
  }
  revalidatePath("/grup");
  revalidatePath("/suplents");
  return { ok: true };
}

// Desa la llista de vehicles del grup (model i color, propietari, matrícula i places) — es fan servir per
// triar-los ràpid a "Matrícules autoritzades" del full de ruta.
export async function saveBandVehiclesAction(bandId: string, vehicles: Vehicle[]) {
  const { workspaceId } = await requireBandAccess(bandId, "admin");
  await db().query(
    "update bands set vehicles=$1 where id=$2 and workspace_id=$3",
    [JSON.stringify((vehicles || []).map((v) => ({ ...v, seats: cleanSeats(v.seats) }))), bandId, workspaceId]
  );
  revalidatePath("/grup");
}

// ---------- Aparença del grup: logo, portada i colors ----------

export async function uploadBandImageAction(formData: FormData): Promise<{ ok: boolean; url?: string; error?: string }> {
  const bandId = String(formData.get("bandId") || "");
  const kind = String(formData.get("kind") || "logo"); // logo | cover
  const file = formData.get("file") as File | null;
  if (!bandId || !file) return { ok: false, error: "Falta el fitxer" };
  const { workspaceId } = await requireBandAccess(bandId, "admin");
  if (!file.type.startsWith("image/")) return { ok: false, error: "Ha de ser una imatge" };
  if (file.size > 8 * 1024 * 1024) return { ok: false, error: "Màxim 8 MB" };
  const full = await spaceProblem(file.size);
  if (full) return { ok: false, error: full };
  const buf = Buffer.from(await file.arrayBuffer());
  const id = "fl" + Date.now() + Math.floor(Math.random() * 1000);
  const blobUrl = await uploadFileBlob("files/" + id, buf, file.type);
  await db().query(
    "insert into files (id, workspace_id, band_id, song_id, name, mime, size, data, uploaded_by, blob_url) values ($1,$2,$3,null,$4,$5,$6,null,'',$7)",
    [id, workspaceId, bandId, file.name || kind, file.type, file.size, blobUrl]
  );
  const url = `/api/file/${id}`;
  if (kind === "cover") {
    await db().query("update bands set cover_url=$1 where id=$2", [url, bandId]);
  } else {
    // La forma del logo, detectada en pujar-lo (src/lib/logo-fit.ts), es desa
    // amb ell, perquè es mostri sencer a la capçalera i a la pàgina pública.
    const said = String(formData.get("logoAspect") || ""), aspect = LOGO_ASPECT.test(said) ? said : "";
    await db().query("update bands set logo=$1, logo_aspect=coalesce(nullif($2,''), logo_aspect) where id=$3", [url, aspect, bandId]);
  }
  revalidatePath("/grup");
  revalidatePath("/agencia");
  return { ok: true, url };
}

// Treu la foto de fons (la portada) del grup i n'esborra el fitxer: l'Inici
// torna a sortir amb els colors del grup.
export async function removeBandCoverAction(bandId: string): Promise<{ ok: boolean; error?: string }> {
  const { workspaceId } = await requireBandAccess(bandId, "admin");
  const old = (await db().query(
    `update bands b set cover_url='', cover_pos='50% 50%'
     from (select id, cover_url from bands where id=$1 and workspace_id=$2 for update) o
     where b.id=o.id returning o.cover_url`,
    [bandId, workspaceId]
  )).rows[0];
  if (!old) return { ok: false, error: "Grup no trobat" };
  const url: string = old.cover_url || "", fileId = url.match(/^\/api\/file\/([\w-]+)$/)?.[1];
  if (fileId) {
    // Només si és d'aquest grup i cap logo ni portada no la fa servir.
    const file = (await db().query(
      "delete from files where id=$1 and band_id=$2 and not exists (select 1 from bands where logo=$3 or cover_url=$3) returning blob_url",
      [fileId, bandId, url]
    )).rows[0];
    if (file?.blob_url) await deleteFileBlob(file.blob_url).catch(() => { /* orfe al magatzem: la foto ja no surt enlloc */ });
  }
  revalidateGroup();
  revalidatePath("/agencia");
  return { ok: true };
}

export async function saveBandAppearanceAction(bandId: string, input: { name: string; color1: string; color2: string; tags: string[]; coverPos?: string }) {
  const { workspaceId } = await requireBandAccess(bandId, "admin");
  const name = (input.name || "").trim();
  // El punt focal de la portada només s'accepta en format "X% Y%".
  const coverPos = /^\d{1,3}% \d{1,3}%$/.test(input.coverPos || "") ? input.coverPos! : "";
  await db().query(
    `update bands set name=coalesce(nullif($1,''), name), color1=$2, color2=$3, tags=$4,
       cover_pos=coalesce(nullif($5,''), cover_pos)
     where id=$6 and workspace_id=$7`,
    [name, input.color1 || "", input.color2 || "", JSON.stringify(input.tags || []), coverPos, bandId, workspaceId]
  );
  if (name) await db().query("update concerts set band_name=$1 where band_id=$2 and workspace_id=$3", [name, bandId, workspaceId]);
  revalidatePath("/grup");
  revalidatePath("/concerts");
}

// Les xifres i connexions de xarxes socials viuen a social-actions.ts (pàgina
// de xarxes del grup).

// ---------- Alta de membres i tècnics des de la pàgina del grup ----------

// Segons el que hi hagi: amb instruments és músic, amb funcions és crew, i amb les
// dues coses, totes dues. Sense res, músic.
export async function addBandPersonAction(bandId: string, person: { name: string; role: string; instruments: string[]; phone: string; email: string }) {
  // Gestor, o membre amb el permís "Afegir gent".
  await requireBandAccess(bandId, "members");
  const band = (await db().query("select members, crew from bands where id=$1", [bandId])).rows[0];
  if (!band) throw new Error("Grup no trobat");
  const name = person.name.trim(), role = person.role.trim();
  if (!name) throw new Error("Falta el nom");
  const contact = { phone: person.phone.trim() || undefined, email: person.email.trim() || undefined };
  const members: Person[] = band.members || [], crew: Person[] = band.crew || [];
  const taken = (list: Person[]) => list.some((p) => p.name.trim().toLowerCase() === name.toLowerCase());
  const plays = person.instruments.length > 0 || !role;
  if ((plays && taken(members)) || (role && taken(crew))) throw new Error("Ja hi ha algú amb aquest nom");
  await db().query("update bands set members=$1, crew=$2 where id=$3", [
    JSON.stringify(plays ? members.concat([{ name, role: person.instruments.join(", "), instruments: person.instruments, ...contact }]) : members),
    JSON.stringify(role ? crew.concat([{ name, role, ...contact }]) : crew),
    bandId,
  ]);
  revalidatePath("/grup");
}

// Com queda el grup sense algú, com a músic, com a crew o del tot. Si encara hi queda d'una
// de les dues coses, conserva els permisos (que manen els de músic, si ho era) i el compte.
type Team = { members?: Person[] | null; crew?: Person[] | null };
function without(band: Team, name: string, from: "member" | "crew" | "all") {
  const is = (p: Person) => normalize(p.name) === normalize(name), perms = [...(band.members || []), ...(band.crew || [])].find(is)?.perms;
  const members = (band.members || []).filter((p) => from === "crew" || !is(p)), crew = (band.crew || []).filter((p) => from === "member" || !is(p));
  const keep = (list: Person[]) => list.map((p) => (is(p) && perms ? { ...p, perms } : p));
  return { members: keep(members), crew: keep(crew), stays: [...members, ...crew].some(is) };
}
async function unlinkPerson(bandId: string, name: string) {
  await db().query("delete from band_members where band_id=$1 and lower(member_name)=lower($2)", [bandId, name.trim()]);
}

// Treu una persona del grup (de músic, de crew o de tot) — gestor, o membre
// amb el permís "Treure gent". Si ja no hi queda, també se'n desfà el vincle de
// compte (band_members) i qualsevol invitació pendent per reclamar el perfil.
export async function removeBandPersonAction(bandId: string, kind: "member" | "crew" | "all", name: string): Promise<{ error?: string }> {
  const access = await requireBandAccess(bandId, "removeMembers");
  const pool = db();
  const band = (await pool.query("select id, workspace_id, members, crew from bands where id=$1", [bandId])).rows[0];
  if (!band) throw new Error("Grup no trobat");
  const { members, crew, stays } = without(band, name, kind);
  if (!stays && await isLastAdmin(pool, band, name)) return { error: LAST_ADMIN };
  await pool.query("update bands set members=$1, crew=$2 where id=$3", [JSON.stringify(members), JSON.stringify(crew), bandId]);
  if (!stays) {
    await unlinkPerson(bandId, name);
    await pool.query("delete from invitations where band_id=$1 and lower(name)=lower($2) and status='pendent'", [bandId, name.trim()]);
    // Si qui es treu és el gestor mateix: no es torna a afegir sol al
    // carregar la pàgina (ensureManagerCrew) — segueix veient i gestionant el
    // grup igualment, per ser del workspace, encara que no hi surti a l'equip.
    if (normalize(name) === normalize(access.profile.name)) {
      await pool.query("update bands set manager_hidden=true where id=$1", [bandId]);
    }
  }
  revalidateGroup();
  return {};
}

// Passa algú del grup a la llista de suplents de confiança: surt del grup (i del
// vincle de compte, si en tenia) i entra als suplents amb el que toca o el que fa
// i el seu contacte, si no hi era ja. Si és músic i crew, passa a suplent com a
// músic i continua a la crew.
export async function moveMemberToBackupsAction(bandId: string, name: string): Promise<{ backups: BackupPerson[]; error?: string }> {
  await requireBandAccess(bandId, "removeMembers");
  const pool = db();
  const band = (await pool.query("select id, workspace_id, members, crew, backups from bands where id=$1", [bandId])).rows[0];
  if (!band) throw new Error("Grup no trobat");
  const is = (p: { name: string }) => normalize(p.name) === normalize(name);
  const inMembers = ((band.members || []) as Person[]).find(is);
  const person = inMembers || ((band.crew || []) as Person[]).find(is);
  if (!person) throw new Error("Aquesta persona no és del grup");
  const { members, crew, stays } = without(band, name, inMembers ? "member" : "crew");
  if (!stays && await isLastAdmin(pool, band, name)) return { backups: band.backups || [], error: LAST_ADMIN };
  const backups: BackupPerson[] = band.backups || [];
  if (!backups.some(is)) {
    backups.push({
      name: person.name, phone: person.phone || "", email: person.email || "",
      instruments: inMembers ? instrumentsFor(person) : [],
      role: inMembers ? undefined : person.role,
    });
  }
  await pool.query("update bands set members=$1, crew=$2, backups=$3 where id=$4", [JSON.stringify(members), JSON.stringify(crew), JSON.stringify(backups), bandId]);
  if (!stays) await unlinkPerson(bandId, person.name);
  revalidateGroup();
  revalidatePath("/suplents");
  return { backups };
}

// Noms dels membres d'un grup que tenen compte d'Escenari vinculat — per
// pintar-hi el tick lila on no arriba la llista completa (popup d'esdeveniment...).
export async function listLinkedMemberNamesAction(bandId: string): Promise<string[]> {
  await requireBandAccess(bandId);
  const { rows } = await db().query("select member_name from band_members where band_id=$1", [bandId]);
  return rows.map((r) => r.member_name as string);
}

// ---------- Permisos per membre (el gestor decideix què pot fer) ----------

// La persona pot ser tant un músic com de l'equip tècnic — es busca a
// totes dues llistes i s'actualitza la que la tingui (mai cal saber-ho
// d'entrada des d'on es truca).
// Gestor o admin del grup. Un admin pot canviar els dels altres, mai els
// seus: si es tragués l'Admin sense voler, ja no hi podria tornar a entrar.
export async function setMemberPermAction(bandId: string, memberName: string, key: keyof MemberPerms, on: boolean) {
  const access = await requireBandAccess(bandId, "admin");
  if (!access.isManager && normalize(access.memberName) === normalize(memberName)) {
    throw new Error("No pots canviar els teus propis permisos");
  }
  if (!PERM_LABELS.some((l) => l.key === key)) throw new Error("Aquest permís no existeix");
  const band = (await db().query("select members, crew from bands where id=$1", [bandId])).rows[0];
  if (!band) throw new Error("Grup no trobat");
  const setPerm = (list: { name: string; perms?: Partial<MemberPerms> }[]) =>
    list.map((m) => (normalize(m.name) !== normalize(memberName) ? m : { ...m, perms: { ...(m.perms || {}), [key]: !!on } }));
  const members = setPerm(band.members || []);
  const crew = setPerm(band.crew || []);
  await db().query("update bands set members=$1, crew=$2 where id=$3", [JSON.stringify(members), JSON.stringify(crew), bandId]);
  revalidatePath("/grup");
}

// ---------- Invitació per reclamar un perfil creat a mà ----------
// El gestor convida un correu; quan la persona es registra i accepta,
// queda vinculada exactament a aquest membre (mateix nom → mateixa
// assistència i historial).
export async function invitePersonAction(bandId: string, memberName: string, email: string): Promise<{ ok: boolean; error?: string }> {
  await requireBandAccess(bandId, "admin");
  const cleaned = email.trim().toLowerCase();
  if (!/.+@.+\..+/.test(cleaned)) return { ok: false, error: "Correu no vàlid" };
  await db().query(
    `insert into invitations (id, band_id, email, name)
     values ($1,$2,$3,$4)
     on conflict (band_id, lower(email)) do update set name=$4, status='pendent'`,
    ["inv" + Date.now(), bandId, cleaned, memberName]
  );
  revalidatePath("/grup");
  return { ok: true };
}

// Desa una secció del full de ruta com a plantilla predeterminada del grup
// (només les seves "opcions" — etiquetes/fases/càrrecs i interruptors — mai
// detalls ni enllaços concrets, que ja s'han retallat abans de cridar això).
// Es fusiona amb la resta de seccions ja desades sense tocar-les.
// Sense camps, tornen els de sèrie; amb «none», l'apartat es queda buit.
export async function saveDefaultRouteSheetSectionAction(bandId: string, section: DefaultsSection, items: unknown[], none = false) {
  if (!["lloc", "contacts", "schedule", "hospitalitat", "tecnic"].includes(section)) return;
  const { workspaceId } = await requireBandAccess(bandId, "admin");
  const { rows } = await db().query<{ default_route_sheet: Record<string, unknown> | null }>(
    "select default_route_sheet from bands where id=$1 and workspace_id=$2",
    [bandId, workspaceId]
  );
  const current = (rows[0]?.default_route_sheet as Record<string, unknown> | null) || {};
  const empty = (Array.isArray(current.none) ? current.none : []).filter((k) => k !== section);
  const next = { ...current, [section]: items, none: none && !items.length ? [...empty, section] : empty };
  await db().query(
    "update bands set default_route_sheet=$1 where id=$2 and workspace_id=$3",
    [JSON.stringify(next), bandId, workspaceId]
  );
  revalidatePath("/concerts");
  revalidatePath("/grup");
}

// Publica una cerca de suplent per a un concert (visible a la borsa de
// músics/crew). Per a músics es passen "instruments" (què ha de saber
// tocar); per a crew, "role" (el càrrec que fa falta) — mai tots dos alhora.
export async function publishBackupRequestAction(input: {
  bandId: string;
  concertId: string;
  memberName: string;
  instruments?: string[];
  role?: string;
  note: string;
}) {
  const { workspaceId } = await requireBandAccess(input.bandId, "admin");
  const id = "br" + Date.now();
  await db().query(
    `insert into backup_requests (id, workspace_id, band_id, concert_id, member_name, instruments, role, note)
     values ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [id, workspaceId, input.bandId, input.concertId, input.memberName, JSON.stringify(input.instruments || []), input.role || "", input.note || ""]
  );
  revalidatePath("/grup");
  revalidatePath("/suplencies");
  return id;
}

export async function setBackupRequestStatusAction(id: string, status: "oberta" | "coberta" | "cancel·lada") {
  const reqBand = (await db().query("select band_id from backup_requests where id=$1", [id])).rows[0];
  if (!reqBand) throw new Error("Cerca no trobada");
  const { workspaceId } = await requireBandAccess(reqBand.band_id, "admin");
  await db().query(
    "update backup_requests set status=$1 where id=$2 and workspace_id=$3",
    [status, id, workspaceId]
  );
  revalidatePath("/grup");
  revalidatePath("/suplencies");
}

// Acceptar una candidatura: el músic passa a la llista de suplents de
// confiança del grup (per poder-lo triar a qualsevol bolo) i queda com a
// substitut del membre que faltava en aquell concert.
export async function respondBackupApplicationAction(requestId: string, clerkUserId: string, status: "acceptada" | "rebutjada") {
  const reqBand = (await db().query("select band_id from backup_requests where id=$1", [requestId])).rows[0];
  if (!reqBand) throw new Error("Cerca no trobada");
  const { workspaceId } = await requireBandAccess(reqBand.band_id, "admin");
  const pool = db();
  const req = (await pool.query(
    "select band_id, concert_id, member_name, role from backup_requests where id=$1 and workspace_id=$2",
    [requestId, workspaceId]
  )).rows[0];
  if (!req) throw new Error("Cerca no trobada");
  await pool.query(
    "update backup_applications set status=$1 where request_id=$2 and clerk_user_id=$3",
    [status, requestId, clerkUserId]
  );
  if (status === "acceptada") {
    const prof = (await pool.query(
      `select p.name, p.email, p.instruments,
              (select pp.phone from person_profiles pp where pp.clerk_user_id = p.clerk_user_id and pp.phone <> '' limit 1) as phone
       from profiles p where p.clerk_user_id=$1`,
      [clerkUserId]
    )).rows[0];
    if (prof?.name) {
      const band = (await pool.query("select backups from bands where id=$1 and workspace_id=$2", [req.band_id, workspaceId])).rows[0];
      const backups: { name: string; instruments: string[]; phone: string; email: string; role?: string }[] = band?.backups || [];
      if (band && !backups.some((b) => normalize(b.name) === normalize(prof.name))) {
        backups.push({ name: prof.name, instruments: prof.instruments || [], phone: prof.phone || "", email: prof.email || "", role: req.role || "" });
        await pool.query("update bands set backups=$1 where id=$2", [JSON.stringify(backups), req.band_id]);
      }
      if (req.member_name) {
        await pool.query(
          `update concerts set
             substitutes = coalesce(substitutes, '{}'::jsonb) || jsonb_build_object($1::text, $2::text),
             no_substitute = coalesce(no_substitute, '{}'::jsonb) - $1::text
           where id=$3 and workspace_id=$4`,
          [req.member_name, prof.name, req.concert_id, workspaceId]
        );
      }
    }
    await pool.query("update backup_requests set status='coberta' where id=$1", [requestId]);
  }
  revalidatePath("/grup");
  revalidatePath("/suplencies");
  revalidatePath("/concerts");
  revalidatePath(`/concerts/${req.concert_id}`);
}
